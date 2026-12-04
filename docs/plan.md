# Implementation plan

The order follows your answer: **editor scripts + tests first, then the site.** Every phase
ends in a working, tested state. All design questions are answered (see [decisions.md](decisions.md)).
New questions that come up go to the user, and the answers are logged in decisions.md.

Editor UI: a terminal menu, plus a local browser page for drawing and viewing.

## File layout

✅ = exists. 🆕 = planned for the shared list (Phases 9–15). ❌ = to be removed.

```
yellatstores/
├── CLAUDE.md ✅
├── package.json ✅           {"type":"module", "scripts":{"test":…}}, no dependencies
├── wrangler.jsonc 🆕         Worker config: prod (top level) + env.dev, D1 bindings, static assets dir
├── .secrets.json 🆕          gitignored: Cloudflare API token + account id, dev secret
├── .github/workflows/
│   ├── pages.yml ✅ ❌       replaced by deploy.yml
│   └── deploy.yml 🆕         npm test (incl. dev upload + live tests) → deploy prod
├── .claude/skills/fill-aliases/SKILL.md ✅
├── data/ ✅                  products.json, recipes.json, stores.json
├── docs/ ✅
├── site/ ✅                  served by the Worker as static files (site/ at /, data/ at /data/)
│   ├── index.html, style.css ✅
│   ├── app.js ✅             DOM wiring only, no logic (rewritten: routing, tabs, dialogs)
│   ├── api.js ✅             fetch wrapper for /api/: secret header, errors → Polish messages
│   ├── sw.js ✅              service worker: shows push notifications, opens the account on tap
│   ├── manifest.json, icon-*.png ✅
│   └── lib/                  pure ES modules, no DOM; shared with the editor and the Worker
│       ├── normalize.js ✅   normalize(), compareNames() (Polish alphabetical order)
│       ├── geometry.js ✅    rect gap/overlap, drag → rect, bounding boxes
│       ├── map.js ✅         store layout → SVG markup string
│       ├── parse.js ✅       split input (newlines), extract quantity (now a number) + notes
│       ├── expand.js ✅      recipe expansion
│       ├── resolve.js ✅     name → product, product → section / unknown reason
│       ├── items.js ✅       text → list items to send (merge, sum, dedupe notes), item display
│       ├── group.js ✅       group + order sections, Unknown last
│       ├── shopping.js ✅    bought items from strikes, confirm counts, current group from scroll positions
│       ├── route.js ✅       URL fragment ⇄ page (start / account list / add / stores / shop), opened-accounts list rules
│       ├── suggest.js ✅     suggestions for unknown products, text with a suggestion applied
├── worker/ 🆕                never served as files
│   ├── index.js              entry: /api/* → api.js, everything else → static assets
│   ├── api.js                routes, secret check, request validation
│   ├── db.js                 SQL: accounts, merge items, delete, confirm (subtract), subscriptions
│   ├── push.js               Web Push: VAPID JWT (RFC 8292) + payload encryption (RFC 8291), WebCrypto only
│   ├── notify.js             notification texts (Polish), sending to an account's subscriptions
│   └── migrations/0001_init.sql
├── scripts/                  local only, never deployed
│   ├── edit.js ✅            editor entry point: `node scripts/edit.js`
│   ├── serve.js ✅           local site server; 🆕 proxies /api/ to the dev Worker
│   ├── deploy.js 🆕          `node scripts/deploy.js dev|prod`: assemble _site/, apply D1 migrations, wrangler deploy
│   ├── vapid-keys.js 🆕      prints a new notification key pair (one-time setup)
│   ├── lib/ ✅
│   │   ├── data.js           load / save (validate → canonical formatting → write)
│   │   ├── format.js         canonical JSON formatting
│   │   ├── validate.js       validateData(data), validateDir(dir) → list of errors
│   │   ├── io.js             ask / choose / confirm / print; terminal and scripted versions
│   │   ├── context.js        loaded data + ctx.change(): apply → validate → save
│   │   ├── input.js          name cleanup, lookup by name/alias, store picker
│   │   ├── browser.js        short-lived local server for the browser pages
│   │   ├── site-server.js    static server behind serve.js
│   │   ├── secrets.js 🆕     reads .secrets.json, or the same values from env vars in CI
│   │   ├── store-view.js     data for the "View store" page
│   │   ├── menu.js           main menu loop
│   │   └── commands/         one file per menu command
│   └── web/ ✅               editor browser pages: draw, view, assign (+ draw-model.js, tested in Node)
└── test/ ✅
    ├── helpers/              sample data, scripted editor session; 🆕 d1.js (D1 stand-in over node:sqlite), fake push
    ├── site/*.test.js
    ├── worker/*.test.js 🆕   API against SQLite, merge/confirm rules, push test vectors, notification texts
    ├── live/*.test.js 🆕     uploads to dev first, then API + static files against dev
    ├── scripts/**/*.test.js
    └── data.test.js          validateDir('data/') on the real data
```

