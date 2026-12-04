// DOM wiring only; all list logic is in lib/ and api.js. Pages follow the URL fragment
// (lib/route.js, docs/requirements.md §2.2). localStorage keeps only the secret, the opened
// accounts, which account this phone gets notifications for, and the theme.

import { ApiError, createApi } from './api.js';
import { groupItems } from './lib/group.js';
import { formatItem, itemKey, prepareItems } from './lib/items.js';
import { renderLayoutSvg } from './lib/map.js';
import { openedAccounts, parseRoute, rememberAccount, routeHash, startRoute } from './lib/route.js';
import { boughtItems, confirmMessage, currentGroup } from './lib/shopping.js';
import { fixList } from './lib/suggest.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['secret-view', 'settings-view', 'missing-view', 'add-view', 'stores-view', 'shop-view'];
const NO_CONNECTION = 'Brak połączenia, spróbuj ponownie';

let data = null; // { products, recipes, stores }
let route = { page: 'start' };
let shopping = null; // { account, store, items, struck: Set of keys } while in a store
let leaving = false; // confirmed leaving the store with strikes
let listAccount = null; // whose list the Dodaj page shows

const storage = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  },
};

const api = createApi({ fetch: (...args) => fetch(...args), secret: () => storage.get('secret', '') });

async function loadData() {
  const load = async (name) => {
    const response = await fetch(`data/${name}.json`, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`${name}.json: ${response.status}`);
    }
    return response.json();
  };
  const [products, recipes, stores] = await Promise.all(['products', 'recipes', 'stores'].map(load));
  return { products, recipes, stores };
}

function show(view, { tabs = false } = {}) {
  for (const id of VIEWS) {
    $(id).hidden = id !== view;
  }
  $('tabs').hidden = !tabs;
  $('error').hidden = true;
  document.body.classList.toggle('shopping', view === 'shop-view'); // full-height layout
}

function showError(message) {
  $('error').textContent = message;
  $('error').hidden = false;
}

// Runs an API call; on failure shows what to do and returns undefined.
async function call(promise) {
  try {
    return await promise;
  } catch (error) {
    handleFailure(error);
    return undefined;
  }
}

function handleFailure(error) {
  if (!(error instanceof ApiError)) {
    throw error;
  }
  if (error.kind === 'secret') {
    showSecret('Złe hasło');
  } else if (error.kind === 'not-found') {
    show('missing-view');
  } else {
    showError(NO_CONNECTION);
  }
}

// ---- Dialogs ----

// buttons: [{ label, value, primary }]. Resolves to the chosen value, or null when closed
// (× or Back).
function ask(text, buttons) {
  const dialog = $('dialog');
  $('dialog-text').textContent = text;
  $('dialog-buttons').replaceChildren(
    ...buttons.map((button, i) => {
      const element = document.createElement('button');
      element.value = String(i + 1);
      element.textContent = button.label;
      element.className = button.primary ? 'primary' : '';
      return element;
    }),
  );
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === '' ? null : buttons[Number(dialog.returnValue) - 1].value), {
      once: true,
    });
  });
}

// ---- Pages ----

async function render() {
  const next = parseRoute(location.hash);
  if (shopping !== null && shopping.struck.size > 0 && next.page !== 'shop' && !leaving) {
    // Leaving a store with strikes (e.g. the phone's Back): ask first.
    const target = location.hash;
    history.pushState(null, '', routeHash(route));
    if (await confirmLeaving()) {
      location.hash = target;
    }
    return;
  }
  leaving = false;
  route = next;
  if (route.page !== 'shop') {
    shopping = null;
  }
  if (storage.get('secret', '') === '') {
    showSecret('');
    return;
  }
  switch (route.page) {
    case 'start':
      location.replace(routeHash(startRoute(accounts())));
      return;
    case 'settings':
      return showSettings();
    case 'add':
      return showAdd();
    case 'stores':
      return showStores();
    case 'shop':
      return showShop();
  }
}

function showSecret(message) {
  $('secret-message').textContent = message;
  $('secret-message').hidden = message === '';
  $('secret').value = '';
  show('secret-view');
  $('secret').focus();
}

