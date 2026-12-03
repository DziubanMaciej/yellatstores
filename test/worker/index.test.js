import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../worker/index.js';
import { createD1 } from '../helpers/d1.js';

const env = {
  DB: createD1(),
  SECRET: 's3cret',
  ASSETS: { fetch: async (request) => new Response(`asset ${new URL(request.url).pathname}`) },
};

test('/api/ goes to the API', async () => {
  const response = await worker.fetch(new Request('https://x.test/api/nothing', { headers: { authorization: 'Bearer s3cret' } }), env, { waitUntil() {} });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'not found' });
});

test('everything else is a static file', async () => {
  const response = await worker.fetch(new Request('https://x.test/data/stores.json'), env);
  assert.equal(await response.text(), 'asset /data/stores.json');
});
