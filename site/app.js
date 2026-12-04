// DOM wiring only; all list logic is in lib/ and api.js. Pages follow the URL fragment
// (lib/route.js, docs/requirements.md §2.2). localStorage keeps only the secret, the opened
// accounts, the list used last, which account this phone gets notifications for, and the theme.

import { ApiError, createApi } from './api.js';
import { fillIcons, icon } from './icons.js';
import { groupItems } from './lib/group.js';
import { formatItem, itemKey, prepareItems } from './lib/items.js';
import { renderLayoutSvg } from './lib/map.js';
import { forgetAccount, openedAccounts, parentRoute, parseRoute, rememberAccount, routeHash, startRoute, swipeRoute } from './lib/route.js';
import { boughtItems, confirmMessage, currentGroup, probeLine } from './lib/shopping.js';
import { fixList } from './lib/suggest.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['secret-view', 'settings-view', 'lists-view', 'missing-view', 'menu-view', 'add-view', 'stores-view', 'shop-view'];
const NO_CONNECTION = 'Brak połączenia, spróbuj ponownie';

let data = null; // { products, recipes, stores }
let route = { page: 'start' };
let previousHash = ''; // the page before this one, for the ← of settings pages
let shopping = null; // { account, store, items, struck: Set of keys } while in a store
let leaving = false; // confirmed leaving the store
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
  $('topbar').hidden = !tabs;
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
  if (shopping !== null && next.page !== 'shop' && !leaving) {
    // Leaving the store any way (a tab, a swipe, the phone's Back): ask first.
    const target = location.hash;
    history.pushState(null, '', routeHash(route));
    if (await confirmLeaving()) {
      location.hash = target;
    }
    return;
  }
  leaving = false;
  previousHash = routeHash(route);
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
      location.replace(routeHash(startRoute(accounts(), storage.get('last', null))));
      return;
    case 'settings':
      return showSettings();
    case 'lists':
      return showLists();
    case 'menu':
      showTabs('menu');
      return show('menu-view', { tabs: true });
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

function showTabs(active) {
  storage.set('last', route.account);
  $('tab-menu').href = routeHash({ page: 'menu', account: route.account });
  $('tab-add').href = routeHash({ page: 'add', account: route.account });
  $('tab-shop').href = routeHash({ page: 'stores', account: route.account });
  $('tab-settings').href = routeHash({ page: 'settings', account: route.account });
  $('tab-menu').classList.toggle('active', active === 'menu');
  $('tab-add').classList.toggle('active', active === 'add');
  $('tab-shop').classList.toggle('active', active === 'shop');
  $('topbar-name').textContent = accountName(route.account);
  $('topbar-store').textContent = route.page === 'shop' ? route.store : '';
}

// ---- Settings (docs/requirements.md §2.10): full-screen pages, left with ← ----

function goBack() {
  const parent = routeHash(parentRoute(route));
  if (previousHash === parent) {
    history.back(); // so the phone's Back doesn't return here
  } else {
    location.replace(parent);
  }
}

function showSettings() {
  $('current-list-name').textContent = `Aktualna lista: ${accountName(route.account)}`;
  $('current-list').href = routeHash({ page: 'lists', account: route.account });
  selectSegment('theme', storage.get('theme', 'system'));
  show('settings-view');
  updateNotificationsSetting();
}

function selectSegment(id, value) {
  for (const button of $(id).querySelectorAll('button')) {
    button.setAttribute('aria-checked', String(button.value === value));
  }
}

function showLists() {
  const list = accounts();
  $('lists-back').hidden = parentRoute(route) === null;
  $('lists-empty').hidden = list.length > 0;
  $('accounts').hidden = list.length === 0;
  $('accounts').replaceChildren(...list.map(listRow));
  show('lists-view');
}

function listRow({ id, name }) {
  const row = document.createElement('div');
  row.className = 'row';
  const link = document.createElement('a');
  link.className = 'row-link';
  link.href = routeHash({ page: 'add', account: id });
  const text = document.createElement('span');
  text.className = 'row-text';
  const title = document.createElement('span');
  title.className = 'row-title';
  title.textContent = name ?? id;
  text.append(title);
  if (id === route.account) {
    const sub = document.createElement('span');
    sub.className = 'row-sub';
    sub.textContent = 'Otwarta';
    text.append(sub);
  }
  const badge = icon('list');
  const circle = document.createElement('span');
  circle.className = 'row-icon green';
  circle.append(badge);
  link.append(circle, text);
  const copy = iconButton('copy', `Kopiuj link do „${name ?? id}”`, () => copyLink(id, copy));
  const remove = iconButton('delete', `Usuń „${name ?? id}” z telefonu`, () => forgetList(id, name ?? id));
  row.append(link, copy, remove);
  return row;
}

