import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, rememberAccount, routeHash, startRoute } from '../../site/lib/route.js';

const id = '3fabc981ff';

test('fragments map to pages and back', () => {
  const routes = [
    ['', { page: 'start' }],
    ['#listy', { page: 'accounts' }],
    [`#${id}`, { page: 'add', account: id }],
    [`#${id}/zakupy`, { page: 'stores', account: id }],
    [`#${id}/zakupy/Lidl%20G%C5%82%C3%B3wna`, { page: 'shop', account: id, store: 'Lidl Główna' }],
    [`#${id}/zakupy/a%2Fb%23c`, { page: 'shop', account: id, store: 'a/b#c' }],
  ];
  for (const [hash, route] of routes) {
    assert.deepEqual(parseRoute(hash), route, hash);
    assert.equal(routeHash(route), hash, hash);
  }
});

test('anything else is the start page; a broken store name is the store choice', () => {
  for (const hash of ['#', '#xyz', '#3FABC981FF', `#${id}/other`, `#${id}/zakupy/a/b`, '#listy/x', `#${id}0`]) {
    assert.deepEqual(parseRoute(hash), { page: 'start' }, hash);
  }
  assert.deepEqual(parseRoute(`#${id}/zakupy/`), { page: 'stores', account: id });
  assert.deepEqual(parseRoute(`#${id}/zakupy/%E0%A4%A`), { page: 'stores', account: id });
});

test('opened accounts keep their first-opened order, without duplicates', () => {
  assert.deepEqual(rememberAccount([], 'a'), ['a']);
  assert.deepEqual(rememberAccount(['a', 'b'], 'a'), ['a', 'b']);
  assert.deepEqual(rememberAccount(['a'], 'b'), ['a', 'b']);
});

test('the start page opens the only account, otherwise the account list', () => {
  assert.deepEqual(startRoute([id]), { page: 'add', account: id });
  assert.deepEqual(startRoute([]), { page: 'accounts' });
  assert.deepEqual(startRoute([id, 'aaaaaaaaaa']), { page: 'accounts' });
});
