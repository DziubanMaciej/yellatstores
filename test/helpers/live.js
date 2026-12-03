// Live tests against the dev Worker on Cloudflare (docs/requirements.md §5).
// devUrl() deploys the current code to dev first (once per process) and returns its address.

import { deploy } from '../../scripts/deploy.js';
import { loadSecrets } from '../../scripts/lib/secrets.js';

let ready = null;

export function devUrl() {
  ready ??= (async () => {
    const secrets = loadSecrets();
    deploy('dev');
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${secrets.cloudflareAccountId}/workers/subdomain`, {
      headers: { authorization: `Bearer ${secrets.cloudflareApiToken}` },
    });
    const body = await response.json();
    if (!body.success) {
      throw new Error(`Cloudflare API: ${JSON.stringify(body.errors)}`);
    }
    return `https://yellatstores-dev.${body.result.subdomain}.workers.dev`;
  })();
  return ready;
}
