// From typed text to list items (docs/requirements.md §2.4), merging, and showing an item.
// A list item: { name, quantity, notes }, as stored by the Worker.

import { expandRecipes } from './expand.js';
import { normalize } from './normalize.js';
import { parseEntry, splitEntries } from './parse.js';
import { productMatcher } from './resolve.js';
import { suggest } from './suggest.js';

// data: { products, recipes }. Returns:
//   items: merged list items to send (canonical names for known products, typed text otherwise)
//   unknown: [{ name, suggestions }] for unknown names that have suggestions, once per name, in
//     list order (the "Czy chodziło o?" dialogs)
export function prepareItems(text, data) {
  const match = productMatcher(data.products);
  const entries = expandRecipes(splitEntries(text).map(parseEntry), data.recipes);
  const unknown = new Map();
  const items = entries.map((entry) => {
    const product = match(entry.name);
    if (product === null && !unknown.has(normalize(entry.name))) {
      const withRecipes = entry.quantity === null && entry.notes.length === 0;
      unknown.set(normalize(entry.name), { name: entry.name, suggestions: suggest(entry.name, data, { withRecipes }) });
    }
    return { name: product ?? entry.name, quantity: entry.quantity ?? 1, notes: entry.notes };
  });
  return {
    items: mergeItems(items),
    unknown: [...unknown.values()].filter((u) => u.suggestions.length > 0),
  };
}

// Items with the same normalised name become one, where the first one was: quantities summed,
// notes kept once each (compared normalised), first spelling kept. The Worker merges with
// what's already on the list the same way.
export function mergeItems(items) {
  const merged = new Map();
  for (const { name, quantity, notes } of items) {
    const key = normalize(name);
    const item = merged.get(key) ?? { name, quantity: 0, notes: [] };
    item.quantity += quantity;
    for (const note of notes) {
      if (!item.notes.some((n) => normalize(n) === normalize(note))) {
        item.notes.push(note);
      }
    }
    merged.set(key, item);
  }
  return [...merged.values()];
}

// "jabłka (5x, spaghetti)": the quantity only when more than 1, then the notes, then extra
// notes (e.g. why it's unknown in a store).
export function formatItem({ name, quantity, notes }, extra = []) {
  const shown = [...(quantity > 1 ? [`${quantity}x`] : []), ...notes, ...extra];
  return shown.length === 0 ? name : `${name} (${shown.join(', ')})`;
}

// What identifies an item on the list (the Worker's key).
export const itemKey = (item) => normalize(item.name);
