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

// Index of the current group: the topmost one in the visible part of the list, i.e. the last
// group starting at or above the list's visible top. tops: each group's top, in the same units
// as scrollTop. Before any scrolling that's the first group; -1 when there are no groups.
export function currentGroup(tops, scrollTop) {
  let current = tops.length > 0 ? 0 : -1;
  tops.forEach((top, i) => {
    if (top <= scrollTop + 1) {
      current = i;
    }
  });
  return current;
}
