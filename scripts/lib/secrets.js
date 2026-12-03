// Deploy and live-test credentials: environment variables (CI) or .secrets.json (local, gitignored).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SECRETS_FILE = fileURLToPath(new URL('../../.secrets.json', import.meta.url));

// Field in .secrets.json → environment variable that overrides it.
const FIELDS = {
  cloudflareApiToken: 'CLOUDFLARE_API_TOKEN',
  cloudflareAccountId: 'CLOUDFLARE_ACCOUNT_ID',
  devSecret: 'DEV_SECRET',
};

// Throws an error naming everything that's missing (see docs/hosting.md).
export function loadSecrets({ env = process.env, file = SECRETS_FILE } = {}) {
  let stored = {};
  try {
    stored = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw new Error(`${file}: ${error.message}`);
    }
  }
  const secrets = {};
  const missing = [];
  for (const [field, variable] of Object.entries(FIELDS)) {
    secrets[field] = env[variable] || stored[field];
    if (!secrets[field]) {
      missing.push(`${field} (or ${variable})`);
    }
  }
  if (missing.length > 0) {
    throw new Error(`Missing secrets: ${missing.join(', ')}. Put them in .secrets.json, see docs/hosting.md.`);
  }
  return secrets;
}

// Environment for running wrangler with these credentials.
export function wranglerEnv(secrets, env = process.env) {
  return { ...env, CLOUDFLARE_API_TOKEN: secrets.cloudflareApiToken, CLOUDFLARE_ACCOUNT_ID: secrets.cloudflareAccountId };
}
