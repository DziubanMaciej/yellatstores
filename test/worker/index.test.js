import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../worker/index.js';

const env = { ASSETS: { fetch: async (request) => new Response(`asset ${new URL(request.url).pathname}`) } };

test('/api/ paths not handled yet give 404 JSON', async () => {
  const response = await worker.fetch(new Request('https://x.test/api/nothing'), env);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'not found' });
});

test('everything else is a static file', async () => {
  const response = await worker.fetch(new Request('https://x.test/data/stores.json'), env);
  assert.equal(await response.text(), 'asset /data/stores.json');
});
