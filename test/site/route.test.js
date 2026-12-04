import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openedAccounts, parseRoute, rememberAccount, routeHash, startRoute } from '../../site/lib/route.js';

const id = '3fabc981ff';

test('fragments map to pages and back', () => {
  const routes = [
    ['', { page: 'start' }],
    ['#ustawienia', { page: 'settings', account: null }],
    [`#${id}/ustawienia`, { page: 'settings', account: id }],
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
  for (const hash of ['#', '#xyz', '#3FABC981FF', `#${id}/other`, `#${id}/zakupy/a/b`, '#ustawienia/x', `#${id}/ustawienia/x`, '#listy', `#${id}0`]) {
    assert.deepEqual(parseRoute(hash), { page: 'start' }, hash);
  }
  assert.deepEqual(parseRoute(`#${id}/zakupy/`), { page: 'stores', account: id });
  assert.deepEqual(parseRoute(`#${id}/zakupy/%E0%A4%A`), { page: 'stores', account: id });
});

test('opened accounts keep their first-opened order and their latest name', () => {
  assert.deepEqual(rememberAccount([], 'a', 'Dom'), [{ id: 'a', name: 'Dom' }]);
  const two = [{ id: 'a', name: 'Dom' }, { id: 'b', name: null }];
  assert.deepEqual(rememberAccount(two, 'b', 'Pimpki'), [{ id: 'a', name: 'Dom' }, { id: 'b', name: 'Pimpki' }]);
  assert.deepEqual(rememberAccount(two, 'a', 'Dom'), two);
});

test('opened accounts stored as bare ids by older versions still read', () => {
  assert.deepEqual(openedAccounts(['a', { id: 'b', name: 'B' }]), [{ id: 'a', name: null }, { id: 'b', name: 'B' }]);
  assert.deepEqual(openedAccounts(null), []);
  assert.deepEqual(openedAccounts('junk'), []);
});

test('the start page opens the only account, otherwise settings', () => {
  assert.deepEqual(startRoute([{ id, name: 'Dom' }]), { page: 'add', account: id });
  assert.deepEqual(startRoute([]), { page: 'settings', account: null });
  assert.deepEqual(startRoute([{ id, name: null }, { id: 'aaaaaaaaaa', name: null }]), { page: 'settings', account: null });
});
