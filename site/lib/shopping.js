// Shopping rules (docs/requirements.md §2.7). Struck items are the ones not bought.

import { itemKey } from './items.js';

// What Zakończ zakupy sends: every item not struck, with the quantity that was on screen.
// struck: a Set of item keys.
export function boughtItems(items, struck) {
  return items.filter((item) => !struck.has(itemKey(item))).map(({ name, quantity }) => ({ name, quantity }));
}

// The confirm dialog's numbers: lines bought, and lines that stay on the list.
export function confirmCounts(items, struck) {
  const bought = boughtItems(items, struck).length;
  return { bought, remaining: items.length - bought };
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
