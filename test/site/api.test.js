import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, createApi } from '../../site/api.js';

// A fake fetch that records requests and answers with the given status and body.
function fakeFetch(status = 200, body = { items: [] }) {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, method: options.method, headers: options.headers, body: options.body && JSON.parse(options.body) });
    return new Response(JSON.stringify(body), { status });
  };
  return { fetch, calls };
}

const item = { name: 'mleko', quantity: 2, notes: [] };

test('each call sends the secret and the right request', async () => {
  const { fetch, calls } = fakeFetch(200, { items: [item], name: 'Pimpki', id: '3fabc981ff', key: 'BKey' });
  const api = createApi({ fetch, secret: () => 'pass' });
  assert.equal(await api.createAccount('Pimpki'), '3fabc981ff');
  assert.deepEqual(await api.getItems('3fabc981ff'), { items: [item], name: 'Pimpki', id: '3fabc981ff', key: 'BKey' });
  await api.addItems('3fabc981ff', [item]);
  await api.deleteItem('3fabc981ff', 'sok 100%/jabłko');
  await api.finishShopping('3fabc981ff', 'Lidl', [{ name: 'mleko', quantity: 2 }]);
  assert.equal(await api.pushKey(), 'BKey');
  await api.subscribe('3fabc981ff', { endpoint: 'https://push.test/x', keys: { p256dh: 'k', auth: 'a' } });
  await api.unsubscribe('3fabc981ff', 'https://push.test/x');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.body]),
    [
      ['POST', '/api/accounts', { name: 'Pimpki' }],
      ['GET', '/api/accounts/3fabc981ff/items', undefined],
      ['POST', '/api/accounts/3fabc981ff/items', { items: [item] }],
      ['DELETE', '/api/accounts/3fabc981ff/items/sok%20100%25%2Fjab%C5%82ko', undefined],
      ['POST', '/api/accounts/3fabc981ff/shopping', { store: 'Lidl', bought: [{ name: 'mleko', quantity: 2 }] }],
      ['GET', '/api/push-key', undefined],
      ['POST', '/api/accounts/3fabc981ff/subscriptions', { endpoint: 'https://push.test/x', keys: { p256dh: 'k', auth: 'a' } }],
      ['DELETE', '/api/accounts/3fabc981ff/subscriptions', { endpoint: 'https://push.test/x' }],
    ],
  );
  assert.ok(calls.every((c) => c.headers.authorization === 'Bearer pass'));
  assert.equal(calls[2].headers['content-type'], 'application/json');
});

test('failures become ApiErrors of a kind the page can act on', async () => {
  const kindOf = async (fetch) => {
    try {
      await createApi({ fetch, secret: () => 'x' }).getItems('3fabc981ff');
    } catch (error) {
      assert.ok(error instanceof ApiError);
      return error.kind;
    }
    assert.fail('no error');
  };
  assert.equal(await kindOf(fakeFetch(401).fetch), 'secret');
  assert.equal(await kindOf(fakeFetch(404).fetch), 'not-found');
  assert.equal(await kindOf(fakeFetch(409).fetch), 'name-taken');
  assert.equal(await kindOf(fakeFetch(500).fetch), 'network');
  assert.equal(await kindOf(async () => { throw new TypeError('Failed to fetch'); }), 'network');
});
