// Serves the site locally, as deployed: node scripts/serve.js [--lan] [port]
// --lan also accepts connections from other devices on the local network (e.g. a phone).
// /api/ goes to the dev Worker on Cloudflare (needs .secrets.json to find its address).
import { networkInterfaces } from 'node:os';
import { workerUrl } from './lib/cloudflare.js';
import { loadSecrets } from './lib/secrets.js';
import { createSiteServer } from './lib/site-server.js';

const args = process.argv.slice(2);
const lan = args.includes('--lan');
const port = Number(args.find((a) => a !== '--lan') ?? 8000);

let apiTarget = null;
try {
  apiTarget = await workerUrl(loadSecrets(), 'yellatstores-dev');
} catch (error) {
  console.log(`No API (${error.message}). Serving the files only.`);
}

createSiteServer({ apiTarget }).listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Site at http://localhost:${port}/ (Ctrl+C to stop)${apiTarget ? `, API: ${apiTarget}` : ''}`);
  if (!lan) return;
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs) {
      if (a.family === 'IPv4' && !a.internal) console.log(`      and http://${a.address}:${port}/`);
    }
  }
});
