// Cloudflare Worker entry: the site's static files (site/ at /, data/ at /data/) are served by
// Cloudflare before this code runs; only /api/* reaches it (see run_worker_first in wrangler.jsonc).

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      return Response.json({ error: 'not found' }, { status: 404 });
    }
    return env.ASSETS.fetch(request);
  },
};
