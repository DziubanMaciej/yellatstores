import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupItems } from '../../site/lib/group.js';
import { formatItem } from '../../site/lib/items.js';
import { sampleData } from '../helpers/sample-data.js';

// Sample store sections, in order: 1 Warzywa, 2 Makarony, 3 Nabiał.
// makaron → 2, pomidory → 1, passata → not in store, mleko unassigned.
const item = (name, quantity = 1, notes = []) => ({ name, quantity, notes });
const shown = (groups) => groups.map((g) => [g.section, g.title, g.items.map(({ item, reason }) => formatItem(item, reason ? [reason] : []))]);

test('groups follow the store section order, keep list order inside, and Nieznane is last', () => {
  const data = sampleData();
  const items = [item('xyz'), item('makaron'), item('pomidory', 2, ['dojrzałe']), item('passata'), item('mleko'), item('Makarony', 1, ['pełnoziarnisty'])];
  assert.deepEqual(shown(groupItems(items, data.stores['Lidl Główna'], data.products)), [
    [1, 'Warzywa', ['pomidory (2x, dojrzałe)']],
    [2, 'Makarony', ['makaron', 'Makarony (pełnoziarnisty)']],
    [null, 'Nieznane', ['xyz (nieznany produkt)', 'passata (nie ma w tym sklepie)', 'mleko (nieprzypisany w tym sklepie)']],
  ]);
});

test('groups hold the list items themselves, and the reason separately', () => {
  const data = sampleData();
  const pomidory = item('pomidory');
  const [warzywa, nieznane] = groupItems([pomidory, item('xyz')], data.stores['Lidl Główna'], data.products);
  assert.equal(warzywa.items[0].item, pomidory);
  assert.equal(warzywa.items[0].reason, null);
  assert.equal(nieznane.items[0].reason, 'nieznany produkt');
});

test('sections without items and an empty Nieznane group are left out', () => {
  const data = sampleData();
  data.stores['Lidl Główna'].products.mleko = 3;
  const store = data.stores['Lidl Główna'];
  assert.deepEqual(shown(groupItems([item('mleko')], store, data.products)), [[3, 'Nabiał', ['mleko']]]);
  assert.deepEqual(groupItems([], store, data.products), []);
});
