import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forgetAccount, openedAccounts, parentRoute, swipeRoute, parseRoute, rememberAccount, routeHash, startRoute } from '../../site/lib/route.js';

const id = '3fabc981ff';

test('fragments map to pages and back', () => {
  const routes = [
    ['', { page: 'start' }],
    ['#listy', { page: 'lists', account: null }],
    [`#${id}/ustawienia`, { page: 'settings', account: id }],
    [`#${id}/ustawienia/listy`, { page: 'lists', account: id }],
    [`#${id}/jadlospis`, { page: 'menu', account: id }],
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
  for (const hash of ['#', '#xyz', '#3FABC981FF', `#${id}/other`, `#${id}/zakupy/a/b`, '#ustawienia', '#listy/x', `#${id}/ustawienia/x`, `#${id}/ustawienia/listy/x`, `#${id}/listy`, `#${id}/jadlospis/x`, `#${id}0`]) {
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

test('the start page opens the last used list, else the only one, else the lists', () => {
  const two = [{ id, name: 'Dom' }, { id: 'aaaaaaaaaa', name: null }];
  assert.deepEqual(startRoute(two, 'aaaaaaaaaa'), { page: 'add', account: 'aaaaaaaaaa' });
  assert.deepEqual(startRoute(two, 'bbbbbbbbbb'), { page: 'lists', account: null }); // forgotten since
  assert.deepEqual(startRoute([{ id, name: 'Dom' }]), { page: 'add', account: id });
  assert.deepEqual(startRoute([]), { page: 'lists', account: null });
  assert.deepEqual(startRoute([{ id, name: null }, { id: 'aaaaaaaaaa', name: null }]), { page: 'lists', account: null });
});

test('the ← of settings goes to the list, of the lists to settings', () => {
  assert.deepEqual(parentRoute({ page: 'settings', account: id }), { page: 'add', account: id });
  assert.deepEqual(parentRoute({ page: 'lists', account: id }), { page: 'settings', account: id });
  assert.equal(parentRoute({ page: 'lists', account: null }), null);
});

test('forgetting a list removes only it from the phone', () => {
  const two = [{ id: 'a', name: 'Dom' }, { id: 'b', name: null }];
  assert.deepEqual(forgetAccount(two, 'a'), [{ id: 'b', name: null }]);
  assert.deepEqual(forgetAccount(two, 'c'), two);
});

test('swiping flips between the tabs: Jadłospis, Dodaj, Zrób zakupy', () => {
  const menu = { page: 'menu', account: id };
  const add = { page: 'add', account: id };
  const stores = { page: 'stores', account: id };
  const shop = { page: 'shop', account: id, store: 'Lidl' };
  assert.deepEqual(swipeRoute(menu, -80, 10), add);
  assert.deepEqual(swipeRoute(add, -80, 10), stores);
  assert.deepEqual(swipeRoute(add, 80, 0), menu);
  assert.deepEqual(swipeRoute(stores, 80, -10), add);
  assert.deepEqual(swipeRoute(shop, 80, 0), add);
  assert.equal(swipeRoute(menu, 80, 0), null); // nothing to the left
  assert.equal(swipeRoute(shop, -80, 0), null); // nothing to the right
  assert.equal(swipeRoute(add, -59, 0), null); // too short
  assert.equal(swipeRoute(add, -80, 41), null); // mostly scrolling
  assert.equal(swipeRoute({ page: 'settings', account: id }, -80, 0), null);
});
