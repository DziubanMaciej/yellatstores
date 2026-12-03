// Creates the notification (VAPID) key pair for an environment: node scripts/vapid-keys.js dev|prod
// The private key goes straight into the Worker's secrets (never printed or saved); the public key
// is printed, to put into wrangler.jsonc (vars.VAPID_PUBLIC_KEY). One-time setup: new keys make
// every phone's subscription invalid, so each phone has to tap "Włącz powiadomienia" again.

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WRANGLER } from './deploy.js';
import { loadSecrets, wranglerEnv } from './lib/secrets.js';

const target = process.argv[2];
if (target !== 'dev' && target !== 'prod') {
  console.error('Usage: node scripts/vapid-keys.js dev|prod');
  process.exit(1);
}
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');
const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
execFileSync('npx', ['--yes', WRANGLER, 'secret', 'put', 'VAPID_PRIVATE_KEY', '--env', target === 'dev' ? 'dev' : ''], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  env: wranglerEnv(loadSecrets()),
  input: d,
  stdio: ['pipe', 'inherit', 'inherit'],
});
console.log(`\nPublic key for ${target} (wrangler.jsonc, VAPID_PUBLIC_KEY):\n${publicKey}`);
