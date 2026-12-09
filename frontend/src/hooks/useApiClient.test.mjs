import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// A 7-day session that runs out must renew itself with the saved refresh pass
// instead of sending the person back to the login screen.
const source = readFileSync(new URL('./useApiClient.js', import.meta.url), 'utf8')
  .replace(/^import [\s\S]*?;\n/gm, '').replaceAll('export ', '') + '\nglobalThis.useApiClient = useApiClient;';

function setup({ store = {}, server, hookToken }) {
  const storage = { ...store };
  const calls = [];
  const localStorage = {
    getItem: (key) => (key in storage ? storage[key] : null),
    setItem: (key, value) => { storage[key] = String(value); },
    removeItem: (key) => { delete storage[key]; },
  };
  const json = (status, body) => ({
    status, ok: status >= 200 && status < 300,
    headers: { get: () => 'application/json' },
    json: async () => body,
  });
  const fetch = async (url, options = {}) => {
    const path = url.replace('https://api.test', '');
    const auth = (options.headers || {}).Authorization || '';
    calls.push({ path, auth, body: options.body });
    const [status, body] = server(path, auth, options.body);
    return json(status, body);
  };
  const context = vm.createContext({
    V: { useCallback: (fn) => fn },
    Zs: 'https://api.test',
    localStorage, fetch, FormData, console,
    trackApiActivity: (work) => work(),
  });
  vm.runInContext(source, context);
  let loggedOut = 0;
  const refreshed = [];
  const client = context.useApiClient(hookToken ?? storage.access_token ?? null, () => { loggedOut += 1; }, (token) => refreshed.push(token));
  return { client, calls, storage, refreshed, logouts: () => loggedOut };
}

const expired = [401, { code: 'token_not_valid', detail: 'Token is invalid or expired' }];

test('an expired session renews itself and the request goes through', async () => {
  const { client, calls, storage, refreshed, logouts } = setup({
    store: { access_token: 'old', refresh_token: 'pass-1' },
    server: (path, auth, body) => {
      if (path === '/token/refresh/') return JSON.parse(body).refresh === 'pass-1' ? [200, { access: 'new', refresh: 'pass-2' }] : expired;
      return auth === 'Bearer new' ? [200, { ok: true }] : expired;
    },
  });
  const result = await client.apiFetch('/shipments/');
  assert.equal(result.ok, true);
  assert.equal(storage.access_token, 'new');
  assert.equal(storage.refresh_token, 'pass-2');
  assert.deepEqual(refreshed, ['new']);
  assert.equal(logouts(), 0);
  assert.deepEqual(calls.map((c) => c.path), ['/shipments/', '/token/refresh/', '/shipments/']);
});

test('several requests at once share one renewal', async () => {
  let renewals = 0;
  const { client } = setup({
    store: { access_token: 'old', refresh_token: 'pass-1' },
    server: (path, auth) => {
      if (path === '/token/refresh/') { renewals += 1; return [200, { access: 'new' }]; }
      return auth === 'Bearer new' ? [200, { ok: path }] : expired;
    },
  });
  const results = await Promise.all(['/a/', '/b/', '/c/'].map((p) => client.apiFetch(p)));
  assert.deepEqual(results.map((r) => r.ok), ['/a/', '/b/', '/c/']);
  assert.equal(renewals, 1);
});

test('a request that was already on its way when another renewed does not renew again', async () => {
  let renewals = 0;
  const harness = setup({
    store: { access_token: 'old', refresh_token: 'pass-1' },
    server: (path, auth) => {
      if (path === '/token/refresh/') { renewals += 1; return [200, { access: 'new' }]; }
      if (path === '/slow/' && auth === 'Bearer old') {
        // While this answer travels, another part of the app renews the session.
        harness.storage.access_token = 'new';
      }
      return auth === 'Bearer new' ? [200, { ok: path }] : expired;
    },
  });
  assert.equal((await harness.client.apiFetch('/slow/')).ok, '/slow/');
  assert.equal(renewals, 0);
  assert.deepEqual(harness.refreshed, ['new']);
});

test('a file upload is resent after renewing', async () => {
  const { client, calls } = setup({
    store: { access_token: 'old', refresh_token: 'pass-1' },
    server: (path, auth) => (path === '/token/refresh/' ? [200, { access: 'new' }] : auth === 'Bearer new' ? [201, { ok: true }] : expired),
  });
  const body = new FormData();
  body.append('files', 'x');
  await client.apiFetch('/shipments/1/upload-evidence/', { method: 'POST', body, skipUnauthorizedLogout: true });
  assert.equal(calls.at(-1).body, body);
  assert.equal(calls.at(-1).auth, 'Bearer new');
});

test('when the refresh pass is also over, the person is sent to sign in', async () => {
  const { client, storage, logouts } = setup({
    store: { access_token: 'old', refresh_token: 'pass-old' },
    server: () => expired,
  });
  await assert.rejects(client.apiFetch('/shipments/'), (error) => error.status === 401);
  assert.equal(logouts(), 1);
  assert.equal(storage.refresh_token, undefined);
});

test('without a saved refresh pass nothing changes: the person signs in again', async () => {
  const { client, calls, logouts } = setup({ store: { access_token: 'old' }, server: () => expired });
  await assert.rejects(client.apiFetch('/shipments/'));
  assert.equal(logouts(), 1);
  assert.deepEqual(calls.map((c) => c.path), ['/shipments/']);
});

test('wrong permissions are not treated as an expired session', async () => {
  const { client, calls, logouts } = setup({
    store: { access_token: 'ok', refresh_token: 'pass-1' },
    server: () => [403, { detail: 'No permitido' }],
  });
  await assert.rejects(client.apiFetch('/users/register/'), (error) => error.status === 403);
  assert.equal(logouts(), 0);
  assert.deepEqual(calls.map((c) => c.path), ['/users/register/']);
});

test('a request made with an older copy of the client uses the latest saved session', async () => {
  const { client, calls } = setup({
    hookToken: 'old',
    store: { access_token: 'newest', refresh_token: 'pass-1' },
    server: (path, auth) => (auth === 'Bearer newest' ? [200, { ok: true }] : expired),
  });
  assert.equal((await client.apiFetch('/x/')).ok, true);
  assert.deepEqual(calls.map((c) => c.auth), ['Bearer newest']);
});
