// The URL fragment ⇄ page (docs/requirements.md §2.2), and the opened-accounts rules.
//   (none)                    start
//   #ustawienia               settings (no list open)
//   #<id>                     add      (Dodaj do listy)
//   #<id>/zakupy              stores   (Zrób zakupy: store choice)
//   #<id>/zakupy/<store>      shop
//   #<id>/ustawienia          settings (from a list)

const ACCOUNT_ID = /^[0-9a-f]{10}$/;

export function parseRoute(hash) {
  const [account, tab, store, ...rest] = hash.replace(/^#/, '').split('/');
  if (account === 'ustawienia' && tab === undefined) {
    return { page: 'settings', account: null };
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
      return route.account === null ? '#ustawienia' : `#${route.account}/ustawienia`;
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

// The opened accounts, [{ id, name }] in the order first opened (name null for lists without
// one). Older phones stored bare ids; they read as accounts without a name until opened again.
export function openedAccounts(stored) {
  return Array.isArray(stored) ? stored.map((a) => (typeof a === 'string' ? { id: a, name: null } : a)) : [];
}

// The opened accounts with this one added, or its name updated.
export function rememberAccount(accounts, id, name) {
  return accounts.some((a) => a.id === id) ? accounts.map((a) => (a.id === id ? { id, name } : a)) : [...accounts, { id, name }];
}

// Where the start page goes: the only opened account, otherwise settings (to pick or create one).
export function startRoute(accounts) {
  return accounts.length === 1 ? { page: 'add', account: accounts[0].id } : { page: 'settings', account: null };
}
