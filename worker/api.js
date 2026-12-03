// The API under /api/ (docs/data_layout.md#api). env: { DB, SECRET }.

import { accountExists, addItems, confirmShopping, createAccount, deleteItem, listItems } from './db.js';

const ACCOUNT_ID = /^[0-9a-f]{10}$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function handleApi(request, env) {
  try {
    if (!authorized(request, env.SECRET)) {
      throw new HttpError(401, 'wrong secret');
    }
    return Response.json(await route(request, env.DB));
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}

async function route(request, db) {
  const parts = new URL(request.url).pathname.split('/').slice(2); // after "/api/"
  const method = request.method;
  if (parts.length === 1 && parts[0] === 'accounts' && method === 'POST') {
    return { id: await newAccount(db) };
  }
  if (parts[0] !== 'accounts' || parts.length < 3 || !ACCOUNT_ID.test(parts[1])) {
    throw new HttpError(404, 'not found');
  }
  const account = parts[1];
  const action = parts.slice(2);
  let change;
  if (action.length === 1 && action[0] === 'items' && method === 'GET') {
    change = null;
  } else if (action.length === 1 && action[0] === 'items' && method === 'POST') {
    const { items } = await readBody(request, { items: isItemList });
    change = () => addItems(db, account, items);
  } else if (action.length === 2 && action[0] === 'items' && method === 'DELETE') {
    const name = decodeName(action[1]);
    change = () => deleteItem(db, account, name);
  } else if (action.length === 1 && action[0] === 'shopping' && method === 'POST') {
    const { bought } = await readBody(request, { store: isText, bought: isBoughtList });
    change = () => confirmShopping(db, account, bought);
  } else {
    throw new HttpError(404, 'not found');
  }
  if (!(await accountExists(db, account))) {
    throw new HttpError(404, 'no such account');
  }
  await change?.();
  return { items: await listItems(db, account) };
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

async function newAccount(db) {
  for (let attempt = 0; ; attempt++) {
    const id = [...crypto.getRandomValues(new Uint8Array(5))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (!(await accountExists(db, id))) {
      await createAccount(db, id);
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
const isCount = (value) => Number.isSafeInteger(value) && value > 0;
const isItemList = (value) =>
  Array.isArray(value) &&
  value.every((item) => isText(item?.name) && isCount(item.quantity) && Array.isArray(item.notes) && item.notes.every(isText));
const isBoughtList = (value) => Array.isArray(value) && value.every((item) => isText(item?.name) && isCount(item.quantity));
