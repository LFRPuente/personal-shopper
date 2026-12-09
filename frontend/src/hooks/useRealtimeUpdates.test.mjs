import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// After the session renews, live updates must reconnect with the new session only;
// the connection made with the expired one must not keep retrying in the background.
const source = readFileSync(new URL('./useRealtimeUpdates.js', import.meta.url), 'utf8')
  .replace(/^import [\s\S]*?;\n/gm, '').replaceAll('export ', '') + '\nglobalThis.hook = useRealtimeUpdates;';

function setup() {
  const slots = [];
  let cursor = 0;
  let pending = [];
  const V = {
    useRef(initial) { const i = cursor++; slots[i] ||= { current: initial }; return slots[i]; },
    useCallback(fn, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((v, k) => !Object.is(v, slots[i].deps[k]))) slots[i] = { fn, deps };
      return slots[i].fn;
    },
    useEffect(effect, deps) {
      const i = cursor++;
      const prev = slots[i];
      if (!prev || !deps || deps.some((v, k) => !Object.is(v, prev.deps[k]))) {
        pending.push(() => {
          if (prev && typeof prev.cleanup === 'function') prev.cleanup();
          const cleanup = effect();
          slots[i] = { deps, cleanup };
        });
        if (!prev) slots[i] = { deps, cleanup: undefined, placeholder: true };
      }
    },
  };
  const sockets = [];
  const timers = [];
  class FakeSocket {
    constructor(url) { this.url = url; this.closed = false; sockets.push(this); }
    send() {}
    close() {
      if (this.closed) return;
      this.closed = true;
      // Browsers report the close later, after the page code has moved on.
      queueMicrotask(() => this.onclose && this.onclose());
    }
  }
  const noop = () => {};
  const context = vm.createContext({
    V,
    WS_UPDATES_URL: 'wss://app.test/ws/updates/',
    WebSocket: FakeSocket,
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: (id) => { if (id) timers[id - 1] = null; },
    setInterval: () => 0,
    clearInterval: noop,
    document: { addEventListener: noop, removeEventListener: noop, visibilityState: 'visible' },
    window: { addEventListener: noop, removeEventListener: noop },
    console,
  });
  vm.runInContext(source, context);
  const ref = (current) => ({ current });
  const props = {
    currentView: 'SHIPMENTS', apiFetch: async () => ({}), refreshCoreData: async () => {}, refreshSelectedClient: async () => {},
    selectedClientIdRef: ref(null), activeMissionIdRef: ref(null), openShoppingTabsRef: ref([]),
    setHomeNeedsAttention: noop, setRequests: noop, setProductReviews: noop, setMissionReviewAlerts: noop,
    setHomeUnreadSummary: noop, setShoppingUnreadSummaryMap: noop, setStores: noop, setStoreRecommendations: noop,
  };
  const render = (accessToken) => {
    cursor = 0;
    context.hook({ ...props, accessToken });
    const run = pending;
    pending = [];
    run.forEach((fn) => fn());
  };
  const flushTimers = () => { const due = timers.splice(0); due.forEach((fn) => fn && fn()); };
  return { render, sockets, flushTimers };
}

const tokenOf = (socket) => new URL(socket.url).searchParams.get('token');

test('after a renewal only the new session keeps a live connection', async () => {
  const { render, sockets, flushTimers } = setup();
  render('expired');
  assert.deepEqual(sockets.map(tokenOf), ['expired']);
  render('renewed');
  await new Promise((resolve) => setImmediate(resolve));
  // Let any scheduled reconnects run a few times.
  for (let i = 0; i < 3; i++) { flushTimers(); await new Promise((resolve) => setImmediate(resolve)); }
  const openWithExpired = sockets.filter((s) => tokenOf(s) === 'expired' && !s.closed);
  assert.equal(openWithExpired.length, 0);
  assert.deepEqual(sockets.map(tokenOf), ['expired', 'renewed']);
});
