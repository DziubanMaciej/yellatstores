// Deploys the Worker and the site to Cloudflare: node scripts/deploy.js dev|prod
// prod is normally deployed only by CI. Assembles _site/ (site/ at the root, data/ at /data/),
// then runs wrangler with the credentials from .secrets.json or the environment.

import { execFileSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadSecrets, wranglerEnv } from './lib/secrets.js';

export const WRANGLER = 'wrangler@4.165.0';
const ROOT = fileURLToPath(new URL('..', import.meta.url));

export function assembleSite(root = ROOT) {
  rmSync(`${root}/_site`, { recursive: true, force: true });
  cpSync(`${root}/site`, `${root}/_site`, { recursive: true });
  cpSync(`${root}/data`, `${root}/_site/data`, { recursive: true });
}

export function deploy(target) {
  if (target !== 'dev' && target !== 'prod') {
    throw new Error('Usage: node scripts/deploy.js dev|prod');
  }
  const env = wranglerEnv(loadSecrets());
  const envArgs = ['--env', target === 'dev' ? 'dev' : '']; // '' = the top level (prod), explicitly
  assembleSite();
  execFileSync('npx', ['--yes', WRANGLER, 'deploy', ...envArgs], { cwd: ROOT, env, stdio: 'inherit' });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    deploy(process.argv[2]);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
