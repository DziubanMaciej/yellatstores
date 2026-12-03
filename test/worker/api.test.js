import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { handleApi } from '../../worker/api.js';
import { createD1 } from '../helpers/d1.js';

const SECRET = 's3cret';
let env;

beforeEach(() => {
  env = { DB: createD1(), SECRET };
});

async function call(method, path, body, { secret = SECRET, raw } = {}) {
  const headers = secret === null ? {} : { authorization: `Bearer ${secret}` };
  const response = await handleApi(
    new Request(`https://x.test/api/${path}`, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) }),
    env,
  );
  return { status: response.status, body: await response.json() };
}

async function newAccount() {
  const { status, body } = await call('POST', 'accounts');
  assert.equal(status, 200);
  return body.id;
}

const item = (name, quantity = 1, notes = []) => ({ name, quantity, notes });

test('every request needs the secret', async () => {
  for (const secret of [null, 'wrong', `${SECRET}x`, '']) {
    assert.deepEqual(await call('POST', 'accounts', undefined, { secret }), { status: 401, body: { error: 'wrong secret' } });
  }
  env.SECRET = undefined; // a Worker without a secret configured accepts nothing
  assert.equal((await call('POST', 'accounts', undefined, { secret: 'undefined' })).status, 401);
});

test('a new account has a 10-hex-character id and an empty list', async () => {
  const id = await newAccount();
  assert.match(id, /^[0-9a-f]{10}$/);
  assert.notEqual(await newAccount(), id);
  assert.deepEqual(await call('GET', `accounts/${id}/items`), { status: 200, body: { items: [] } });
});

test('unknown accounts and paths give 404', async () => {
  assert.deepEqual(await call('GET', 'accounts/0123456789/items'), { status: 404, body: { error: 'no such account' } });
  assert.equal((await call('POST', 'accounts/0123456789/items', { items: [] })).status, 404);
  for (const path of ['nothing', 'accounts', 'accounts/XYZ/items', 'accounts/0123456789', 'accounts/0123456789/other']) {
    assert.equal((await call('GET', path)).status, 404, path);
  }
  assert.equal((await call('GET', 'accounts')).status, 404); // only POST creates
});

test('items are merged: quantities summed, notes kept once, first spelling kept', async () => {
  const id = await newAccount();
  // The examples of docs/requirements.md §2.4, step 5.
  await call('POST', `accounts/${id}/items`, {
    items: [item('jabłka', 3), item('mleko'), item('mleko z biedronki', 1, ['bez laktozy']), item('pomidory', 2), item('ogrórki')],
  });
  const { body } = await call('POST', `accounts/${id}/items`, {
    items: [
      item('jabłka', 2),
      item('mleko', 2, ['bez laktozy']),
      item('mleko z biedronki', 1, ['Bez  laktozy']),
      item('pomidory', 1, ['spaghetti']),
      item('Ogrórki'),
    ],
  });
  assert.deepEqual(body.items, [
    item('jabłka', 5),
    item('mleko', 3, ['bez laktozy']),
    item('mleko z biedronki', 2, ['bez laktozy']),
    item('pomidory', 3, ['spaghetti']),
    item('ogrórki', 2),
  ]);
});

test('the list keeps the order items were first added, and notes their order', async () => {
  const id = await newAccount();
  await call('POST', `accounts/${id}/items`, { items: [item('chleb', 1, ['razowy']), item('masło')] });
  await call('POST', `accounts/${id}/items`, { items: [item('jajka'), item('chleb', 1, ['krojony'])] });
  const { body } = await call('GET', `accounts/${id}/items`);
  assert.deepEqual(body.items, [item('chleb', 2, ['razowy', 'krojony']), item('masło'), item('jajka')]);
});

test('lists of different accounts are separate', async () => {
  const a = await newAccount();
  const b = await newAccount();
  await call('POST', `accounts/${a}/items`, { items: [item('mleko')] });
  await call('POST', `accounts/${b}/items`, { items: [item('mleko', 1, ['b'])] });
  assert.deepEqual((await call('GET', `accounts/${a}/items`)).body.items, [item('mleko')]);
  assert.deepEqual((await call('GET', `accounts/${b}/items`)).body.items, [item('mleko', 1, ['b'])]);
});

