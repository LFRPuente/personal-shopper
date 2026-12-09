import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// An evidence upload must use the session that is current when the file is chosen,
// not the one the screen had when it first loaded (e.g. an expired session before signing in again).
const source = readFileSync(new URL('./useShipmentsDomain.js', import.meta.url), 'utf8')
  .replace(/^import [\s\S]*?;\n/gm, '').replaceAll('export ', '') + '\nglobalThis.domainHook = useShipmentsDomain;';

function setup() {
  const slots = [];
  let cursor = 0;
  const V = {
    useState(initial) {
      const i = cursor++;
      slots[i] ||= { value: typeof initial === 'function' ? initial() : initial };
      return [slots[i].value, (next) => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }];
    },
    useRef(initial) { const i = cursor++; slots[i] ||= { current: initial }; return slots[i]; },
    useCallback(fn, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((value, index) => !Object.is(value, slots[i].deps[index]))) slots[i] = { fn, deps };
      return slots[i].fn;
    },
    useMemo(factory, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((value, index) => !Object.is(value, slots[i].deps[index]))) slots[i] = { value: factory(), deps };
      return slots[i].value;
    },
    useEffect() { cursor++; },
  };
  const context = vm.createContext({
    V,
    FormData,
    console: { error() {} },
    MODULE_AMOUNT_FORMAT: new Intl.NumberFormat('en-US'),
    normalizeShipmentStatusValue: (value) => value,
    getApiErrorMessage: (error, fallback) => (error && error.message) || fallback,
    getPackagesSalePrice: () => 0,
    createShipmentPackage: () => ({}),
    shipmentPackagePayload: () => ({}),
    getPublicPackageSalePriceLabel: () => '',
  });
  vm.runInContext(source, context);

  let onSelect = null;
  const stable = {
    clients: [], shoppings: [],
    notifyInfo() {}, notifySuccess() {}, notifyError() {},
    confirmAction: async () => true, openInputDialog: async () => null,
    openImageSourcePicker: (callback) => { onSelect = callback; },
    setPublicExpandedShipmentId() {}, reloadPublicShareData: async () => {},
    queueCoreRefreshRef: { current() {} }, queueSelectedClientRefreshRef: { current() {} },
    refreshCoreDataRef: { current() {} }, refreshSelectedClientRef: { current() {} },
    currentTabRef: { current: 'SHIPMENTS' },
    productStatusUpdatingId: null, setProductStatusUpdatingId() {},
  };
  const render = (accessToken, apiFetch) => {
    cursor = 0;
    return context.domainHook({ ...stable, accessToken, apiFetch, publicClientShareToken: null });
  };
  return { render, choose: (files) => onSelect({ target: { files } }) };
}

const video = () => new File(['x'], 'evidence.mp4', { type: 'video/mp4' });
const shipment = { id: 175, evidences: [{ id: 9 }] };

function fetchAs(label, calls) {
  return async (path) => { calls.push([label, path]); return null; };
}

test('adding evidence after signing in again uses the new session', async () => {
  const { render, choose } = setup();
  const calls = [];
  render('expired', fetchAs('expired', calls));
  const signedIn = render('fresh', fetchAs('fresh', calls));
  signedIn.openShipmentEvidencePicker(shipment);
  await choose([video()]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [['fresh', '/shipments/175/upload-evidence/']]);
});

test('replacing evidence after signing in again uses the new session', async () => {
  const { render, choose } = setup();
  const calls = [];
  render('expired', fetchAs('expired', calls));
  const signedIn = render('fresh', fetchAs('fresh', calls));
  signedIn.openShipmentEvidenceReplacePicker(shipment, shipment.evidences[0]);
  await choose([video()]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [['fresh', '/shipments/175/evidence/9/replace/']]);
});
