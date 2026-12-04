// Notification texts (Polish, docs/requirements.md §2.6) and sending them to an account's phones.

import { formatItem } from '../site/lib/items.js';

const MAX_NAMES = 5;

// items: the items just added. url: where tapping the notification goes.
export function addedMessage(items, url) {
  const names = items.slice(0, MAX_NAMES).map((item) => formatItem(item));
  const more = items.length > MAX_NAMES ? ` i ${items.length - MAX_NAMES} więcej` : '';
  return { title: 'Lista zakupów', body: `Dodano: ${names.join(', ')}${more}`, url };
}

export function removedMessage(item, url) {
  return { title: 'Lista zakupów', body: `Usunięto: ${formatItem(item)}`, url };
}

export function shoppingDoneMessage(store, remaining, url) {
  const rest = remaining === 0 ? 'Lista jest pusta.' : `Zostało na liście: ${remaining}.`;
  return { title: 'Zakupy zrobione', body: `${store}. ${rest}`, url };
}

// Sends message to every subscription of the account (the sender's phone included, for now).
// Subscriptions the push service no longer knows (404/410) are deleted. Never throws: a failed
// notification must not fail the request.
export async function notifyAccount(db, account, message, send) {
  const { results } = await db.prepare('SELECT endpoint, p256dh, auth FROM subscriptions WHERE account = ?').bind(account).all();
  await Promise.all(
    results.map(async (subscription) => {
      try {
        const status = await send(subscription, message);
        if (status === 404 || status === 410) {
          await db.prepare('DELETE FROM subscriptions WHERE endpoint = ?').bind(subscription.endpoint).run();
        }
      } catch (error) {
        console.log(`push to ${new URL(subscription.endpoint).origin} failed: ${error.message}`);
      }
    }),
  );
}
