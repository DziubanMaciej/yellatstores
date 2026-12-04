// The URL fragment ⇄ page (docs/requirements.md §2.2), and the opened-accounts rules.
//   (none)                    start
//   #listy                    lists    (no list open: pick or create one)
//   #<id>                     add      (Dodaj do listy)
//   #<id>/zakupy              stores   (Zrób zakupy: store choice)
//   #<id>/zakupy/<store>      shop
//   #<id>/ustawienia          settings
//   #<id>/ustawienia/listy    lists    (from settings)

const ACCOUNT_ID = /^[0-9a-f]{10}$/;

export function parseRoute(hash) {
  const [account, tab, store, ...rest] = hash.replace(/^#/, '').split('/');
  if (account === 'listy' && tab === undefined) {
    return { page: 'lists', account: null };
  }
  if (!ACCOUNT_ID.test(account ?? '') || rest.length > 0) {
    return { page: 'start' };
  }
  if (tab === undefined) {
    return { page: 'add', account };
  }
  if (tab === 'ustawienia' && store === undefined) {
    return { page: 'settings', account };
  }
  if (tab === 'ustawienia' && store === 'listy') {
    return { page: 'lists', account };
  }
  if (tab !== 'zakupy') {
    return { page: 'start' };
  }
  if (store === undefined || store === '') {
    return { page: 'stores', account };
  }
  try {
    return { page: 'shop', account, store: decodeURIComponent(store) };
  } catch {
    return { page: 'stores', account };
  }
}

export function routeHash(route) {
  switch (route.page) {
    case 'settings':
      return `#${route.account}/ustawienia`;
    case 'lists':
      return route.account === null ? '#listy' : `#${route.account}/ustawienia/listy`;
    case 'add':
      return `#${route.account}`;
    case 'stores':
      return `#${route.account}/zakupy`;
    case 'shop':
      return `#${route.account}/zakupy/${encodeURIComponent(route.store)}`;
    default:
      return '';
  }
}

// Where the ← button of a settings page goes: settings → the list, lists → settings. null: none
// (lists with no list open).
export function parentRoute(route) {
  if (route.page === 'settings') {
    return { page: 'add', account: route.account };
  }
  if (route.page === 'lists' && route.account !== null) {
    return { page: 'settings', account: route.account };
  }
  return null;
}

// Where a horizontal swipe on an account page goes, like flipping tabs: left (dx < 0) from Dodaj to
// Zrób zakupy, right back. null when it isn't a swipe (too short, or mostly vertical, e.g.
// scrolling) or there's no tab that way.
export const SWIPE_MIN = 60; // px

export function swipeRoute(route, dx, dy) {
  if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < 2 * Math.abs(dy)) {
    return null;
  }
  if (dx < 0 && route.page === 'add') {
    return { page: 'stores', account: route.account };
  }
  if (dx > 0 && (route.page === 'stores' || route.page === 'shop')) {
    return { page: 'add', account: route.account };
  }
  return null;
}

// The opened accounts, [{ id, name }] in the order first opened (name null for lists without
// one). Older phones stored bare ids; they read as accounts without a name until opened again.
export function openedAccounts(stored) {
  return Array.isArray(stored) ? stored.map((a) => (typeof a === 'string' ? { id: a, name: null } : a)) : [];
}

// The opened accounts without this one (forgotten on this phone; the list itself stays).
export function forgetAccount(accounts, id) {
  return accounts.filter((a) => a.id !== id);
}

// The opened accounts with this one added, or its name updated.
export function rememberAccount(accounts, id, name) {
  return accounts.some((a) => a.id === id) ? accounts.map((a) => (a.id === id ? { id, name } : a)) : [...accounts, { id, name }];
}

// Where the start page goes: the only opened account, otherwise the lists (to pick or create one).
export function startRoute(accounts) {
  return accounts.length === 1 ? { page: 'add', account: accounts[0].id } : { page: 'lists', account: null };
}
