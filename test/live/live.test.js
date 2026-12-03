// Runs against the dev Worker on Cloudflare, after deploying the current code there.
// Needs .secrets.json (or the CI environment variables), and fails without them.
// All live tests stay in this one file so the deploy runs once.

import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { devUrl } from '../helpers/live.js';

let base;
before(async () => {
  base = await devUrl();
}, { timeout: 180_000 });

test('the site and the data are served', async () => {
  const index = await fetch(`${base}/`);
  assert.equal(index.status, 200);
  assert.match(await index.text(), /<script type="module" src="app.js">/);
  const stores = await fetch(`${base}/data/stores.json`);
  assert.deepEqual(await stores.json(), JSON.parse(readFileSync('data/stores.json', 'utf8')));
});

test('unknown /api/ paths give 404', async () => {
  const response = await fetch(`${base}/api/nothing`);
  assert.equal(response.status, 404);
});
