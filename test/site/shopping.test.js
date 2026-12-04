import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boughtItems, confirmCounts, currentGroup } from '../../site/lib/shopping.js';

const items = [
  { name: 'Jabłka', quantity: 5, notes: ['spaghetti'] },
  { name: 'mleko', quantity: 1, notes: [] },
  { name: 'chleb', quantity: 2, notes: [] },
];

test('everything not struck is bought, with the quantity on screen', () => {
  assert.deepEqual(boughtItems(items, new Set(['mleko'])), [
    { name: 'Jabłka', quantity: 5 },
    { name: 'chleb', quantity: 2 },
  ]);
  assert.deepEqual(boughtItems(items, new Set(['jablka', 'mleko', 'chleb'])), []);
  assert.equal(boughtItems(items, new Set()).length, 3);
});

test('the confirm dialog counts lines bought and lines staying', () => {
  assert.deepEqual(confirmCounts(items, new Set(['chleb'])), { bought: 2, remaining: 1 });
  assert.deepEqual(confirmCounts([], new Set()), { bought: 0, remaining: 0 });
});

test('the current group is the last one starting at or above the middle line', () => {
  const tops = [0, 120, 300];
  assert.equal(currentGroup(tops, 0), 0);
  assert.equal(currentGroup(tops, 118.9), 0);
  assert.equal(currentGroup(tops, 119.5), 1); // within 1px: scrolling to a group can stop just short
  assert.equal(currentGroup(tops, 120), 1);
  assert.equal(currentGroup(tops, 1000), 2);
  assert.equal(currentGroup([], 0), -1);
});