Why `site/lib` is shared: the editor imports `normalize.js`, `geometry.js` and `map.js` from
there, and the Worker imports `normalize.js` (wrangler bundles it), so matching, overlap rules
and map drawing exist only once. The editor's local server
serves `site/lib` at `/site/lib/`, so the same relative imports work in the browser and in Node.

## Testability design (editor)

- Every command is `async command(ctx)`. `ctx` holds:
  - the loaded `data`
  - `io` with `ask`, `choose`, `confirm` and `print`, the only way to talk to the user
  - `browser` with `drawLayout(params)` and `showStore(view)`
  - `change(mutate)`, which applies a change to a copy, runs `validateData()`, then saves and
    adopts it, or prints the errors and changes nothing
- All rules therefore live in the validator, not in the commands.
- Tests (`test/helpers/editor.js`) build `ctx` with a scripted io (a list of typed answers), a
  fake browser (a list of page results) and a temp data dir. At the end, they run
  **`validateDir()`** on the written files.
- The browser pages:
  - The local server is tested by playing the page's part over HTTP.
  - The pure drawing rules (`draw-model.js`) are unit-tested.
  - The DOM/mouse code was checked by hand in headless Firefox. It has no automated test, because
    that would need a browser-automation dependency.

## Testability design (Worker and the new site)

- **Worker**: `api.js` exports `handleApi(request, env, ctx)`. `env` holds the D1 binding, the
  secret and the push keys; `ctx.waitUntil` collects the notification sends. Unit tests call it
  directly with:
  - `test/helpers/d1.js`: a D1-shaped wrapper (`prepare().bind().all()/run()/first()`, `batch()`)
    over Node's built-in `node:sqlite`, with the real migrations applied, so the real SQL runs;
  - a fake push sender that records what would be sent.
- **Push crypto** (`push.js`) is pure WebCrypto, which Node has too. Tested against the RFC 8291
  example (fixed keys and salt → the exact encrypted body) and by verifying our VAPID JWT
  signature with the public key.
- **Site**: all rules live in `site/lib/` (items, merging, display, routing, shopping confirm,
  current group), unit-tested. `app.js` and `sw.js` stay thin. `api.js` takes `fetch` as a
  parameter so it can be tested with a fake.
- **Live tests** (`test/live/`): a `before` hook runs `node scripts/deploy.js dev`, then the tests
  create a fresh account on dev and exercise every API request, the secret check and a static file.
  Without `.secrets.json` (or the CI env vars) they fail with a message saying what's missing.

## Phase 0: Scaffolding ✅
`.gitignore`, `package.json` (no dependencies), `test/setup.test.js` (ES modules, no dependencies),
and the CLAUDE.md commands.

