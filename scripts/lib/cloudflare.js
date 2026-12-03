// Cloudflare API helpers for local scripts and live tests.

// https://<worker>.<account's workers.dev subdomain>.workers.dev
export async function workerUrl(secrets, worker) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${secrets.cloudflareAccountId}/workers/subdomain`, {
    headers: { authorization: `Bearer ${secrets.cloudflareApiToken}` },
  });
  const body = await response.json();
  if (!body.success) {
    throw new Error(`Cloudflare API: ${JSON.stringify(body.errors)}`);
  }
  return `https://${worker}.${body.result.subdomain}.workers.dev`;
}