// Settings: the lists (switch, create), and more below. From a list, the tabs stay visible.
function showSettings() {
  $('accounts').replaceChildren(
    ...accounts().map(({ id, name }) => {
      const link = document.createElement('a');
      link.href = `#${id}`;
      link.textContent = name ?? id;
      link.classList.toggle('current', id === route.account);
      return link;
    }),
  );
  $('new-list-message').hidden = true;
  const theme = storage.get('theme', 'system');
  for (const input of document.querySelectorAll('#theme input')) {
    input.checked = input.value === theme;
  }
  if (route.account === null) {
    show('settings-view');
  } else {
    showTabs('settings');
    show('settings-view', { tabs: true });
  }
  updateNotificationsSetting();
}

function showTabs(active) {
  $('tab-add').href = routeHash({ page: 'add', account: route.account });
  $('tab-shop').href = routeHash({ page: 'stores', account: route.account });
  $('tab-settings').href = routeHash({ page: 'settings', account: route.account });
  $('tab-add').classList.toggle('active', active === 'add');
  $('tab-shop').classList.toggle('active', active === 'shop');
  $('tab-settings').classList.toggle('active', active === 'settings');
}

const accounts = () => openedAccounts(storage.get('accounts', []));

// Runs a list call ({ name, items }); remembers the account and its name once it answered.
async function callList(account, promise) {
  const result = await call(promise);
  if (result === undefined) {
    return undefined;
  }
  storage.set('accounts', rememberAccount(accounts(), account, result.name));
  return result.items;
}

const loadItems = (account) => callList(account, api.getItems(account));

async function showAdd() {
  const account = route.account;
  showTabs('add');
  show('add-view', { tabs: true });
  updateAddButton();
  if (listAccount !== account) {
    $('list').replaceChildren();
  }
  $('list-status').textContent = 'Wczytywanie…';
  const items = await loadItems(account);
  if (items !== undefined && route.page === 'add' && route.account === account) {
    renderList(items);
  }
}

