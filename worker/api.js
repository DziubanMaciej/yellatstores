// The API under /api/ (docs/data_layout.md#api).
// env: { DB, SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT }. ctx.waitUntil keeps the
// Worker alive for the notifications after the response. send(subscription, message) is the
// push sender (replaced in tests).

import { accountExists, accountName, addItems, confirmShopping, createAccount, deleteItem, deleteSubscription, listItems, saveSubscription } from './db.js';
import { normalize } from '../site/lib/normalize.js';
import { addedMessage, notifyAccount, removedMessage, shoppingDoneMessage } from './notify.js';
import { sendPush } from './push.js';

const ACCOUNT_ID = /^[0-9a-f]{10}$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function handleApi(request, env, ctx, send = defaultSender(env)) {
  try {
    if (!authorized(request, env.SECRET)) {
      throw new HttpError(401, 'wrong secret');
    }
    const notify = (account, message) => ctx.waitUntil(notifyAccount(env.DB, account, message, send));
    return Response.json(await route(request, env, notify));
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}

const defaultSender = (env) => (subscription, message) =>
  sendPush(subscription, message, {
    vapid: { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
    subject: env.VAPID_SUBJECT,
  });

async function route(request, env, notify) {
  const db = env.DB;
  const url = new URL(request.url);
  const parts = url.pathname.split('/').slice(2); // after "/api/"
  const method = request.method;
  if (parts.length === 1 && parts[0] === 'accounts' && method === 'POST') {
    const { name } = await readBody(request, { name: isListName });
    return { id: await newAccount(db, name.trim()), name: name.trim() };
  }
  if (parts.length === 1 && parts[0] === 'push-key' && method === 'GET') {
    return { key: env.VAPID_PUBLIC_KEY };
  }
  if (parts[0] !== 'accounts' || parts.length < 3 || !ACCOUNT_ID.test(parts[1])) {
    throw new HttpError(404, 'not found');
  }
  const account = parts[1];
  const action = parts.slice(2);
  const accountUrl = `${url.origin}/#${account}`;
  let change;
  let after = null; // makes the notification to send once the change is made (or null: none)
  if (action.length === 1 && action[0] === 'items' && method === 'GET') {
    change = null;
  } else if (action.length === 1 && action[0] === 'items' && method === 'POST') {
    const { items } = await readBody(request, { items: isItemList });
    change = () => addItems(db, account, items);
    after = items.length === 0 ? null : () => addedMessage(items, accountUrl);
  } else if (action.length === 2 && action[0] === 'items' && method === 'DELETE') {
    const name = decodeName(action[1]);
    let removed;
    change = async () => {
      removed = (await listItems(db, account)).find((item) => normalize(item.name) === normalize(name));
      await deleteItem(db, account, name);
    };
    after = () => (removed === undefined ? null : removedMessage(removed, accountUrl));
  } else if (action.length === 1 && action[0] === 'shopping' && method === 'POST') {
    const { store, bought } = await readBody(request, { store: isText, bought: isBoughtList });
    change = () => confirmShopping(db, account, bought);
    after = (list) => shoppingDoneMessage(store, list.length, accountUrl);
  } else if (action.length === 1 && action[0] === 'subscriptions' && method === 'POST') {
    const subscription = await readBody(request, { endpoint: isPushEndpoint, keys: isPushKeys });
    if (!(await accountExists(db, account))) {
      throw new HttpError(404, 'no such account');
    }
    await saveSubscription(db, account, subscription);
    return {};
  } else if (action.length === 1 && action[0] === 'subscriptions' && method === 'DELETE') {
    const { endpoint } = await readBody(request, { endpoint: isPushEndpoint });
    await deleteSubscription(db, account, endpoint); // nothing to do if it's not there
    return {};
  } else {
    throw new HttpError(404, 'not found');
  }
  const name = await accountName(db, account);
  if (name === undefined) {
    throw new HttpError(404, 'no such account');
  }
  await change?.();
  const list = await listItems(db, account);
  const message = after?.(list) ?? null;
  if (message !== null) {
    notify(account, message);
  }
  return { name, items: list };
}

// Constant-time comparison, so the secret can't be guessed from response times.
function authorized(request, secret) {
  const given = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length) {
    return false;
  }
  let difference = 0;
  for (let i = 0; i < given.length; i++) {
    difference |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return difference === 0;
}

async function newAccount(db, name) {
  for (let attempt = 0; ; attempt++) {
    const id = [...crypto.getRandomValues(new Uint8Array(5))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (!(await accountExists(db, id))) {
      if (!(await createAccount(db, id, name))) {
        throw new HttpError(409, 'name taken');
      }
      return id;
    }
    if (attempt === 2) {
      throw new Error('could not find a free account id');
    }
  }
}

async function readBody(request, fields) {
  let body;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, 'body is not JSON');
  }
  for (const [field, valid] of Object.entries(fields)) {
    if (body === null || typeof body !== 'object' || !valid(body[field])) {
      throw new HttpError(400, `bad ${field}`);
    }
  }
  return body;
}

function decodeName(text) {
  try {
    const name = decodeURIComponent(text);
    if (isText(name)) {
      return name;
    }
  } catch {}
  throw new HttpError(400, 'bad name');
}

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const MAX_LIST_NAME = 40;
const isListName = (value) => isText(value) && value.trim().length <= MAX_LIST_NAME;
const isCount = (value) => Number.isSafeInteger(value) && value > 0;
const isItemList = (value) =>
  Array.isArray(value) &&
  value.every((item) => isText(item?.name) && isCount(item.quantity) && Array.isArray(item.notes) && item.notes.every(isText));
const isPushEndpoint = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};
const isPushKeys = (value) => isText(value?.p256dh) && isText(value.auth);
const isBoughtList = (value) => Array.isArray(value) && value.every((item) => isText(item?.name) && isCount(item.quantity));
