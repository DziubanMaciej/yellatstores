import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addedMessage, notifyAccount, removedMessage, shoppingDoneMessage } from '../../worker/notify.js';
import { createD1 } from '../helpers/d1.js';

const item = (name, quantity = 1, notes = []) => ({ name, quantity, notes });
const url = 'https://x.test/#3fabc981ff';

test('the added message names at most 5 items, as shown on the list', () => {
  assert.deepEqual(addedMessage([item('jabłka', 2), item('mleko'), item('chleb', 1, ['razowy'])], url), {
    title: 'Lista zakupów',
    body: 'Dodano: jabłka (2x), mleko, chleb (razowy)',
    url,
  });
  const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((n) => item(n));
  assert.equal(addedMessage(many, url).body, 'Dodano: a, b, c, d, e i 3 więcej');
  assert.equal(addedMessage(many.slice(0, 5), url).body, 'Dodano: a, b, c, d, e');
});

test('the removed message names the item as it was on the list', () => {
  assert.deepEqual(removedMessage(item('mleko', 3, ['bez laktozy']), url), { title: 'Lista zakupów', body: 'Usunięto: mleko (3x, bez laktozy)', url });
});

test('the shopping-done message says the store and what is left', () => {
  assert.deepEqual(shoppingDoneMessage('Biedronka Hynka', 2, url), { title: 'Zakupy zrobione', body: 'Biedronka Hynka. Zostało na liście: 2.', url });
  assert.equal(shoppingDoneMessage('Biedronka Hynka', 0, url).body, 'Biedronka Hynka. Lista jest pusta.');
});

test('every subscription of the account gets it; gone ones are deleted; failures are swallowed', async () => {
  const db = createD1();
  const insert = (endpoint, account) =>
    db.prepare("INSERT INTO subscriptions (endpoint, account, p256dh, auth) VALUES (?, ?, 'k', 'a')").bind(endpoint, account).run();
  await db.prepare("INSERT INTO accounts (id, created_at) VALUES ('aaaaaaaaaa', 'now'), ('bbbbbbbbbb', 'now')").run();
  await insert('https://p.test/ok', 'aaaaaaaaaa');
  await insert('https://p.test/gone', 'aaaaaaaaaa');
  await insert('https://p.test/expired', 'aaaaaaaaaa');
  await insert('https://p.test/broken', 'aaaaaaaaaa');
  await insert('https://p.test/other', 'bbbbbbbbbb');
  const sent = [];
  const status = { ok: 201, gone: 410, expired: 404 };
  await notifyAccount(db, 'aaaaaaaaaa', { title: 't' }, async (subscription, message) => {
    sent.push([subscription.endpoint, message.title]);
    const name = subscription.endpoint.split('/').pop();
    if (name === 'broken') throw new Error('network down');
    return status[name];
  });
  assert.deepEqual(sent.map(([e]) => e).sort(), ['https://p.test/broken', 'https://p.test/expired', 'https://p.test/gone', 'https://p.test/ok']);
  const { results } = await db.prepare('SELECT endpoint FROM subscriptions ORDER BY endpoint').all();
  assert.deepEqual(results.map((r) => r.endpoint), ['https://p.test/broken', 'https://p.test/ok', 'https://p.test/other']);
});