test('delete removes the whole item by name, with its notes; a missing one is fine', async () => {
  const id = await newAccount();
  await call('POST', `accounts/${id}/items`, { items: [item('mleko', 3, ['bez laktozy']), item('chleb')] });
  const { body } = await call('DELETE', `accounts/${id}/items/${encodeURIComponent('Mléko')}`);
  assert.deepEqual(body.items, [item('chleb')]);
  assert.equal((await call('DELETE', `accounts/${id}/items/mleko`)).status, 200);
  // Added again later: no old notes come back, and it goes to the end.
  await call('POST', `accounts/${id}/items`, { items: [item('mleko')] });
  assert.deepEqual((await call('GET', `accounts/${id}/items`)).body.items, [item('chleb'), item('mleko')]);
});

test('names with special characters survive the URL', async () => {
  const id = await newAccount();
  await call('POST', `accounts/${id}/items`, { items: [item('sok 100%/jabłko?'), item('chleb')] });
  const { body } = await call('DELETE', `accounts/${id}/items/${encodeURIComponent('sok 100%/jabłko?')}`);
  assert.deepEqual(body.items, [item('chleb')]);
});

test('shopping subtracts what was seen: additions made meanwhile survive', async () => {
  const id = await newAccount();
  await call('POST', `accounts/${id}/items`, { items: [item('mleko', 2, ['bez laktozy']), item('chleb'), item('masło')] });
  // While shopping: Asia adds one more mleko and a new item, and deletes masło.
  await call('POST', `accounts/${id}/items`, { items: [item('mleko'), item('jajka')] });
  await call('DELETE', `accounts/${id}/items/masło`);
  // Bought what was on screen except chleb (struck = not bought).
  const { body } = await call('POST', `accounts/${id}/shopping`, {
    store: 'Lidl Główna',
    bought: [{ name: 'mleko', quantity: 2 }, { name: 'masło', quantity: 1 }],
  });
  assert.deepEqual(body.items, [item('mleko', 1, ['bez laktozy']), item('chleb'), item('jajka')]);
});

test('shopping removes bought items with their notes, so a re-added one starts clean', async () => {
  const id = await newAccount();
  await call('POST', `accounts/${id}/items`, { items: [item('mleko', 2, ['bez laktozy'])] });
  const { body } = await call('POST', `accounts/${id}/shopping`, { store: 'Lidl', bought: [{ name: 'mleko', quantity: 2 }] });
  assert.deepEqual(body.items, []);
  await call('POST', `accounts/${id}/items`, { items: [item('mleko')] });
  assert.deepEqual((await call('GET', `accounts/${id}/items`)).body.items, [item('mleko')]);
});

test('bad bodies give 400 and change nothing', async () => {
  const id = await newAccount();
  await call('POST', `accounts/${id}/items`, { items: [item('chleb')] });
  const bad = [
    ['items', { raw: '{nope' }],
    ['items', { body: null }],
    ['items', { body: {} }],
    ['items', { body: { items: 'chleb' } }],
    ['items', { body: { items: [item('')] } }],
    ['items', { body: { items: [item('mleko', 0)] } }],
    ['items', { body: { items: [item('mleko', 1.5)] } }],
    ['items', { body: { items: [{ name: 'mleko', quantity: 1 }] } }],
    ['items', { body: { items: [item('mleko', 1, [' '])] } }],
    ['items', { body: { items: [item('mleko'), null] } }],
    ['shopping', { body: { bought: [] } }],
    ['shopping', { body: { store: 'Lidl', bought: [{ name: 'chleb' }] } }],
    ['shopping', { body: { store: 'Lidl', bought: [{ name: 'chleb', quantity: -1 }] } }],
  ];
  for (const [action, { body, raw }] of bad) {
    const response = await call('POST', `accounts/${id}/${action}`, body, { raw });
    assert.equal(response.status, 400, JSON.stringify(body ?? raw));
  }
  assert.equal((await call('DELETE', `accounts/${id}/items/%E0%A4%A`)).status, 400);
  assert.equal((await call('DELETE', `accounts/${id}/items/%20`)).status, 400);
  assert.deepEqual((await call('GET', `accounts/${id}/items`)).body.items, [item('chleb')]);
});
