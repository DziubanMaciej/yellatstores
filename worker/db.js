// The database side of the API (docs/data_layout.md#database). db is a D1 binding.
// Every change is one batch, which D1 runs as a transaction.

import { normalize } from '../site/lib/normalize.js';

// false when another list already has this name (compared normalised).
export async function createAccount(db, id, name) {
  try {
    await db
      .prepare('INSERT INTO accounts (id, created_at, name, name_key) VALUES (?, ?, ?, ?)')
      .bind(id, new Date().toISOString(), name, normalize(name))
      .run();
    return true;
  } catch (error) {
    if (/UNIQUE/.test(error.message) && /name_key/.test(error.message)) {
      return false;
    }
    throw error;
  }
}

// The list's name (null for lists made before names existed), or undefined: no such account.
export async function accountName(db, id) {
  const row = await db.prepare('SELECT name FROM accounts WHERE id = ?').bind(id).first();
  return row === null ? undefined : row.name;
}

export async function accountExists(db, id) {
  return (await accountName(db, id)) !== undefined;
}

// [{ name, quantity, notes }] in list order, notes in the order they were added.
export async function listItems(db, account) {
  const [items, notes] = await db.batch([
    db.prepare('SELECT key, name, quantity FROM items WHERE account = ? ORDER BY added').bind(account),
    db.prepare('SELECT key, note FROM notes WHERE account = ? ORDER BY added').bind(account),
  ]);
  const notesOf = new Map();
  for (const { key, note } of notes.results) {
    notesOf.set(key, [...(notesOf.get(key) ?? []), note]);
  }
  return items.results.map(({ key, name, quantity }) => ({ name, quantity, notes: notesOf.get(key) ?? [] }));
}

// Merges items into the list: same key → quantities summed, notes kept once each.
export async function addItems(db, account, items) {
  const statements = [];
  for (const { name, quantity, notes } of items) {
    const key = normalize(name);
    statements.push(
      db
        .prepare(
          `INSERT INTO items (account, key, name, quantity, added)
           VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(added), 0) + 1 FROM items WHERE account = ?1))
           ON CONFLICT (account, key) DO UPDATE SET quantity = quantity + excluded.quantity`,
        )
        .bind(account, key, name, quantity),
    );
    for (const note of notes) {
      statements.push(
        db
          .prepare(
            `INSERT INTO notes (account, key, note_key, note, added)
             VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(added), 0) + 1 FROM notes WHERE account = ?1))
             ON CONFLICT DO NOTHING`,
          )
          .bind(account, key, normalize(note), note),
      );
    }
  }
  if (statements.length > 0) {
    await db.batch(statements);
  }
}

export async function deleteItem(db, account, name) {
  const key = normalize(name);
  await db.batch([
    db.prepare('DELETE FROM notes WHERE account = ? AND key = ?').bind(account, key),
    db.prepare('DELETE FROM items WHERE account = ? AND key = ?').bind(account, key),
  ]);
}

// Subtracts the bought quantities; items with nothing left go, with their notes. Names no longer
// on the list are ignored.
export async function confirmShopping(db, account, bought) {
  await db.batch([
    ...bought.map(({ name, quantity }) =>
      db.prepare('UPDATE items SET quantity = quantity - ? WHERE account = ? AND key = ?').bind(quantity, account, normalize(name)),
    ),
    db
      .prepare('DELETE FROM notes WHERE account = ?1 AND key IN (SELECT key FROM items WHERE account = ?1 AND quantity <= 0)')
      .bind(account),
    db.prepare('DELETE FROM items WHERE account = ? AND quantity <= 0').bind(account),
  ]);
}

// A phone's subscription belongs to one account; subscribing again (e.g. from another account)
// moves it there.
export async function saveSubscription(db, account, { endpoint, keys }) {
  await db
    .prepare(
      `INSERT INTO subscriptions (endpoint, account, p256dh, auth) VALUES (?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET account = excluded.account, p256dh = excluded.p256dh, auth = excluded.auth`,
    )
    .bind(endpoint, account, keys.p256dh, keys.auth)
    .run();
}

export async function deleteSubscription(db, account, endpoint) {
  await db.prepare('DELETE FROM subscriptions WHERE account = ? AND endpoint = ?').bind(account, endpoint).run();
}