## Phase 1: Data core ✅
- `normalize.js`
- `geometry.js`
- `format.js` (canonical formatting)
- `data.js` (load/save; saving refuses invalid data)
- `validate.js` (every rule in [data_layout.md](data_layout.md#integrity-rules), with one or
  more tests per rule)
- `data/` starts as empty files (`{}`), and `test/data.test.js` validates it.

## Phase 2: Editor, text commands ✅
- `io.js` and the menu loop
- E3 add products, E4 add aliases (products and recipes), E5 add recipes, E6 assign products,
  E8 validate (offers to reformat when formatting is the only problem)
- Each has a test file.

## Phase 3: Map rendering + view store ✅
- `site/lib/map.js`
- `browser.js` (local server, opens pages with `xdg-open`)
- E7 view store: map + alphabetical products per section, not carried, unassigned

## Phase 4: Drawing ✅
- `scripts/web/draw.*`, one layout page:
  - Drag on empty space to draw, then a popup asks for the kind (section/decoration) and the name.
  - Drag a rect to move it. Select it and drag a corner handle to resize.
  - Click a rect to rename it (decorations: label and box/text-only too).
  - Rects closer than 1 unit turn red, and Done refuses to save while any are red.
  - Mouse wheel zooms around the pointer, middle- or right-button drag pans.
  - Also: Undo (covers every change), Cancel, Done. Returns the whole layout.
    Products point to section ids, so renames need no extra handling.
- E1 create store and E2 edit store layout both open this page directly.

## Phase 5: Real data + fill-aliases skill
1. Polish `.claude/skills/fill-aliases/SKILL.md` (draft exists, see [skills.md](skills.md)).
2. You enter the real stores/products/recipes with the editor. The skill fills in aliases.

## Phase 6: Site ✅
1. `scripts/serve.js` for local dev at `http://localhost:8000`.
2. Pure modules + tests, following the pipeline in [requirements.md §2.2](requirements.md#22-processing-pipeline):
   - `parse.js`: split, the quantity table, Polish number words, notes
   - `expand.js`: recipes. An entry with a quantity or notes never expands.
   - `resolve.js`: resolve, merge duplicates (notes concatenated, not summed), locate with an unknown reason
   - `group.js`: JSON section order, Nieznane last
3. `index.html` / `app.js` / `style.css`, with two views switched on `hashchange`:
   - **Input view:** store select (no default), textarea, Dalej → sets the hash.
   - **Result view:** grouped list, SVG map, Kopiuj link.
   - Map: highlighted sections with a count badge, the rest dimmed.
   - **No section ids on the site**: they are editor-only (don't pass `showIds` to `renderLayoutSvg`).
   - Click/tap toggles the linked highlight between map and list; hover outline on PC.
   - Mobile-first: list on top, map below. Polish UI strings.
4. Fetch data with `{cache: 'no-cache'}`.

*Done when:* a real list gives the right grouped list and map locally, on desktop and in
Firefox's mobile view.

## Phase 7: Share link ✅ (removed in Phase 15)
`share.js`: encode/decode `#sklep=…&lista=…` with `encodeURIComponent`. Tests: round-trip,
Polish characters, newlines, `&`/`=`/`#` inside the list, a store missing from the data.
(Phase 6 already uses it for Dalej. This phase is the hardening and edge cases.)

## Phase 8: Deploy to GitHub Pages ✅ (replaced by Cloudflare in Phase 9)
1. `.github/workflows/pages.yml` with two jobs. On push to `master`:
   - **test**: `npm test`.
   - Triggered by pushes to `master` (the repo's default branch), or by hand from the Actions tab.
   - **deploy** (`needs: test`): copy `site/*` and `data/` into `_site/`, run `upload-pages-artifact`, then `deploy-pages`.
   - If the tests fail, deploy never runs and the **previous version stays live**. The site is never taken down.
2. Follow [hosting.md](hosting.md).

*Done when:* https://stores.yellatcomputers.com works on your phone.

---

# Shared list (Phases 9–15)

Requirements: [requirements.md](requirements.md). Decisions: [decisions.md](decisions.md)
Rounds 10–15. Each phase ends with `npm test` green.

**👤 marks steps you do yourself** (accounts, passwords, phones). Everything else is Claude's.

## Phase 9: Cloudflare skeleton ✅
1. ✅ 👤 [hosting.md](hosting.md) steps 1–5: Cloudflare account, workers.dev subdomain, account id, API token,
   `.secrets.json` (token, account id, a dev secret you make up). About 15 minutes.
2. ✅ `.gitignore` has `.secrets.json`.
3. ✅ `wrangler.jsonc` with prod + dev; both D1 databases created with `npx wrangler d1 create`
   (using your token), static assets from `_site/`.
4. ✅ Set the app secrets in Cloudflare: dev (Claude, from `.secrets.json`); 👤 prod (you type it,
   it goes only into Cloudflare and your password manager).
5. ✅ `scripts/deploy.js dev|prod`: copy `site/` + `data/` into `_site/`, apply migrations
   (`wrangler d1 migrations apply --remote`, from Phase 10), `wrangler deploy`. `scripts/lib/secrets.js`.
6. ✅ `worker/index.js` serving only the static files, plus `/api/` answering `404`.
7. ✅ Live test scaffold: deploy to dev, fetch `/` and `/data/stores.json`.
8. ✅ `deploy.yml`: `npm test` with the secrets as env vars, then `node scripts/deploy.js prod`.
   `pages.yml` is deleted.
9. ✅ 👤 [hosting.md](hosting.md) step 7: add the three GitHub secrets. Then push.

*Done when:* the current (stateless) site works at the prod workers.dev address, deployed by CI.
👤 Open it on your phone to check.

## Phase 10: Worker API + database ✅
1. `migrations/0001_init.sql` (schema in [data_layout.md](data_layout.md#database), without
   subscriptions, which come with Phase 13).
2. `test/helpers/d1.js`.
3. `api.js` + `db.js`: secret check, accounts, items (get, merge, delete), shopping confirm.
   Bad bodies → 400. (Subscriptions and the push key moved to Phase 13.)
4. Unit tests for every request and the merge/confirm rules (the requirements §2.4 table,
   concurrent-add example, missing keys on confirm, unknown account, wrong secret).
5. Live tests for the same requests on dev.

## Phase 11: Site logic ✅
1. `parse.js`: quantity becomes a number (default 1), no longer a note.
2. `items.js`: text + data → items to send (expand, resolve, merge within the batch, sum, dedupe
   notes), plus unknown names with suggestions for the dialog; `formatItem` (quantity only when > 1).
3. `group.js` works on stored items; `shopping.js`: bought list with quantities, the confirm
   counts, the current group from list scroll positions.
4. `route.js`: fragment ⇄ page, opened-accounts rules.
5. Tests for each; old `list.js` tests move to the new modules (`list.js` is deleted).

## Phase 12: Site UI ✅
1. `api.js` (secret header, 401 → ask for the secret, network errors → *Brak połączenia…*).
2. `index.html` / `app.js` / `style.css`:
   - secret prompt, start page (jump to the only opened account), account list (*Załóż listę*), tabs;
   - Dodaj: textarea, list with × and the delete dialog, suggestions dialog chain, refresh rules;
   - Zrób zakupy: store buttons, ← Sklepy, the pinned map (phone: top ≤ 40%; PC: right),
     current-group highlight following scroll, tap map → smooth scroll, strikes, Zakończ zakupy
     dialog, empty list state.
3. `serve.js` proxies `/api/` to the dev Worker, so the local site uses dev data.
4. Claude checks the pages in a desktop browser on dev (headless Firefox driven over WebDriver BiDi
   from a throwaway script: add with suggestions, merge, delete, store choice, shopping with
   strikes, scroll-follow, map tap, Back with strikes, finish, empty list, phone and PC sizes).

*Done when:* 👤 the whole flow works on dev from your phone (add, see, delete, shop, confirm). You
report anything that looks or feels wrong.

## Phase 13: Notifications (code ✅, waiting for the phone test)
1. ✅ `migrations/0002_subscriptions.sql`; API: `GET /api/push-key`, `POST …/subscriptions`.
2. ✅ `scripts/vapid-keys.js`. Claude generates a key pair per env and stores the private keys with
   `wrangler secret put VAPID_PRIVATE_KEY` (no typing needed from you), public keys in `wrangler.jsonc`.
3. ✅ `push.js` (VAPID + RFC 8291 encryption) with test vectors; `notify.js` texts with tests.
4. ✅ Notifications on add and on shopping done, to every subscription of the account (sender
   included, for now); gone subscriptions deleted.
5. ✅ `sw.js` (show the notification, open `#<id>` on tap) and *Włącz powiadomienia*.

*Done when:* 👤 on dev, both phones tap *Włącz powiadomienia*, and adding on one phone notifies both.
(The encryption matches the RFC 8291 example exactly; a full round trip couldn't be automated,
because headless Firefox can't reach Mozilla's push service from the dev machine.)

## Phase 14: Install as an app (code ✅, waiting for the phone test)
1. ✅ `manifest.json` (name *YellAtStores*, home-screen label *Zakupy*) + the user's icon (a basket
   and a calendar on light green), downscaled to 192 and 512 px, plus a padded 512 px "maskable"
   version so Android's round home-screen shapes don't clip it.
2. 👤 Add the site to the home screen (Chrome menu → *Dodaj do ekranu głównego*) and check it opens
   your list.

## Phase 15: Go live and clean up
1. Remove the GitHub Pages leftovers (`share.js` and `list.js` are already gone). Update CLAUDE.md
   and the docs.
2. 👤 Push to master (CI deploys prod).
3. 👤 On both phones: open the prod address, type the prod secret, create the list (one of you)
   and send the link to the other, turn notifications on (cog → Powiadomienia → Włącz), add to the
   home screen.
4. 👤 Retire stores.yellatcomputers.com ([hosting.md](hosting.md) step 9): delete the DNS record at
   Hostinger, unpublish the GitHub Pages site.
5. Later, once notifications are known to work: switch them to "everyone except the sender"
   (a small change; ask Claude).
