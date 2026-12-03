// Shopping view: group list items by store section (docs/requirements.md §2.7).

import { locate, productMatcher } from './resolve.js';

export const UNKNOWN_TITLE = 'Nieznane';

// items: list items. Returns groups:
//   { section: id | null, title, items: [{ item, reason }] }
// reason is null in sections, and why the item is unknown in the Nieznane group.
// Sections come in stores.json order and only when they have items; inside a group, items keep
// the list order. Unknown items come last, in one group (section: null).
export function groupItems(items, store, products) {
  const match = productMatcher(products);
  const bySection = new Map(store.sections.map((section) => [section.id, []]));
  const unknown = [];
  for (const item of items) {
    const place = locate(match(item.name), store);
    if (place.unknown) {
      unknown.push({ item, reason: place.unknown });
    } else {
      bySection.get(place.section).push({ item, reason: null });
    }
  }
  const groups = store.sections
    .filter((section) => bySection.get(section.id).length > 0)
    .map((section) => ({ section: section.id, title: section.name, items: bySection.get(section.id) }));
  if (unknown.length > 0) {
    groups.push({ section: null, title: UNKNOWN_TITLE, items: unknown });
  }
  return groups;
}
