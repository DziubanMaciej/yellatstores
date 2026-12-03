# YellAtStores

A shared grocery list for two people. You add groceries (Polish text) to a list stored in a
database, the other person gets a phone notification, and in the shop you pick a store and get
the list grouped by store section plus a store map. One Cloudflare Worker (per environment: prod,
dev) serves the static site from `site/` + `data/` and an API backed by D1, and sends Web Push
notifications. A local Node editor (`scripts/`) edits the catalogue in `data/`.

The shared-list redesign is being implemented: see the phases in docs/plan.md (9–15). Until it's
done, parts of the code still follow the old stateless, GitHub-Pages design.

## Guidelines

- **Simplest thing that works.** This is a tiny private app for one user. Prefer the
  simplest, hassle-free, easy-to-set-up technology. No frameworks, no build step.
- **Keep dependencies to the absolute minimum. Never add a dependency on your own; always ask the
  user first.** Use Node built-ins and the browser platform. `package.json` exists only for
  `"type": "module"` and the test script. The one approved tool is wrangler, run only as
  `npx wrangler@<pinned version>`.
- **The repo is public.** Secrets live in `.secrets.json` (gitignored), GitHub secrets and
  Cloudflare. Never commit or print them.
- **English** for code, identifiers, comments, docs, commits and the editor UI. **Polish** for
  the site UI, notification texts and the data content.
- The site is plain HTML + vanilla JS ES modules + CSS. Logic lives in pure modules in
  `site/lib/` (no DOM), which are shared with the editor and the Worker and tested in Node.
- Worker code (`worker/`) is tested in Node against `node:sqlite` behind a D1 stand-in
  (`test/helpers/d1.js`); live tests in `test/live/` run against the dev Worker.
- Section ids are editor-only. The site must never show them (no `showIds` in `renderLayoutSvg`).
- The editor must be testable: commands talk to the user only through `ctx.io` / `ctx.browser`,
  and change data only through `ctx.change()` (apply to a copy → validate → save). Tests drive
  commands with `test/helpers/editor.js`. New data rules belong in `scripts/lib/validate.js`,
  not in individual commands.
- `data/` is the single source of truth. Always write it through the editor's save (validate
  first, canonical formatting) so git diffs stay clean.
- Don't add features, options or abstractions that weren't asked for. See the non-goals in
  docs/requirements.md.
- **Don't make design decisions alone.** If something isn't covered by the docs, ask the
  user, with context and trade-offs. Record answers in the docs and in `docs/decisions.md`.

## Commands

| Command | What it does |
|---------|--------------|
| `npm test` | Run all tests: `node --test` on `test/**/*.test.js`. Live tests upload the current code to dev first and need `.secrets.json` |
| `node scripts/edit.js` | Interactive data editor (terminal menu; drawing/viewing opens the browser) |
| `node scripts/serve.js [--lan] [port]` | Serve the site locally at http://localhost:8000/, mirroring the deployed layout (`/api/` goes to the dev Worker). `--lan` also allows other devices on the network |
| `node scripts/deploy.js dev\|prod` | Deploy the Worker + site (prod normally only from CI) |

Run `npm test` after every change. Only files named `*.test.js` under `test/` are run as tests;
helpers and fixtures in `test/` use other names. No git hooks: the user runs tests by hand, and
CI runs them and only deploys if they pass.

## Layout

| Path | Contents |
|------|----------|
| `data/` | `products.json`, `recipes.json`, `stores.json` |
| `site/` | The site, served by the Worker. `site/lib/` holds pure shared logic |
| `worker/` | Cloudflare Worker: API, D1 queries + migrations, Web Push |
| `scripts/` | Local editor (`edit.js`, `lib/`, browser pages in `web/`), never deployed |
| `test/` | All tests |
| `docs/` | Documentation |
| `.claude/skills/` | Project Claude skills (`fill-aliases`) |

## Docs

| Doc | What's in it |
|-----|--------------|
| [docs/requirements.md](docs/requirements.md) | What the site and editor do, the input syntax, non-goals |
| [docs/data_layout.md](docs/data_layout.md) | JSON schemas, name normalisation, integrity rules, database schema, API |
| [docs/plan.md](docs/plan.md) | File layout, testability design, phased implementation plan |
| [docs/hosting.md](docs/hosting.md) | Tutorial: Cloudflare setup, secrets, deploys |
| [docs/skills.md](docs/skills.md) | Project Claude skills |
| [docs/decisions.md](docs/decisions.md) | Log of decisions made with the user |
