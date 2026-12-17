import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('./useShipmentWhatsApp.js', import.meta.url), 'utf8')
  .replace(/^import [\s\S]*?;\n/gm, '')
  .replaceAll('export ', '')
  + '\nglobalThis.exports = { useShipmentWhatsApp, isShipmentWhatsAppSent };';

function setup({ initialShipments = [], apiFetch, openInputDialog, generateClientHistoryShareLink }) {
  const slots = [];
  let cursor = 0;
  let shipments = [...initialShipments];
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
  const V = {
    useState(initial) {
      const i = cursor++;
      slots[i] ||= { value: typeof initial === 'function' ? initial() : initial };
      return [slots[i].value, (next) => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }];
    },
    useRef(initial) { const i = cursor++; slots[i] ||= { current: initial }; return slots[i]; },
    useCallback(fn, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((v, idx) => !Object.is(v, slots[i].deps[idx]))) slots[i] = { fn, deps };
      return slots[i].fn;
    },
    useEffect() { cursor++; },
  };
  const context = vm.createContext({
    V,
    URL,
    localStorage,
    window: { location: { origin: 'https://ps.servidorfs.com' }, addEventListener() {}, removeEventListener() {} },
    console: { error() {} },
    getClientWahaChatId: (client) => (client && client.phone ? `521${client.phone}@c.us` : ''),
    getPendingShipmentAge: () => ({ count: 0, items: [] }),
    getApiErrorMessage: (err, fallback) => (err && err.message) || fallback,
  });
  vm.runInContext(source, context);

  const notifications = { info: [], error: [], success: [] };
  const setShipments = (updater) => {
    shipments = typeof updater === 'function' ? updater(shipments) : updater;
  };
  const render = () => {
    cursor = 0;
    return context.exports.useShipmentWhatsApp({
      user: { profile: { waha_api_url: 'https://waha.example/api/sendText', waha_session: 'default' } },
      setClients() {},
      setShipments,
      apiFetch,
      generateClientHistoryShareLink: generateClientHistoryShareLink || (async () => ({ share_url: 'https://ps.servidorfs.com/share/client/abc/' })),
      openInputDialog,
      notifyInfo: (m) => notifications.info.push(m),
      notifyError: (m) => notifications.error.push(m),
      notifySuccess: (m) => notifications.success.push(m),
    });
  };
  return {
    render,
    getShipments: () => shipments,
    notifications,
    isShipmentWhatsAppSent: context.exports.isShipmentWhatsAppSent,
  };
}

test('isShipmentWhatsAppSent detects server whatsapp_sent_at even with empty localStorage', () => {
  const { isShipmentWhatsAppSent } = setup({ apiFetch: async () => ({}), openInputDialog: async () => null });
  const emptyLocal = new Set();
  assert.equal(isShipmentWhatsAppSent({ id: 42, whatsapp_sent_at: null }, emptyLocal), false);
  assert.equal(isShipmentWhatsAppSent({ id: 42, whatsapp_sent_at: '2026-12-16T22:45:00Z' }, emptyLocal), true);
  // Legacy localStorage-only record still counts as sent on the same browser.
  assert.equal(isShipmentWhatsAppSent({ id: 42, whatsapp_sent_at: null }, new Set([42])), true);
});

test('sendShipmentWhatsApp passes focusShipmentId and preserves short g02u.link URL intact', async () => {
  const calls = [];
  let draftText = '';
  const sentAt = '2026-12-16T22:50:00.000Z';
  const shareCalls = [];
  const env = setup({
    initialShipments: [
      { id: 101, client: 7, whatsapp_sent_at: null },
      { id: 102, client: 8, whatsapp_sent_at: null },
    ],
    apiFetch: async (path, options) => {
      calls.push({ path, options });
      if (path === '/clients/7/') return { id: 7, name: 'Ana', phone: '5551112222' };
      if (path === '/whatsapp/send-text/') {
        return { ok: true, shipment_id: 101, whatsapp_sent_at: sentAt };
      }
      throw new Error(`Unexpected path ${path}`);
    },
    openInputDialog: async ({ fields }) => {
      draftText = fields[0].value;
      return { text: draftText };
    },
    generateClientHistoryShareLink: async (recipient, opts) => {
      shareCalls.push({ recipient, opts });
      return { share_url: 'https://g02u.link/kXm101' };
    },
  });

  const hook = env.render();
  await hook.sendShipmentWhatsApp({ id: 101, client: 7, whatsapp_sent_at: null });

  assert.equal(shareCalls[0].opts.focusShipmentId, 101);
  assert.ok(draftText.includes('https://g02u.link/kXm101'));
  assert.ok(!draftText.includes('focus_shipment_id'));

  const sendCall = calls.find((c) => c.path === '/whatsapp/send-text/');
  assert.ok(sendCall, 'expected POST /whatsapp/send-text/');
  const sentBody = JSON.parse(sendCall.options.body);
  assert.equal(sentBody.shipment_id, 101);
  assert.equal(sentBody.warehouse_client_id, undefined);

  const updated = env.getShipments();
  assert.equal(updated[0].whatsapp_sent_at, sentAt);
  assert.equal(updated[1].whatsapp_sent_at, null);
  assert.equal(env.notifications.success.length, 1);
});

test('failed WAHA send does not mark shipment.whatsapp_sent_at', async () => {
  const env = setup({
    initialShipments: [{ id: 101, client: 7, whatsapp_sent_at: null }],
    apiFetch: async (path) => {
      if (path === '/clients/7/') return { id: 7, name: 'Ana', phone: '5551112222' };
      if (path === '/whatsapp/send-text/') throw new Error('WAHA timeout');
      throw new Error(`Unexpected path ${path}`);
    },
    openInputDialog: async ({ fields }) => ({ text: fields[0].value }),
  });

  const hook = env.render();
  await hook.sendShipmentWhatsApp({ id: 101, client: 7, whatsapp_sent_at: null });

  assert.equal(env.getShipments()[0].whatsapp_sent_at, null);
  assert.equal(env.notifications.error.length, 1);
});
