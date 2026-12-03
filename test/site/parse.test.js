import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEntry, splitEntries } from '../../site/lib/parse.js';

test('the list is split on newlines only; entries are trimmed and empty ones dropped', () => {
  assert.deepEqual(splitEntries('  mleko \r\n\n chleb, masło;ser \n   \n'), ['mleko', 'chleb, masło;ser']);
  assert.deepEqual(splitEntries(''), []);
});

// [name, quantity, ...notes]
const parsed = (entry) => {
  const { name, quantity, notes } = parseEntry(entry);
  return [name, quantity, ...notes];
};

test('every quantity form from the spec becomes a number', () => {
  for (const entry of ['2 mleko', '2x mleko', '2X mleko', 'x2 mleko', '2 x mleko', 'mleko 2x', 'mleko x2']) {
    assert.deepEqual(parsed(entry), ['mleko', 2], entry);
  }
  assert.deepEqual(parsed('12 jajek'), ['jajek', 12]);
  assert.deepEqual(parsed('1 mleko'), ['mleko', 1]);
  assert.deepEqual(parsed('1x mleko'), ['mleko', 1]);
  assert.deepEqual(parsed('02 mleko'), ['mleko', 2]);
  assert.deepEqual(parsed('2 mleko kokosowe'), ['mleko kokosowe', 2]);
});

test('Polish number words 1-10 are quantities, with or without diacritics', () => {
  const words = [
    ['jeden', 1], ['jedna', 1], ['jedno', 1], ['dwa', 2], ['dwie', 2], ['trzy', 3], ['cztery', 4],
    ['pięć', 5], ['sześć', 6], ['siedem', 7], ['osiem', 8], ['dziewięć', 9], ['dziesięć', 10],
  ];
  for (const [word, n] of words) {
    assert.deepEqual(parsed(`${word} jajek`), ['jajek', n], word);
  }
  assert.deepEqual(parsed('Piec jajek'), ['jajek', 5]);
});

test('forms that are not quantities stay in the name', () => {
  assert.deepEqual(parsed('mleko 2'), ['mleko 2', null]);
  assert.deepEqual(parsed('mleko 2l'), ['mleko 2l', null]);
  assert.deepEqual(parsed('500g mąki'), ['500g mąki', null]);
  assert.deepEqual(parsed('2 xylitol'), ['xylitol', 2]);
  assert.deepEqual(parsed('2'), ['2', null]);
  assert.deepEqual(parsed('dwa'), ['dwa', null]);
  assert.deepEqual(parsed('jedenaście jajek'), ['jedenaście jajek', null]);
});

test('each ( ) group is a note; commas inside a note stay in it', () => {
  assert.deepEqual(parsed('mleko (bez laktozy)'), ['mleko', null, 'bez laktozy']);
  assert.deepEqual(parsed('2 mleko (bez laktozy)'), ['mleko', 2, 'bez laktozy']);
  assert.deepEqual(parsed('mleko (2l, bez laktozy) (Łaciate)'), ['mleko', null, '2l, bez laktozy', 'Łaciate']);
  assert.deepEqual(parsed('mleko (tanie) 2x'), ['mleko', 2, 'tanie']);
  assert.deepEqual(parsed('mleko ()'), ['mleko', null]);
});
