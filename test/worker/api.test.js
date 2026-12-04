import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { handleApi } from '../../worker/api.js';
import { createD1 } from '../helpers/d1.js';

const SECRET = 's3cret';
let env;
let pushed; // [endpoint, message] sent by the fake push sender
let waiting; // promises handed to ctx.waitUntil

beforeEach(() => {
  env = { DB: createD1(), SECRET, VAPID_PUBLIC_KEY: 'BPublicKey' };
  pushed = [];
  waiting = [];
});

const ctx = { waitUntil: (promise) => waiting.push(promise) };
const fakeSend = async (subscription, message) => {
  pushed.push([subscription.endpoint, message]);
  return 201;
};

async function call(method, path, body, { secret = SECRET, raw } = {}) {
  const headers = secret === null ? {} : { authorization: `Bearer ${secret}` };
  const response = await handleApi(
    new Request(`https://x.test/api/${path}`, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) }),
    env,
    ctx,
    fakeSend,
  );
  await Promise.all(waiting);
  return { status: response.status, body: await response.json() };
}

let lists = 0;
async function newAccount(name = `Lista ${++lists}`) {
  const { status, body } = await call('POST', 'accounts', { name });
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

test('a new account has a 10-hex-character id, its name and an empty list', async () => {
  const created = await call('POST', 'accounts', { name: '  Pimpki ' });
  assert.equal(created.status, 200);
  assert.match(created.body.id, /^[0-9a-f]{10}$/);
  assert.equal(created.body.name, 'Pimpki');
  assert.notEqual(await newAccount(), created.body.id);
  assert.deepEqual(await call('GET', `accounts/${created.body.id}/items`), { status: 200, body: { name: 'Pimpki', items: [] } });
});

test('list names are unique, compared normalised', async () => {
  await newAccount('Pimpki');
  for (const name of ['Pimpki', 'pimpki', ' PIMPKI ', 'Pímpki']) {
    assert.deepEqual(await call('POST', 'accounts', { name }), { status: 409, body: { error: 'name taken' } }, name);
  }
  assert.equal((await call('POST', 'accounts', { name: 'Pimpki 2' })).status, 200);
});

test('a list needs a name of at most 40 characters', async () => {
  for (const body of [undefined, {}, { name: '' }, { name: '  ' }, { name: 5 }, { name: 'x'.repeat(41) }]) {
    assert.equal((await call('POST', 'accounts', body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await call('POST', 'accounts', { name: 'x'.repeat(40) })).status, 200);
});

test('lists made before names existed have none', async () => {
  await env.DB.prepare("INSERT INTO accounts (id, created_at) VALUES ('aaaaaaaaaa', 'then')").run();
  assert.deepEqual(await call('GET', 'accounts/aaaaaaaaaa/items'), { status: 200, body: { name: null, items: [] } });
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

const subscription = (endpoint) => ({ endpoint, expirationTime: null, keys: { p256dh: 'BKey', auth: 'Auth' } });

test('the push key is public to secret holders', async () => {
  assert.deepEqual(await call('GET', 'push-key'), { status: 200, body: { key: 'BPublicKey' } });
  assert.equal((await call('GET', 'push-key', undefined, { secret: null })).status, 401);
});

test('adding and shopping notify every phone of the account, the sender included', async () => {
  const id = await newAccount();
  const other = await newAccount();
  assert.deepEqual(await call('POST', `accounts/${id}/subscriptions`, subscription('https://push.test/me')), { status: 200, body: {} });
  await call('POST', `accounts/${id}/subscriptions`, subscription('https://push.test/asia'));
  await call('POST', `accounts/${other}/subscriptions`, subscription('https://push.test/someone-else'));

  await call('POST', `accounts/${id}/items`, { items: [item('jabłka', 2), item('mleko')] });
  const added = { title: 'Lista zakupów', body: 'Dodano: jabłka (2x), mleko', url: `https://x.test/#${id}` };
  assert.deepEqual(pushed.sort(), [['https://push.test/asia', added], ['https://push.test/me', added]]);

  pushed = [];
  await call('POST', `accounts/${id}/shopping`, { store: 'Lidl Główna', bought: [{ name: 'mleko', quantity: 1 }] });
  assert.deepEqual(pushed.map(([, m]) => m.body), ['Lidl Główna. Zostało na liście: 1.', 'Lidl Główna. Zostało na liście: 1.']);

  pushed = [];
  await call('DELETE', `accounts/${id}/items/Jabłka`);
  assert.deepEqual(pushed.map(([, m]) => m.body), ['Usunięto: jabłka (2x)', 'Usunięto: jabłka (2x)']);

  pushed = [];
  await call('DELETE', `accounts/${id}/items/jabłka`); // already gone
  await call('GET', `accounts/${id}/items`);
  await call('POST', `accounts/${id}/items`, { items: [] });
  assert.deepEqual(pushed, []); // nothing on deleting what's gone, reading, or adding nothing
});

test('subscribing again from another account moves the phone there', async () => {
  const a = await newAccount();
  const b = await newAccount();
  await call('POST', `accounts/${a}/subscriptions`, subscription('https://push.test/phone'));
  await call('POST', `accounts/${b}/subscriptions`, subscription('https://push.test/phone'));
  await call('POST', `accounts/${a}/items`, { items: [item('mleko')] });
  assert.deepEqual(pushed, []);
  await call('POST', `accounts/${b}/items`, { items: [item('mleko')] });
  assert.equal(pushed.length, 1);
});

test('bad subscriptions give 400; unknown accounts 404', async () => {
  const id = await newAccount();
  for (const body of [{}, { endpoint: 'http://push.test/x', keys: { p256dh: 'k', auth: 'a' } }, { endpoint: 'nope', keys: { p256dh: 'k', auth: 'a' } }, { endpoint: 'https://push.test/x', keys: { p256dh: 'k' } }]) {
    assert.equal((await call('POST', `accounts/${id}/subscriptions`, body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await call('POST', 'accounts/0123456789/subscriptions', subscription('https://push.test/x'))).status, 404);
});

test('turning notifications off removes the phone from the account', async () => {
  const id = await newAccount();
  await call('POST', `accounts/${id}/subscriptions`, subscription('https://push.test/me'));
  await call('POST', `accounts/${id}/subscriptions`, subscription('https://push.test/asia'));
  assert.deepEqual(await call('DELETE', `accounts/${id}/subscriptions`, { endpoint: 'https://push.test/me' }), { status: 200, body: {} });
  assert.equal((await call('DELETE', `accounts/${id}/subscriptions`, { endpoint: 'https://push.test/me' })).status, 200); // again: fine
  await call('POST', `accounts/${id}/items`, { items: [item('mleko')] });
  assert.deepEqual(pushed.map(([endpoint]) => endpoint), ['https://push.test/asia']);
  assert.equal((await call('DELETE', `accounts/${id}/subscriptions`, {})).status, 400);
});

test('a phone can only be removed from the account it belongs to', async () => {
  const a = await newAccount();
  const b = await newAccount();
  await call('POST', `accounts/${a}/subscriptions`, subscription('https://push.test/phone'));
  await call('DELETE', `accounts/${b}/subscriptions`, { endpoint: 'https://push.test/phone' });
  await call('POST', `accounts/${a}/items`, { items: [item('mleko')] });
  assert.equal(pushed.length, 1);
});
