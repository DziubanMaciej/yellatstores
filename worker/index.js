// Cloudflare Worker entry: the site's static files (site/ at /, data/ at /data/) are served by
// Cloudflare before this code runs; only /api/* reaches it (see run_worker_first in wrangler.jsonc).

import { handleApi } from './api.js';

export default {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname.startsWith('/api/')) {
      return handleApi(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },
};
