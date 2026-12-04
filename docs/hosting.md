# Hosting tutorial: Cloudflare

## How it works

- One **Cloudflare Worker** per environment serves everything: the site's files (`site/` at `/`,
  `data/` at `/data/`) and the API (`/api/…`). It runs on Cloudflare's servers.
- Each Worker has its own **D1 database** (SQLite) for accounts, lists and notification
  subscriptions.
- Two environments:

  | Env | Worker | Database | Address |
  |-----|--------|----------|---------|
  | prod | `yellatstores` | `yellatstores` | `https://yellatstores.<subdomain>.workers.dev` |
  | dev | `yellatstores-dev` | `yellatstores-dev` | `https://yellatstores-dev.<subdomain>.workers.dev` |

- **wrangler** (Cloudflare's tool, run with `npx`, never installed into the project) deploys the
  code, applies database migrations and sets secrets. Its config is `wrangler.jsonc`.
- **GitHub Actions** (`.github/workflows/deploy.yml`) on every push to `master`: `npm test` (which
  also uploads the code to dev and runs the live tests there), then deploys prod. If anything
  fails, prod isn't touched.
- Free plan. Static files are free and unlimited, plus 100,000 API requests a day and a 5 GB
  database. Going over a limit makes requests fail until midnight UTC; nothing is ever charged.

```
phone ── https://yellatstores.<subdomain>.workers.dev ──► Worker "yellatstores"
                                                           ├─ /, /data/…  → static files
                                                           └─ /api/…      → D1 "yellatstores"
                                                                            + Web Push → phones
```

## Secrets: what lives where

| Secret | What it is | Where it's kept |
|--------|------------|-----------------|
| Cloudflare API token + account id | Lets wrangler deploy | `.secrets.json` (gitignored), GitHub secrets |
| **dev secret** | The app password for dev | Worker secret `SECRET` (dev), `.secrets.json`, GitHub secret |
| **prod secret** | The app password you type on your phones | Worker secret `SECRET` (prod) only, plus your password manager |
| Notification keys (VAPID) | Sign the pushes; one pair per env, made by `node scripts/vapid-keys.js dev\|prod` | Private key: Worker secret `VAPID_PRIVATE_KEY` (never printed). Public key: `wrangler.jsonc` (it's public). The "subject" (who sends) is the app's address, not an email, so no address ends up in the public repo |

**The repo is public.** `.secrets.json` must never be committed; it's in `.gitignore`. Check with
`git status` that it never shows up.

`.secrets.json` (in the repo folder):

```json
{
  "cloudflareApiToken": "…",
  "cloudflareAccountId": "…",
  "devSecret": "…"
}
```

## One-time setup

Cloudflare's dashboard changes its layout now and then. If a label below doesn't match exactly,
look for the closest one, or tell Claude what you see.

### 1. Cloudflare account
1. Open https://dash.cloudflare.com/sign-up.
2. Enter your email and a password → **Sign up**.
3. Open the verification email from Cloudflare and click the link.
4. If the dashboard asks what you want to do first (e.g. "add a domain"), skip it. You don't need
   a domain. The plan is **Free**; no card is needed.

### 2. workers.dev subdomain
Every Cloudflare account gets one subdomain on workers.dev, e.g. `maciej` →
`yellatstores.maciej.workers.dev`. **It's part of the app's public address**, so pick something you
don't mind others seeing in the link.

1. In the dashboard's left menu: **Compute (Workers)** → **Workers & Pages** (older layouts: just
   **Workers & Pages**).
2. On the first visit, Cloudflare may ask you to **choose your subdomain**: type it → **Set up**
   (or **Continue**). It must be unique across Cloudflare; if it's taken, try another.
3. Check what you have: on the Workers & Pages overview, the right-hand side shows
   **Subdomain** (`<something>.workers.dev`) with a **Change** link. Cloudflare may have already
   assigned one based on your email; use **Change** if you want a different one.
4. Ours was assigned automatically: **`dziuban-maciej`** (the dashboard didn't show it; the API did).
   If you can't find yours anywhere, skip this step: Claude can read or register it through the API with your
   token (step 6), you just say which name you want.

### 3. Account ID
The Account ID is a 32-character hex string. It isn't a secret, but it's needed with the token.
Any of these shows it:
- The dashboard URL: `https://dash.cloudflare.com/<account id>/…`.
- Workers & Pages overview → right-hand side → **Account ID** → copy icon.
- Account home → the **⋯** menu next to the account name → **Copy account ID**.

### 4. API token
The token lets wrangler (on your computer and in GitHub Actions) deploy for you. Treat it like a
password: never paste it into chat, an issue or a commit.

1. Top-right **person icon** → **My Profile** → left menu **API Tokens**.
   (Not "Global API Key": that one can do everything and must not be used.)
2. **Create Token**.
3. Find the template **Edit Cloudflare Workers** → **Use template**.
4. **Token name** (top, pencil icon): e.g. `yellatstores deploy`.
5. **Permissions**: the template already lists several rows (Workers Scripts, Workers KV,
   Workers Routes, Account Settings, …). Leave them. Add one row:
   **+ Add more** → **Account** | **D1** | **Edit**.
6. **Account Resources**: **Include** | your account (e.g. *…'s Account*).
7. **Zone Resources**: **Include** | **All zones** (you have no zones, so this grants nothing).
8. **Client IP Address Filtering**: leave empty (GitHub's servers use changing addresses).
9. **TTL** (expiry): leave empty for a token that doesn't expire, or set an end date and make a
   new token then.
10. **Continue to summary** → check the list shows D1 Edit and Workers Scripts Edit →
    **Create Token**.
11. **Copy the token now.** It's shown only once. If you lose it, delete it on the API Tokens
    page and create a new one.
12. Optional check: the page shows a `curl …/user/tokens/verify` command. Running it should
    print `"status": "active"`.

### 5. `.secrets.json`
1. In the repo folder (`~/work/yellatstores`), create `.secrets.json`:

   ```json
   {
     "cloudflareApiToken": "<the token from step 4>",
     "cloudflareAccountId": "<the account id from step 3>",
     "devSecret": "<a password for the dev app>"
   }
   ```

   For the dev password, anything works; to generate one:
   `node -e "console.log(crypto.randomUUID())"`.
2. Check git ignores it: `git status` must **not** list `.secrets.json`.
   `git check-ignore -v .secrets.json` should print the `.gitignore` line.
3. Check it's complete without printing the values:

   ```sh
   node -e 'import("./scripts/lib/secrets.js").then(m => { m.loadSecrets(); console.log("OK") })'
   ```

   It prints `OK`, or says exactly what's missing.

### 6. Databases, keys and Worker secrets (with Claude)
Claude does this part with you (Phase 9/13), using the token from `.secrets.json`:
- `npx wrangler d1 create yellatstores` and `… yellatstores-dev`; their ids go into
  `wrangler.jsonc`.
- ✅ `node scripts/vapid-keys.js dev` and `… prod`: the private keys go straight into the Worker
  secrets, the public keys into `wrangler.jsonc`. Running it again makes new keys, and every phone
  then has to turn notifications on again (settings → Powiadomienia → Włącz).
- For each env: `npx wrangler secret put SECRET` and `… VAPID_PRIVATE_KEY` (`--env=""` for prod, `--env dev`
  for dev). You type the prod secret yourself; it isn't stored anywhere in the repo folder.

### 7. GitHub secrets
Repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**, three times:

| Name | Value |
|------|-------|
| `CLOUDFLARE_API_TOKEN` | the token |
| `CLOUDFLARE_ACCOUNT_ID` | the account id |
| `DEV_SECRET` | the dev secret |

### 8. First deploy
Push to `master`. Actions tab → *Deploy*: it goes green, and the app is at
`https://yellatstores.<subdomain>.workers.dev`. Open it on each phone, type the prod secret,
bookmark your account link, and turn notifications on (cog → Powiadomienia → Włącz).

### 9. Retire stores.yellatcomputers.com
Once the new address works:
1. Hostinger hPanel → **Domains** → *yellatcomputers.com* → **DNS / Nameservers** → **Manage DNS
   records** → delete the `CNAME stores` record. Don't touch `@`, `www` or anything else.
2. GitHub repo → **Settings** → **Pages** → remove the custom domain, then **Unpublish site**
   (or set Source to none).
3. **Keep** the `_github-pages-challenge-DziubanMaciej` TXT record: it still protects
   yellatcomputers.com's other subdomains on GitHub Pages.

## Running the site locally
`node scripts/serve.js` serves `site/` + `data/` from disk at http://localhost:8000/ and passes
`/api/` on to the **dev** Worker, so you work against dev data. Notifications work too: Chrome
allows them on `localhost`.

`--lan` (to open it from a phone on the same network) works for everything except
notifications: a phone reaches it over plain `http://`, where Chrome doesn't allow service
workers. To test notifications on a phone, use the dev address on workers.dev.

## Day-to-day
- Change code/data → `npm test` (uploads to dev and tests there; needs network) → commit →
  `git push`. CI deploys prod in a few minutes.
- To try Worker changes on a phone before pushing: `node scripts/deploy.js dev`, then open the dev
  address.

## Troubleshooting
| Symptom | Likely cause |
|---------|--------------|
| `npm test` fails at once saying a secret is missing | `.secrets.json` is missing or incomplete (see above). In CI: a GitHub secret is missing. |
| wrangler says "Authentication error" | The token expired, or lacks the D1 permission. Create a new one (step 4). |
| The site keeps asking for the password | Wrong secret for this environment (prod and dev differ). |
| No notifications | Permission denied in Android's settings for Chrome/the site, or battery saver. Then cog → Powiadomienia → Włącz again. |
| A request fails with a Cloudflare error page (1027) | A free-plan daily limit was hit. It resets at midnight UTC. |

## Sources
- https://developers.cloudflare.com/workers/static-assets/
- https://developers.cloudflare.com/d1/
- https://developers.cloudflare.com/workers/wrangler/configuration/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/fundamentals/api/get-started/create-token/