function renderList(items) {
  listAccount = route.account;
  $('list-status').textContent = items.length === 0 ? 'Lista jest pusta' : '';
  $('list').replaceChildren(
    ...items.map((item) => {
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = formatItem(item);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Usuń ${item.name}`);
      remove.addEventListener('click', () => removeItem(item));
      li.append(text, remove);
      return li;
    }),
  );
}

function updateAddButton() {
  $('add').disabled = $('add-text').value.trim() === '';
}

async function addToList() {
  const account = route.account;
  // One dialog per unknown name with suggestions; each pick fixes the textarea.
  for (const { name, suggestions } of prepareItems($('add-text').value, data).unknown) {
    const choice = await ask('Czy chodziło o?', [
      ...suggestions.map((s) => ({ label: s, value: s, primary: true })),
      { label: `Zostaw „${name}”`, value: name },
    ]);
    if (choice === null) {
      return;
    }
    if (choice !== name) {
      $('add-text').value = fixList($('add-text').value, name, choice);
    }
  }
  const { items } = prepareItems($('add-text').value, data);
  if (items.length === 0) {
    return;
  }
  $('add').disabled = true;
  const list = await callList(account, api.addItems(account, items));
  updateAddButton();
  if (list !== undefined) {
    $('add-text').value = '';
    updateAddButton();
    renderList(list);
  }
}

async function removeItem(item) {
  const choice = await ask(`Usunąć „${formatItem(item)}” z listy?`, [
    { label: 'Usuń', value: true, primary: true },
    { label: 'Anuluj', value: false },
  ]);
  if (choice) {
    const list = await callList(route.account, api.deleteItem(route.account, item.name));
    if (list !== undefined) {
      renderList(list);
    }
  }
}

// ---- Notifications (docs/requirements.md §2.6, §2.10) ----

const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function currentSubscription() {
  return (await navigator.serviceWorker.ready).pushManager.getSubscription();
}

// 'unsupported' | 'blocked' | 'on' | 'off', for this phone and the open list. A phone gets one
// list's notifications.
async function notificationsState(account) {
  if (!pushSupported) {
    return 'unsupported';
  }
  if (Notification.permission === 'denied') {
    return 'blocked';
  }
  const on = Notification.permission === 'granted' && storage.get('notifications', null) === account && (await currentSubscription()) !== null;
  return on ? 'on' : 'off';
}

const STATE_TEXT = {
  unsupported: 'Ten telefon nie obsługuje powiadomień.',
  blocked: 'Zablokowane w ustawieniach telefonu.',
  on: 'Włączone',
  off: 'Wyłączone',
};

async function updateNotificationsSetting() {
  const account = route.account;
  $('notifications-settings').hidden = account === null;
  if (account === null) {
    return;
  }
  const state = await notificationsState(account);
  if (route.page !== 'settings' || route.account !== account) {
    return;
  }
  $('notifications-state').textContent = STATE_TEXT[state];
  $('notifications-toggle').hidden = state === 'unsupported' || state === 'blocked';
  $('notifications-toggle').textContent = state === 'on' ? 'Wyłącz' : 'Włącz';
  $('notifications-toggle').className = state === 'on' ? '' : 'primary';
}

async function toggleNotifications() {
  $('notifications-toggle').disabled = true;
  try {
    if ((await notificationsState(route.account)) === 'on') {
      await disableNotifications(route.account);
    } else {
      await enableNotifications(route.account);
    }
  } finally {
    $('notifications-toggle').disabled = false;
    await updateNotificationsSetting();
  }
}

async function enableNotifications(account) {
  if ((await Notification.requestPermission()) !== 'granted') {
    return; // the state line then says it's blocked
  }
  const key = await call(api.pushKey());
  if (key === undefined) {
    return;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (subscription !== null && base64Url(subscription.options.applicationServerKey) !== key) {
      await subscription.unsubscribe(); // made with old keys
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    if ((await call(api.subscribe(account, subscription.toJSON()))) !== undefined) {
      storage.set('notifications', account);
    }
  } catch (error) {
    showError(`Nie udało się włączyć powiadomień (${error.message}).`);
  }
}

async function disableNotifications(account) {
  const subscription = await currentSubscription();
  if (subscription !== null && (await call(api.unsubscribe(account, subscription.endpoint))) === undefined) {
    return; // keep it on: the server would still send
  }
  await subscription?.unsubscribe();
  storage.set('notifications', null);
}

const base64Url = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function showStores() {
  showTabs('shop');
  $('stores').replaceChildren(
    ...Object.keys(data.stores).map((name) => {
      const link = document.createElement('a');
      link.href = routeHash({ page: 'shop', account: route.account, store: name });
      link.textContent = name;
      return link;
    }),
  );
  show('stores-view', { tabs: true });
}

async function showShop() {
  const { account, store } = route;
  if (!Object.hasOwn(data.stores, store)) {
    location.replace(routeHash({ page: 'stores', account }));
    return;
  }
  showTabs('shop');
  if (shopping?.account === account && shopping.store === store) {
    show('shop-view', { tabs: true });
    return;
  }
  $('store-name').textContent = store;
  $('groups').replaceChildren();
  $('map').innerHTML = '';
  show('shop-view', { tabs: true });
  const items = await loadItems(account);
  if (items === undefined || route.page !== 'shop' || route.account !== account || route.store !== store) {
    return;
  }
  shopping = { account, store, items, struck: new Set() };
  renderShop();
}

function renderShop() {
  const { store, items } = shopping;
  const groups = groupItems(items, data.stores[store], data.products);
  const counts = new Map(groups.filter((g) => g.section !== null).map((g) => [g.section, g.items.length]));
  $('map').innerHTML = renderLayoutSvg(data.stores[store], { counts });
  $('groups').replaceChildren(...groups.map(renderGroup));
  $('finish').disabled = items.length === 0;
  $('shop-list').scrollTop = 0;
  updateCurrentGroup();
}

function renderGroup(group) {
  const box = document.createElement('section');
  box.className = group.section === null ? 'group unknown' : 'group';
  box.dataset.section = group.section ?? '';
  const heading = document.createElement('h2');
  heading.textContent = group.title;
  const list = document.createElement('ul');
  for (const { item, reason } of group.items) {
    const li = document.createElement('li');
    li.textContent = formatItem(item, reason === null ? [] : [reason]);
    li.dataset.key = itemKey(item);
    li.classList.toggle('struck', shopping.struck.has(itemKey(item)));
    list.append(li);
  }
  box.append(heading, list);
  return box;
}

// The current group follows scrolling; scrolling to a tapped section suspends that until it ends.
let scrollingTo = null;

function updateCurrentGroup() {
  const list = $('shop-list');
  const groups = [...$('groups').children];
  const listTop = list.getBoundingClientRect().top;
  const tops = groups.map((g) => g.getBoundingClientRect().top - listTop + list.scrollTop);
  setCurrent(groups[currentGroup(tops, list.scrollTop + list.clientHeight / 2)]?.dataset.section ?? null);
}

function setCurrent(section) {
  for (const element of document.querySelectorAll('#shop-view [data-section]')) {
    element.classList.toggle('current', section !== '' && section !== null && element.dataset.section === section);
  }
}

function scrollToSection(section) {
  const group = $('groups').querySelector(`.group[data-section="${section}"]`);
  if (group === null) {
    return;
  }
  const list = $('shop-list');
  const top = Math.min(group.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop, list.scrollHeight - list.clientHeight);
  setCurrent(section);
  if (Math.abs(top - list.scrollTop) >= 1) {
    scrollingTo = section; // no scroll (and no scrollend) when it's already there
    list.scrollTo({ top, behavior: 'smooth' });
  }
}

async function confirmLeaving() {
  const choice = await ask('Wrócić do listy sklepów? Zaznaczenia zostaną utracone.', [
    { label: 'Wróć', value: true, primary: true },
    { label: 'Anuluj', value: false },
  ]);
  if (choice) {
    leaving = true;
  }
  return choice === true;
}

async function finishShopping() {
  const { account, store, items, struck } = shopping;
  const choice = await ask(confirmMessage(items, struck), [
    { label: 'Zakończ zakupy', value: true, primary: true },
    { label: 'Anuluj', value: false },
  ]);
  if (!choice) {
    return;
  }
  $('finish').disabled = true;
  const list = await callList(account, api.finishShopping(account, store, boughtItems(items, struck)));
  $('finish').disabled = false;
  if (list !== undefined) {
    shopping = null;
    location.hash = routeHash({ page: 'add', account });
    renderList(list); // at once, while the Dodaj page reloads it
  }
}

// ---- Events ----

$('secret-view').addEventListener('submit', (event) => {
  event.preventDefault();
  storage.set('secret', $('secret').value.trim());
  render();
});
$('new-list').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = $('new-list-name').value.trim();
  if (name === '') {
    return;
  }
  $('create-account').disabled = true;
  let id;
  try {
    id = await api.createAccount(name);
  } catch (error) {
    if (error instanceof ApiError && error.kind === 'name-taken') {
      $('new-list-message').textContent = 'Lista o tej nazwie już istnieje';
      $('new-list-message').hidden = false;
    } else {
      handleFailure(error);
    }
  } finally {
    $('create-account').disabled = false;
  }
  if (id !== undefined) {
    $('new-list-name').value = '';
    storage.set('accounts', rememberAccount(accounts(), id, name));
    location.hash = routeHash({ page: 'add', account: id });
  }
});
$('theme').addEventListener('change', (event) => {
  const theme = event.target.value;
  storage.set('theme', theme);
  if (theme === 'system') {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = theme;
  }
});
$('add-text').addEventListener('input', updateAddButton);
$('notifications-toggle').addEventListener('click', toggleNotifications);
$('add-form').addEventListener('submit', (event) => {
  event.preventDefault();
  addToList();
});
$('back-to-stores').addEventListener('click', async () => {
  if (shopping !== null && shopping.struck.size > 0 && !(await confirmLeaving())) {
    return;
  }
  location.hash = routeHash({ page: 'stores', account: route.account });
});
$('groups').addEventListener('click', (event) => {
  const li = event.target.closest('li[data-key]');
  if (li === null || shopping === null) {
    return;
  }
  const key = li.dataset.key;
  if (!shopping.struck.delete(key)) {
    shopping.struck.add(key);
  }
  li.classList.toggle('struck', shopping.struck.has(key));
});
$('map').addEventListener('click', (event) => {
  const section = event.target.closest('.has-items[data-section]');
  if (section !== null) {
    scrollToSection(section.dataset.section);
  }
});
$('shop-list').addEventListener('scroll', () => {
  if (scrollingTo === null) {
    updateCurrentGroup();
  }
});
$('shop-list').addEventListener('scrollend', () => {
  scrollingTo = null;
});
$('finish').addEventListener('click', finishShopping);
window.addEventListener('hashchange', render);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && route.page === 'add' && !$('add-view').hidden) {
    showAdd();
  }
});

try {
  data = await loadData();
} catch (e) {
  $('loading').hidden = true;
  showError(`Nie udało się wczytać danych (${e.message}). Odśwież stronę.`);
  throw e;
}
$('loading').hidden = true;
if (pushSupported) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
render();
