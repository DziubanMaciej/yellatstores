import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync('site/manifest.json', 'utf8'));

test('the app can be installed: standalone, starting at the site root (the start page)', () => {
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.match(readFileSync('site/index.html', 'utf8'), /<link rel="manifest" href="manifest.json" \/>/);
});

test('each icon exists as a PNG of the size the manifest says', () => {
  assert.deepEqual(manifest.icons.map((i) => [i.sizes, i.purpose]), [['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']]);
  for (const icon of manifest.icons) {
    const png = readFileSync(`site/${icon.src}`);
    assert.equal(png.subarray(1, 4).toString(), 'PNG', icon.src);
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes, icon.src);
  }
});
