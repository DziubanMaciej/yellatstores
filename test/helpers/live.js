// Live tests against the dev Worker on Cloudflare (docs/requirements.md §5).
// devUrl() deploys the current code to dev first (once per process) and returns its address.

import { deploy } from '../../scripts/deploy.js';
import { workerUrl } from '../../scripts/lib/cloudflare.js';
import { loadSecrets } from '../../scripts/lib/secrets.js';

let ready = null;

export function devUrl() {
  ready ??= (async () => {
    const secrets = loadSecrets();
    deploy('dev');
    return workerUrl(secrets, 'yellatstores-dev');
  })();
  return ready;
}
