// Matching names to products, and finding a product's place in a store.

import { normalize } from './normalize.js';

// name → canonical product name, or null. Matches product names and aliases, normalised.
export function productMatcher(products) {
  const byName = new Map();
  for (const [name, product] of Object.entries(products)) {
    for (const form of [name, ...product.aliases]) {
      byName.set(normalize(form), name);
    }
  }
  return (name) => byName.get(normalize(name)) ?? null;
}

export const UNKNOWN_PRODUCT = 'nieznany produkt';
export const NOT_ASSIGNED = 'nieprzypisany w tym sklepie';
export const NOT_IN_STORE = 'nie ma w tym sklepie';

// product: canonical name or null. { section: id } when the store has it in a section,
// otherwise { unknown: reason }.
export function locate(product, store) {
  if (product === null) {
    return { unknown: UNKNOWN_PRODUCT };
  }
  if (!Object.hasOwn(store.products, product)) {
    return { unknown: NOT_ASSIGNED };
  }
  const section = store.products[product];
  return section === null ? { unknown: NOT_IN_STORE } : { section };
}
