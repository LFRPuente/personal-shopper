import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// After the session renews, live updates must reconnect with the new session only;
// the connection made with the expired one must not keep retrying in the background.
const source = readFileSync(new URL('./useRealtimeUpdates.js', import.meta.url), 'utf8')
  .replace(/^import [\s\S]*?;\n/gm, '').replaceAll('export ', '') + '\nglobalThis.hook = useRealtimeUpdates;';

function setup(overrides = {}) {
  let fakeNow = 1_000_000;
  class FakeDate extends Date { static now() { return fakeNow; } }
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
  const intervals = [];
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
    setInterval: (fn) => { intervals.push(fn); return intervals.length; },
    clearInterval: noop,
    document: { addEventListener: noop, removeEventListener: noop, visibilityState: 'visible' },
    window: { addEventListener: noop, removeEventListener: noop },
    console,
    Date: FakeDate,
  });
  vm.runInContext(source, context);
  const ref = (current) => ({ current });
  const props = {
    currentView: 'SHIPMENTS', apiFetch: async () => ({}), refreshCoreData: async () => {}, refreshSelectedClient: async () => {},
    ...overrides,
    selectedClientIdRef: ref(null), activeMissionIdRef: ref(null), openShoppingTabsRef: ref([]),
    setHomeNeedsAttention: noop, setRequests: noop, setProductReviews: noop, setMissionReviewAlerts: noop,
    setHomeUnreadSummary: noop, setShoppingUnreadSummaryMap: noop, setStores: noop, setStoreRecommendations: noop,
  };
  let result = null;
  const render = (accessToken) => {
    cursor = 0;
    result = context.hook({ ...props, accessToken });
    const run = pending;
    pending = [];
    run.forEach((fn) => fn());
    return result;
  };
  const flushTimers = () => { const due = timers.splice(0); due.forEach((fn) => fn && fn()); };
  const tickIntervals = async () => { for (const fn of intervals) if (fn) await fn(); };
  return { render, sockets, flushTimers, tickIntervals, advance: (ms) => { fakeNow += ms; } };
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

async function settle(flushTimers) {
  for (let i = 0; i < 3; i++) { flushTimers(); await new Promise((resolve) => setImmediate(resolve)); }
}

function liveSetup() {
  const calls = { full: 0, scoped: [] };
  const harness = setup({
    refreshCoreData: async () => { calls.full += 1; },
    refreshCoreScope: async (scope) => { calls.scoped.push(scope); },
  });
  harness.render('token');
  const socket = harness.sockets[0];
  socket.readyState = 1;
  const notice = async (message) => { await socket.onmessage({ data: JSON.stringify(message) }); };
  return { ...harness, calls, socket, notice };
}

test('a notice that names its client and shopping refreshes only those', async () => {
  const { calls, notice, flushTimers, advance } = liveSetup();
  advance(60_000);
  await notice({ model: 'payments', action: 'updated', id: 5, client_ids: [7], shopping_ids: [3] });
  await notice({ model: 'products', action: 'created', id: 9, client_ids: [8], shopping_ids: [3] });
  await settle(flushTimers);
  assert.equal(calls.full, 0);
  assert.equal(calls.scoped.length, 1);
  assert.deepEqual([...calls.scoped[0].clientIds].sort(), [7, 8]);
  assert.deepEqual([...calls.scoped[0].shoppingIds], [3]);
});

test('a notice without details reloads everything, but not twice within 20 seconds', async () => {
  const { calls, notice, flushTimers, advance } = liveSetup();
  advance(60_000);
  await notice({ model: 'clients', action: 'deleted', id: 4, client_ids: [], shopping_ids: [] });
  await settle(flushTimers);
  assert.equal(calls.full, 1);
  advance(5_000);
  await notice({ model: 'clients', action: 'deleted', id: 5, client_ids: [], shopping_ids: [] });
  // The timer for the waiting reload is scheduled but has not come due in real terms.
  assert.equal(calls.full, 1);
  advance(20_000);
  await settle(flushTimers);
  assert.equal(calls.full, 2);
});

test('after saving, a live connection waits for the server notice instead of reloading everything', async () => {
  const { calls, flushTimers, render, socket } = liveSetup();
  const api = render('token');
  api.queueCoreRefreshUnlessLive(0);
  await settle(flushTimers);
  assert.equal(calls.full, 0);
  // Without a live connection the save reloads everything, as before.
  socket.readyState = 3;
  api.queueCoreRefreshUnlessLive(0);
  await settle(flushTimers);
  assert.equal(calls.full, 1);
});

test('the 12-second check no longer reloads everything while the live connection is up', async () => {
  const { calls, flushTimers, tickIntervals, socket, advance } = liveSetup();
  for (let i = 0; i < 5; i++) { advance(12_000); await tickIntervals(); await settle(flushTimers); }
  assert.equal(calls.full, 0);
  // Connection down: the check reloads everything, as before.
  socket.readyState = 3;
  advance(12_000); await tickIntervals(); await settle(flushTimers);
  assert.equal(calls.full, 1);
});

test('even with a live connection, a full safety reload happens every 15 minutes', async () => {
  const { calls, flushTimers, tickIntervals, advance } = liveSetup();
  advance(15 * 60 * 1000 + 1);
  await tickIntervals(); await settle(flushTimers);
  assert.equal(calls.full, 1);
});
