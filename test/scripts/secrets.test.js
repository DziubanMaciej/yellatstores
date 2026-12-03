import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSecrets, wranglerEnv } from '../../scripts/lib/secrets.js';

const dir = mkdtempSync(join(tmpdir(), 'secrets-'));
const file = join(dir, '.secrets.json');
writeFileSync(file, JSON.stringify({ cloudflareApiToken: 'file-token', cloudflareAccountId: 'file-account', devSecret: 'file-dev' }));

test('secrets come from .secrets.json, and environment variables override them', () => {
  assert.deepEqual(loadSecrets({ env: {}, file }), {
    cloudflareApiToken: 'file-token',
    cloudflareAccountId: 'file-account',
    devSecret: 'file-dev',
  });
  assert.equal(loadSecrets({ env: { CLOUDFLARE_API_TOKEN: 'env-token' }, file }).cloudflareApiToken, 'env-token');
});

test('environment variables alone are enough (CI)', () => {
  const env = { CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a', DEV_SECRET: 'd' };
  assert.deepEqual(loadSecrets({ env, file: join(dir, 'missing.json') }), {
    cloudflareApiToken: 't',
    cloudflareAccountId: 'a',
    devSecret: 'd',
  });
});

test('missing secrets are all named in one error', () => {
  assert.throws(
    () => loadSecrets({ env: { DEV_SECRET: 'd' }, file: join(dir, 'missing.json') }),
    /Missing secrets: cloudflareApiToken \(or CLOUDFLARE_API_TOKEN\), cloudflareAccountId \(or CLOUDFLARE_ACCOUNT_ID\)\..*hosting\.md/,
  );
});

test('a broken .secrets.json is reported, not treated as missing', () => {
  const broken = join(dir, 'broken.json');
  writeFileSync(broken, '{ nope');
  assert.throws(() => loadSecrets({ env: {}, file: broken }), /broken\.json/);
});

test('wrangler gets the credentials as environment variables', () => {
  const env = wranglerEnv({ cloudflareApiToken: 't', cloudflareAccountId: 'a', devSecret: 'd' }, { PATH: '/bin' });
  assert.deepEqual(env, { PATH: '/bin', CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a' });
});
