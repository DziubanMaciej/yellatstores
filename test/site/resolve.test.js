import { test } from 'node:test';
import assert from 'node:assert/strict';
import { locate, productMatcher } from '../../site/lib/resolve.js';
import { sampleData } from '../helpers/sample-data.js';

const data = sampleData();
const match = productMatcher(data.products);

test('names and aliases match exactly after normalisation, giving the canonical name', () => {
  assert.equal(match(' POMIDORÓW '), 'pomidory');
  assert.equal(match('Makarony'), 'makaron');
  assert.equal(match('mleko'), 'mleko');
  assert.equal(match('mleko 2'), null);
  assert.equal(match('xyz'), null);
});

test('locate finds the section, or why the product is unknown', () => {
  const store = data.stores['Lidl Główna']; // makaron → 2, passata → null, mleko unassigned
  assert.deepEqual(locate('makaron', store), { section: 2 });
  assert.deepEqual(locate('passata', store), { unknown: 'nie ma w tym sklepie' });
  assert.deepEqual(locate('mleko', store), { unknown: 'nieprzypisany w tym sklepie' });
  assert.deepEqual(locate(null, store), { unknown: 'nieznany produkt' });
});
