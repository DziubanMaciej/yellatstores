import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assembleSite, deploy } from '../../scripts/deploy.js';

test('_site/ holds site/ at the root and data/ under data/, and nothing stale', () => {
  const root = mkdtempSync(join(tmpdir(), 'deploy-'));
  mkdirSync(join(root, 'site/lib'), { recursive: true });
  mkdirSync(join(root, 'data'));
  mkdirSync(join(root, '_site'));
  writeFileSync(join(root, 'site/index.html'), 'index');
  writeFileSync(join(root, 'site/lib/a.js'), 'a');
  writeFileSync(join(root, 'data/stores.json'), '{}');
  writeFileSync(join(root, '_site/stale.txt'), 'old');

  assembleSite(root);

  assert.equal(readFileSync(join(root, '_site/index.html'), 'utf8'), 'index');
  assert.equal(readFileSync(join(root, '_site/lib/a.js'), 'utf8'), 'a');
  assert.equal(readFileSync(join(root, '_site/data/stores.json'), 'utf8'), '{}');
  assert.equal(existsSync(join(root, '_site/stale.txt')), false);
});

test('deploy only accepts dev or prod', () => {
  assert.throws(() => deploy('staging'), /Usage: node scripts\/deploy\.js dev\|prod/);
  assert.throws(() => deploy(undefined), /Usage/);
});
