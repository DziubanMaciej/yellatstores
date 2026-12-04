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

// The line that picks the current group, in list coordinates: it slides from the top of the
// visible area (scrolled to the top) to its bottom (scrolled to the end), so the first and the
// last group can both be reached; in between it's near the middle. 0 when nothing scrolls.
export function probeLine(scrollTop, visibleHeight, scrollHeight) {
  const maxScroll = scrollHeight - visibleHeight;
  return maxScroll <= 0 ? 0 : scrollTop + (visibleHeight * scrollTop) / maxScroll;
}

// Index of the current group: the last group starting at or above the probe line (tops: each
// group's top, same units). The first group when the line is above all of them; -1 when there
// are no groups.
export function currentGroup(tops, line) {
  let current = tops.length > 0 ? 0 : -1;
  tops.forEach((top, i) => {
    if (top <= line + 1) {
      current = i;
    }
  });
  return current;
}
