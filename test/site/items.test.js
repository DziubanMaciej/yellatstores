import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatItem, itemKey, mergeItems, prepareItems } from '../../site/lib/items.js';
import { sampleData } from '../helpers/sample-data.js';

// Sample products: makaron (makarony), mleko, passata, pomidory (pomidor, pomidorów).
// Recipe: spaghetti (spaghetti bolońskie): pomidory, passata, makaron.
const data = sampleData();
const item = (name, quantity = 1, notes = []) => ({ name, quantity, notes });

test('typed lines become items with canonical names; no quantity counts as 1', () => {
  assert.deepEqual(prepareItems('2 pomidorów (dojrzałe)\nmleko\nchleb', data).items, [
    item('pomidory', 2, ['dojrzałe']),
    item('mleko'),
    item('chleb'),
  ]);
  assert.deepEqual(prepareItems('\n  \n', data), { items: [], unknown: [] });
});

test('lines of one Dodaj merge: quantities summed, notes kept once, unknown names too', () => {
  const text = '3 jabłka\n2 Jabłka\nmleko\n2 mleko (bez laktozy)\nmleko (Bez  laktozy)\n2 pomidory\nspaghetti\nogrórki\nOgrórki';
  assert.deepEqual(prepareItems(text, data).items, [
    item('jabłka', 5),
    item('mleko', 4, ['bez laktozy']),
    item('pomidory', 3, ['spaghetti']),
    item('passata', 1, ['spaghetti']),
    item('makaron', 1, ['spaghetti']),
    item('ogrórki', 2),
  ]);
});

test('unknown names with suggestions are listed once each, in list order, for the dialog', () => {
  const { unknown } = prepareItems('pomidorki\nxyz\nspagetti\n2 spagetti\npomidorki (małe)\nmlekoo', data);
  assert.deepEqual(unknown, [
    { name: 'pomidorki', suggestions: ['pomidory'] },
    { name: 'spagetti', suggestions: ['spaghetti'] },
    { name: 'mlekoo', suggestions: ['mleko'] },
  ]);
  // A recipe is suggested only for an entry without a quantity or notes.
  assert.deepEqual(prepareItems('2 spagetti', data).unknown, []);
});

test('mergeItems keeps the first spelling and position', () => {
  assert.deepEqual(mergeItems([item('Chleb', 1, ['a']), item('masło'), item('chleb', 2, ['A', 'b'])]), [
    item('Chleb', 3, ['a', 'b']),
    item('masło'),
  ]);
});

test('an item shows its quantity only when more than 1, then notes, then extra notes', () => {
  assert.equal(formatItem(item('chleb')), 'chleb');
  assert.equal(formatItem(item('mleko', 1, ['bez laktozy'])), 'mleko (bez laktozy)');
  assert.equal(formatItem(item('jabłka', 5, ['spaghetti'])), 'jabłka (5x, spaghetti)');
  assert.equal(formatItem(item('passata', 2), ['nie ma w tym sklepie']), 'passata (2x, nie ma w tym sklepie)');
});

test('the item key is the normalised name', () => {
  assert.equal(itemKey(item(' Jabłka ')), 'jablka');
});