function iconButton(name, label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.append(icon(name));
  button.addEventListener('click', onClick);
  return button;
}

async function copyLink(id, button) {
  const url = `${location.origin}${location.pathname}#${id}`;
  try {
    await navigator.clipboard.writeText(url);
    button.replaceChildren(icon('check'));
    setTimeout(() => button.replaceChildren(icon('copy')), 1500);
  } catch {
    await ask(`Link do listy:\n${url}`, [{ label: 'OK', value: true, primary: true }]);
  }
}

async function forgetList(id, name) {
  const choice = await ask(`Usunąć „${name}” z tego telefonu?\nSama lista zostanie, można ją znowu otworzyć z linku.`, [
    { label: 'Usuń', value: true, primary: true },
    { label: 'Anuluj', value: false },
  ]);
  if (!choice) {
    return;
  }
  if (storage.get('notifications', null) === id && (await notificationsState(id)) === 'on') {
    await disableNotifications(id); // a forgotten list shouldn't keep notifying this phone
  }
  storage.set('accounts', forgetAccount(accounts(), id));
  if (id === route.account) {
    location.replace(routeHash({ page: 'lists', account: null }));
  } else {
    showLists();
  }
}

function openNewList() {
  $('new-list-name').value = '';
  $('new-list-message').hidden = true;
  $('new-list-dialog').showModal();
}

async function createList(event) {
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
      $('new-list-dialog').close();
      handleFailure(error);
    }
  } finally {
    $('create-account').disabled = false;
  }
  if (id !== undefined) {
    $('new-list-dialog').close();
    storage.set('accounts', rememberAccount(accounts(), id, name));
    location.hash = routeHash({ page: 'add', account: id });
  }
}

function setTheme(theme) {
  storage.set('theme', theme);
  if (theme === 'system') {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = theme;
  }
  selectSegment('theme', theme);
  updateBarsColor();
}

// The phone's status and navigation bars take the page's background, not a colour of their own.
function updateBarsColor() {
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}

const accounts = () => openedAccounts(storage.get('accounts', []));
const accountName = (id) => accounts().find((a) => a.id === id)?.name ?? id;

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
};

async function updateNotificationsSetting() {
  const account = route.account;
  const state = await notificationsState(account);
  if (route.page !== 'settings' || route.account !== account) {
    return;
  }
  $('notifications-state').textContent = STATE_TEXT[state] ?? '';
  $('notifications-state').hidden = !(state in STATE_TEXT);
  $('notifications').hidden = state in STATE_TEXT;
  selectSegment('notifications', state);
}

async function setNotifications(wanted) {
  const account = route.account;
  if ((await notificationsState(account)) === wanted) {
    return;
  }
  selectSegment('notifications', wanted); // at once; corrected below if it fails
  for (const button of $('notifications').querySelectorAll('button')) {
    button.disabled = true;
  }
  try {
    if (wanted === 'on') {
      await enableNotifications(account);
    } else {
      await disableNotifications(account);
    }
  } finally {
    for (const button of $('notifications').querySelectorAll('button')) {
      button.disabled = false;
    }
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
  setCurrent(groups[currentGroup(tops, probeLine(list.scrollTop, list.clientHeight, list.scrollHeight))]?.dataset.section ?? null);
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
  const text = shopping.struck.size > 0 ? 'Wyjść ze sklepu? Zaznaczenia zostaną utracone.' : 'Wyjść ze sklepu?';
  const choice = await ask(text, [
    { label: 'Wyjdź', value: true, primary: true },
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
$('settings-back').addEventListener('click', goBack);
$('lists-back').addEventListener('click', goBack);
$('new-list').addEventListener('click', openNewList);
$('new-list-form').addEventListener('submit', createList);
$('new-list-cancel').addEventListener('click', () => $('new-list-dialog').close());
$('theme').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button !== null) {
    setTheme(button.value);
  }
});
$('notifications').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button !== null) {
    setNotifications(button.value);
  }
});
$('add-text').addEventListener('input', updateAddButton);
$('add-form').addEventListener('submit', (event) => {
  event.preventDefault();
  addToList();
});
// Swipes flip the tabs; not ones starting in the text box (moving the cursor) or on a dialog.
let touchStart = null;
document.addEventListener('touchstart', (event) => {
  const inside = event.target.closest('textarea, input, dialog');
  touchStart = event.touches.length === 1 && inside === null ? event.touches[0] : null;
});
document.addEventListener('touchend', (event) => {
  if (touchStart === null || $('tabs').hidden) {
    return;
  }
  const end = event.changedTouches[0];
  const next = swipeRoute(route, end.clientX - touchStart.clientX, end.clientY - touchStart.clientY);
  touchStart = null;
  if (next !== null) {
    location.hash = routeHash(next);
  }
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
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateBarsColor);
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
fillIcons();
if (pushSupported) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
render();
