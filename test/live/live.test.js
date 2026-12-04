// Runs against the dev Worker on Cloudflare, after deploying the current code there.
// Needs .secrets.json (or the CI environment variables), and fails without them.
// All live tests stay in this one file so the deploy runs once.

import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSecrets } from '../../scripts/lib/secrets.js';
import { devUrl } from '../helpers/live.js';

let base;
before(async () => {
  base = await devUrl();
}, { timeout: 300_000 });

async function api(method, path, body, secret = loadSecrets().devSecret) {
  const response = await fetch(`${base}/api/${path}`, {
    method,
    headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

const item = (name, quantity = 1, notes = []) => ({ name, quantity, notes });

test('the site and the data are served', async () => {
  const index = await fetch(`${base}/`);
  assert.equal(index.status, 200);
  assert.match(await index.text(), /<script type="module" src="app.js">/);
  const stores = await fetch(`${base}/data/stores.json`);
  assert.deepEqual(await stores.json(), JSON.parse(readFileSync('data/stores.json', 'utf8')));
});

test('the API needs the dev secret', async () => {
  assert.equal((await api('POST', 'accounts', undefined, 'wrong')).status, 401);
  assert.equal((await api('GET', 'nothing')).status, 404);
});

test('a whole list round: add, merge, delete, shop', async () => {
  const created = await api('POST', 'accounts', { name: `live ${Date.now()}` });
  assert.equal(created.status, 200);
  const id = created.body.id;
  assert.match(id, /^[0-9a-f]{10}$/);

  await api('POST', `accounts/${id}/items`, { items: [item('jabłka', 3), item('mleko', 1, ['bez laktozy']), item('chleb')] });
  let list = await api('POST', `accounts/${id}/items`, { items: [item('Jabłka', 2), item('mleko', 1, ['spaghetti'])] });
  assert.deepEqual(list.body.items, [item('jabłka', 5), item('mleko', 2, ['bez laktozy', 'spaghetti']), item('chleb')]);

  list = await api('DELETE', `accounts/${id}/items/${encodeURIComponent('chleb')}`);
  assert.deepEqual(list.body.items, [item('jabłka', 5), item('mleko', 2, ['bez laktozy', 'spaghetti'])]);

  list = await api('POST', `accounts/${id}/shopping`, { store: 'test', bought: [{ name: 'jabłka', quantity: 5 }, { name: 'mleko', quantity: 1 }] });
  assert.deepEqual(list.body.items, [item('mleko', 1, ['bez laktozy', 'spaghetti'])]);
  assert.deepEqual((await api('GET', `accounts/${id}/items`)).body, list.body);
  assert.equal((await api('POST', `accounts/${id}/items`, { items: 'x' })).status, 400);
});

test('notification endpoints: the push key, and subscribing (an unreachable phone does not break adding)', async () => {
  const { body } = await api('GET', 'push-key');
  assert.match(body.key, /^B[A-Za-z0-9_-]{86}$/); // uncompressed P-256 public key, base64url
  const id = (await api('POST', 'accounts', { name: `live push ${Date.now()}` })).body.id;
  const subscription = { endpoint: 'https://push.invalid/live-test', keys: { p256dh: 'BKey', auth: 'Auth' } };
  assert.deepEqual(await api('POST', `accounts/${id}/subscriptions`, subscription), { status: 200, body: {} });
  const list = await api('POST', `accounts/${id}/items`, { items: [item('mleko')] });
  assert.deepEqual(list.body.items, [item('mleko')]);
});
