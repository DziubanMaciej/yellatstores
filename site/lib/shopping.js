// Shopping rules (docs/requirements.md §2.7). Struck items are the ones not bought.

import { formatItem, itemKey } from './items.js';

// What Zakończ zakupy sends: every item not struck, with the quantity that was on screen.
// struck: a Set of item keys.
export function boughtItems(items, struck) {
  return items.filter((item) => !struck.has(itemKey(item))).map(({ name, quantity }) => ({ name, quantity }));
}

// The Zakończ zakupy dialog's text: what stays on the list (the struck items), if anything.
export function confirmMessage(items, struck) {
  const kept = items.filter((item) => struck.has(itemKey(item)));
  if (kept.length === 0) {
    return 'Wszystkie produkty zostały kupione i zostaną usunięte z listy.';
  }
  if (kept.length === items.length) {
    return 'Nic nie zostało kupione. Lista się nie zmieni.';
  }
  const lines = kept.map((item) => `- ${formatItem(item)}`).join('\n');
  return `Zakupy, które nie zostały kupione, pozostaną na liście:\n${lines}\n\nReszta zostanie usunięta.`;
}

// Index of the current group: the one at the middle of the list's visible area, i.e. the last
// group starting at or above that line. tops: each group's top; middle: scrollTop + half the
// visible height (same units). The first group when the line is above all of them; -1 when
// there are no groups.
export function currentGroup(tops, middle) {
  let current = tops.length > 0 ? 0 : -1;
  tops.forEach((top, i) => {
    if (top <= middle + 1) {
      current = i;
    }
  });
  return current;
}
