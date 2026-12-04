# Decisions log

Short record of what was decided and why. The details live in the other docs.

## Round 1 (2026-10-20)

| Topic | Decision |
|-------|----------|
| Language | JS everywhere: site and editor. Code, identifiers and docs in **English**. UI and data content in **Polish**. |
| Site | Plain HTML + vanilla JS modules + CSS. Zero build, no npm. Mobile-first, and it should look good on a PC too. |
| Editor | Node. Must be testable. |
| Path | **No walking path.** |
| Deploy | Run scripts locally, push by hand. GitHub Actions deploys `site/` + `data/`, so the repo stays tidy and `docs/` stays out of the site. |
| Privacy | Public repo and public data are OK. |
| Repo | The user creates it. No worktree setup. |
| Hosting | Existing site: `DziubanMaciej/yellatcomputers` at yellatcomputers.com (+www). Tutorial in hosting.md. |
| Input | Split on newline, `,` and `;`. Quantities `2 x` / `2x x` / `x 2x` + Polish words 2–10 → note `2x`. Parenthesised notes. All notes merged: `milk (2x, lactose free)`. |
| Matching | Exact match on name/alias, case- and diacritic-insensitive. No plurals, no fuzzy. Missing forms are added as aliases, with help from the `fill-aliases` Claude skill. |
| Recipes | Real requirement. Stored as data. Expansion adds a note `from: <recipe>`. No nesting, no removing ingredients. |
| Unknown | One group at the bottom. Each item gets a note saying why. |
| Site features | Share list via URL (encoding TBD). |
| In-section order | Keep the order typed. |
| Data shape | "Whatever is cleaner" → keyed objects (proposal, to confirm). Single `stores.json`. |
| Coordinates | Abstract units, bounding box defines the canvas. No snap. Rectangles only, no overlap. Extra rects + text on the map. No background image. |
| Product → section | One section per product per store. |
| Product fields | Name + aliases only. |
| Validate | Yes. Before every save, as a test on real data, and as a pre-commit hook. |
| Editor scope | Create store, redraw sections, add products, add aliases, add recipes, assign products, view store, validate. No deleting, no import. |
| Assign flow | Only unassigned products. Pick a section per product. Saves after each answer. |
| View store | Map + products sorted alphabetically, grouped by section. |
| Undo | Git is enough. |
| Tests | Tests for the editor and the site, all in `test/`, one command. `validate()` is reused on the real data and on the editor tests' output. |
| Order of work | Editor scripts + tests first, then the site. |
| Scale | About 5 stores × 15 sections, about 100 products, about 20 recipes. |

## Round 2 (2026-10-20)

| Topic | Decision |
|-------|----------|
| Section order | The order of the sections array in `stores.json`. |
| Editor UI | Hybrid: terminal menu, plus a browser page for drawing and viewing. |
| Share link | `#sklep=…&lista=…` with `encodeURIComponent`. No live URL update. A "Kopiuj link" button copies to the clipboard. Store + list included. |
| Quantities | ✓ `N name`, `Nx`/`xN` before or after the name, `N x name`, Polish words 2–10, and `1`/`1x`. ✗ `name N`. Units don't match unless in parentheses. Digits of any size work. |
| Recipe notes | Note is just the recipe name, e.g. `(spaghetti)`. A recipe with a quantity → no match. Notes on recipe entries aren't supported. |
| Duplicates | Merged into one line, notes combined. |
| Display name | Canonical product name. |
| Unknown wording | *nieznany produkt* / *nieprzypisany w tym sklepie* / *nie ma w tym sklepie*. Header *Nieznane*. |
| Map | Highlight sections with items (others dimmed like decorations), plus a badge. Linked hover between map and list in both directions. No tap-to-scroll. |
| Decorations | Rect + optional label + optional `visible` (false = free-standing text). Dimmer than sections. Can't overlap sections. |
| Edit sections | Redraw a chosen section from scratch (keeps products), add, rename. No remove. |
| Recipe aliases | Yes. |
| fill-aliases | Singular/plural, genitive plural without numbers, true synonyms. No "a bit of" forms, no English. Shows a table with reasons and asks before writing. |
| Git hook | None. Tests are run by hand. |
| CI | Tests gate the deploy. A failure keeps the previous version live. |
| Node | Modern Node (26), no backwards compatibility. |

## Round 3 (2026-10-20)

| Topic | Decision |
|-------|----------|
| Data shape | Objects keyed by name (variant B). |
| Tooling | Minimal `package.json` (`type: module`, `test` script). Keep dependencies to the minimum, and never add one without asking. |
| Site flow | Input view → **Dalej** navigates to the share URL → result view. Kopiuj link copies the current URL. Opening a link shows the result. Supersedes "URL not updated / button generates link". |
| Store default | None, you must pick. No stored state at all. |
| `1x` | Kept if written. `jeden`/`jedna`/`jedno` → `1x`. |
| Merge quantities | Concatenated (`2x, 3x`), not summed. |
| Recipe with notes | No match → Unknown. Suggestions maybe later. |
| Map badge | Count badge. Item names stay in the list, not on the map. |
| Linked highlight | Click/tap toggle on phone and PC. Hover outline hint on PC. |
| Decorations | Editable in E2 like sections. Nothing overlaps anything. |
| Aliases for recipes | E4 and fill-aliases both cover recipes. |
| Editor language | English. |

## Round 4 (2026-10-20)

| Topic | Decision |
|-------|----------|
| Back to editing | Browser Back + an **Edytuj** button (pre-fills from the link). |
| Dalej | Disabled until a store is picked and the list is non-empty. |
| Unknown store in link | Input view, list pre-filled, message *Nie znaleziono sklepu "X"*. |
| Highlight | One at a time. |
| Unrecognised duplicates | Not merged, listed twice. |
| Rect spacing | At least a 1-unit gap between any two rects. Units are abstract and scaled dynamically by every renderer, not tied to pixels. |

## Implementation choices (2026-10-20, Claude, please confirm)

Small choices made while building the editor. Each is easy to change.

| Topic | Choice |
|-------|--------|
| Coordinates | Dragging rounds to whole units. An empty store's drawing area starts at 100×60 units (zoom out for more room). |
| Name characters | Product/recipe names and aliases can't contain `, ; ( )`, because the site parser could never match them (data_layout rule 9). |
| Assign flow | Besides a section number or `0` (not in store), you can type `s` to skip (stays unassigned, asked again next time), `?` to reprint the sections, or `q` to quit. |
| Add commands | Add products/aliases/recipes repeat until you enter an empty name, which makes entering many items quick. Ingredients and aliases-to-extend are typed by name or alias, not picked from a long numbered list. |
| Drawing page | Undo removes rects drawn in the current session only (saved data still can't be deleted). Cancel discards the session. |
| Validate | When formatting is the only problem (after a hand edit), "Validate data" offers to rewrite the files. |
| Initial data | `data/` starts as empty `{}` files; no made-up sample store. |
| End of input | Ctrl+D in the editor exits cleanly (everything is saved after each change anyway). |

## Round 5 (2026-10-21)

| Topic | Decision |
|-------|----------|
| Layout editing | One browser page for create and edit. Drag to draw, then a popup asks for the kind and name (no typing beforehand). Drag to move; corner handles to resize. Replaces the separate "Redraw a section/decoration" options. |
| Collisions | Rects too close together are marked red, and saving is refused until there are none. The same applies to newly drawn rects (Claude's extension of the rule, for consistency). |
| Renaming | Click a rect on the layout page to rename it (decorations: label and box/text-only too). The terminal's "Rename a section" and "Change a decoration label" options were removed as redundant, so "Edit store layout" opens the page directly (Claude's call, following the earlier choice to drop redundant options). |
| Zoom and pan | "More space" button replaced by mouse wheel zoom (around the pointer, no Ctrl needed) and middle- or right-button drag to pan; no context menu over the map. |

## Round 6 (2026-10-21)

| Topic | Decision |
|-------|----------|
| Section ids | Every section has an `id`: a positive integer, unique within its store, assigned automatically (highest id + 1). Existing data was migrated with ids in array order. |
| Assigning products | Store products point to section ids instead of names, and "Assign products" asks for the id. Renaming a section therefore no longer needs to update products (the rename tracking was removed). |
| Showing ids | The editor shows each section's id in the top-left corner of its rect (layout page, View store map) and in group titles. **The site must not show ids.** |

## Round 7 (2026-10-21)

| Topic | Decision |
|-------|----------|
| Assigning products | "Assign products to store" opens a browser page instead of the terminal flow (which was removed): the current product is shown above the map, and clicking a section assigns it. Buttons: Not in this store, Skip, Back (clears the previous answer), Done. Replaces the "Assign flow" implementation choice above. |
| Saving | Every click is saved immediately, as before. Pages can now send messages to the terminal while open (`POST /api/message`). |

## Round 8 (2026-10-21)

| Topic | Decision |
|-------|----------|
| List splitting | The list is split on **newlines only**. Commas and semicolons are ordinary characters (so `mleko (2l, bez laktozy)` is one entry with one note). Supersedes the Round 1 rule. |
| PC layout | Screens 800px and wider: list on the left, map on the right, the map staying in view while the list scrolls. Phones: list on top, map below. |
| Deploy branch | The workflow deploys on pushes to `master`, the repo's actual default branch (the docs used to say `main`). |

## Round 8 (2026-10-21)

| Topic | Decision |
|-------|----------|
| Site server on the LAN | `node scripts/serve.js --lan` listens on all interfaces (and prints the LAN URLs) so the site can be tried from a phone. Without the flag it stays on `127.0.0.1`. |

## Round 9 (2026-10-27)

| Topic | Decision |
|-------|----------|
| Suggestions | Unknown products (*nieznany produkt*) get up to 3 close names as links after the item, e.g. `ogrórki (nieznany produkt) ogórki?`. Supersedes "no suggestions" in the non-goals; there is still no automatic fuzzy matching. |
| Closeness | Edit distance (insert, delete, change, swap neighbours) on normalised names and aliases, at most about one edit per three letters (at least 1). Closest first. |
| Recipes | Suggested too, but only for entries without a quantity or notes (otherwise the fixed entry wouldn't expand). |
| Applying | The link is the same share link with the name replaced on every line naming it; quantities and notes stay. |

## Round 10 (2026-12-03)

| Topic | Decision |
|-------|----------|
| Backend (if needed) | If a feature needs stored state, it goes to a Cloudflare Worker + KV, reached from the site with `fetch`. Auth is a shared secret typed once per device and kept in `localStorage`; the secret is never in the repo. Chosen over Supabase (free projects pause when idle, token refresh, row-level rules). No feature uses it yet, so the "no backend" non-goal in requirements.md still stands until one is agreed. |
| Notifications (if needed) | Web Push from the site, sent by the Cloudflare Worker (it holds the signing key and the subscriptions). Android only; no iOS support needed. Chosen over ntfy, CallMeBot and Telegram so no extra app is needed. |

## Round 11 (2026-12-03): shared list with accounts

The stateless site is replaced by a shared, stored shopping list. The answers so far:

| Topic | Decision |
|-------|----------|
| Accounts | No login. An account is a link with a random id (e.g. `stores.yellatcomputers.com/3fabc981ff`), shared and bookmarked. Each phone enters the database secret once and allows notifications. |
| List | One list per account, stored in the database. No record of who added what. Stores stay global in `data/`. |
| Tabs | **Dodaj do listy**: add items and see what's already there (flat, in the order added). **Zrób zakupy**: pick a store and see today's grouped list + map. |
| Merging | Quantities are summed: `3x jabłka` + `2x jabłka` → `jabłka (5x)`. No quantity counts as 1. Other notes are kept, and identical notes aren't repeated. |
| Deleting | Each item in Dodaj has an × button. Changing a quantity = delete and re-add. |
| Unknown products | Added as typed. In Zrób zakupy they show in Nieznane at the bottom, as today. |
| Suggestions | Only while adding, **before saving**: an unknown name shows close-name links to fix the typed text, or you add it as typed anyway. Not shown while shopping. |
| Recipes | Expanded when added. The ingredients go on the list with the recipe as a note and merge with existing items. |
| Shopping | Tapping an item strikes it through, and **struck = not bought**. Confirm removes every item that isn't struck and keeps the struck ones. Strikes aren't saved anywhere: a reload loses them. |
| Concurrent changes | Confirm only removes items that were on the shopper's screen. Items added meanwhile stay. |
| Notifications | On items added and on shopping done. For now they go to every device on the account, **including the one that acted** (for testing; to be changed once notifications are known to work). No notification on delete. |
| Old mode | The stateless `#sklep=…&lista=…` mode and share links are removed. |
| Storage | Cloudflare D1 (SQLite) instead of KV: merging is read-modify-write by two people, and KV can show stale data. Supersedes the KV part of Round 10. |
| Worker deploy | Automatic: on push to `master`, CI runs the tests, then deploys the site to GitHub Pages and uploads the Worker to Cloudflare (API token as a GitHub secret). |
| Phone setup | Without the secret, any page asks for it once (kept in localStorage). The home page (no account id) has a *Załóż listę* button that leads to the new account link. The account page shows *Włącz powiadomienia* until this phone has notifications on. |

## Round 12 (2026-12-03): shared list details

| Topic | Decision |
|-------|----------|
| Account link | `stores.yellatcomputers.com/#3fabc981ff`: the id in the fragment, no 404 trick (the simpler option). The id is 10 random hex characters. |
| Secret | One secret per environment (see the questions on environments), typed once per phone. It allows creating and opening any account. Account ids only keep lists apart. Wrong secret → asked again. |
| Accounts | No names, no list of accounts, no deleting (the Cloudflare dashboard if ever needed). |
| Dodaj form | Today's textarea syntax and a **Dodaj** button. The textarea is cleared after a successful save. The current list is shown below. |
| Merging | As in the examples: quantities summed (none = 1), other notes kept once, recipe notes kept, unknown items merge by their normalised typed text, lines of one Dodaj merge too. |
| Quantity display | Shown only when more than 1: `1 mleko` → `mleko`. |
| Suggestions | A dialog *Czy chodziło o?* with a button for each suggestion and one to keep the typed name. Picking one closes the dialog and edits the textarea. Unknown names without suggestions don't stop the save. |
| Delete | The × asks for confirmation in a dialog first. |
| Refresh | On page open, after each save or delete, on tab switch, and when the page comes back to the foreground. No polling. |
| Store choice | Picked each time, not remembered. A vertical list of big rectangular buttons, not a dropdown. |
| Shopping layout | The map is pinned and always visible; only the list scrolls. The list group currently scrolled to and its section on the map are highlighted, and this follows scrolling. Tapping a section on the map scrolls the list to its group. Tapping an item toggles its strikethrough. |
| Map and strikes | Strikes don't show on the map. Most items are never struck. |
| Confirm | *Zakończ zakupy* opens a dialog with how many products were bought and how many stay on the list. |
| Partial quantities | Not supported. An item is bought (removed) or struck (kept whole). |
| Deleted while shopping | Items already gone are ignored on confirm. |
| Empty list | Zrób zakupy shows the map as usual, no product text, and a dimmed, inactive confirm button. |
| Notification texts | Added: *Lista zakupów* / *Dodano: jabłka (2x), mleko, chleb* (at most 5 names, then *i N więcej*). Done: *Zakupy zrobione* / *Biedronka Hynka. Zostało na liście: 2.* (or *Lista jest pusta.*). Tapping one opens the account on the Dodaj tab. |
| Turning notifications off | Only in Android's settings. No button in the app. |
| Install as app | Yes: a `manifest.json` with a simple icon, so the site can be added to the home screen. |
| Worker address | `*.workers.dev`. Only the app calls it, so its address doesn't matter. |
| Connection errors | *Brak połączenia, spróbuj ponownie*. The page keeps its state (typed text, strikes) for a retry. Offline mode stays a non-goal. |
| Local storage | Allowed only for the secret and the notification state. The last store is **not** saved. |
| Tests | Node tests for the Worker (SQLite via `node:sqlite` as D1, Web Push against the RFC 8291 test vectors) and for the new pure site logic. DOM wiring stays manually tested. |
| Editor | Unchanged. It edits `data/` only. |

## Round 13 (2026-12-03): shared list, technical

| Topic | Decision |
|-------|----------|
| Parsing | The **site** parses, expands recipes and resolves names, then sends finished items. The Worker only merges, saves and notifies, and doesn't need `data/`. |
| Item key | No ids. The normalised name is the key (each name appears once per list). Confirm sends the bought items **with the quantities seen**, and the Worker subtracts them. A row goes when nothing is left, so items added meanwhile survive. The × deletes the whole line by name. |
| Environments | Two: **prod** and **dev**, each with its own Worker, D1 database, secret and notification keys. Dev accounts are separate from prod. |
| Secrets file | `.secrets.json` in the repo folder, **gitignored** (the repo is public). It holds the dev secret and the Cloudflare API token. |
| Local run | The local site talks to the **dev Worker on the real Cloudflare**. No local database server. `scripts/deploy-worker.js` uploads the current Worker to dev only. |
| CI | Unit tests, upload to dev, live tests against dev (secret in GitHub secrets). Only if everything passes, deploy prod. |
| Tests | `npm test` runs everything, including the live tests, and **fails** when the token or secret is missing. Unit tests still use `node:sqlite` in place of D1. |
| Suggestions dialog | One dialog per unknown name (with suggestions), in list order. Each pick edits the textarea, and after the last one the list is saved right away. *Zostaw "x"* keeps it as typed. Closing the dialog cancels: nothing is saved, and the picks so far stay in the textarea. |
| Shopping layout | Phone: the map pinned at the top (at most about 40% of the height), the list scrolling below. PC (800px and wider): side by side, the map pinned on the right. The current group is the topmost visible one. Tapping a highlighted section scrolls smoothly to its group. Dimmed sections and group headers do nothing. Nieznane highlights nothing on the map. |
| Map while shopping | As today: sections with items highlighted, with count badges (all items), the rest dimmed. |
| Changing store | A **← Sklepy** button (asks first if anything is struck). The phone's Back button does the same. |
| Dialog texts | Delete: *Usunąć „mleko (3x)" z listy?* [Usuń] [Anuluj]. Confirm: *Kupione: 8. Zostaje na liście: 2.* [Zakończ zakupy] [Anuluj]. |

## Round 14 (2026-12-03): hosting moves to Cloudflare

| Topic | Decision |
|-------|----------|
| Hosting | Everything on Cloudflare: one Worker serves the site (`site/` + `data/` as static assets) and the API (`/api/…`). GitHub Pages is no longer used. Free (static file requests are free and unlimited). |
| Address | `yellatstores.<account>.workers.dev` (dev: `yellatstores-dev.<account>.workers.dev`). The DNS stays at Hostinger. stores.yellatcomputers.com is retired (its CNAME record and the GitHub Pages site are removed). |
| Deploy tool | **wrangler**, run as `npx wrangler@<pinned version>`. Approved by the user. It's never in `package.json`. |
| Live tests | `npm test` first uploads the current code to dev, then runs the live tests against it. |

## Round 15 (2026-12-03): opening the app from the home screen

| Topic | Decision |
|-------|----------|
| Opened accounts | Each phone keeps the ids of the accounts it has opened in `localStorage`. The bare address (also where the installed app starts) opens the account directly if there's exactly one; otherwise it shows the list to choose from. Extends the Round 12 local-storage rule. |
| Account list page | `#listy`: the opened accounts (labelled with their ids, as accounts have no names) plus *Załóż listę*. It's reachable from a **Listy** link on account pages and never jumps on its own, so a new list can still be created with one account opened. No removing from the list. |

## Round 16 (2026-12-04): after the first phone test

| Topic | Decision |
|-------|----------|
| Delete notification | Deleting an item notifies too: *Usunięto: mleko (3x)*. Supersedes "No notification on delete" (Round 11). |
| Map on phones | At most 32% of the screen height (80% of the earlier 40%). |
| Current group | The group at the middle of the list's visible area, not the topmost one. A section tapped on the map stays current until the user scrolls. |
| Confirm dialog | Lists the struck (kept) items instead of counts, or says everything was bought. When everything is struck: *Nic nie zostało kupione. Lista się nie zmieni.* Supersedes the counts text (Round 12). |
| List names | Each list has a name, chosen when it's created (1–40 characters), unique compared normalised. Lists made before names have none and show their id. No renaming in the app. Dev list `97486d87e1` was named *Pimpki* by hand. Supersedes "no account names" (Round 12). |
| Settings | A cog icon at the right of the tabs opens *Ustawienia* (`#<id>/ustawienia`, or `#ustawienia` with no list open). The list switcher and *Nowa lista* moved there from the old `#listy` page, which is gone. The start page shows settings when there are zero or several lists. |
| Dark mode | Settings → *Wygląd*: *Jak w telefonie* (default), *Jasny*, *Ciemny*, kept in `localStorage`. All colours are CSS variables with a dark set. |
| Notifications setting | Settings → *Powiadomienia* shows the state (*Włączone*, *Wyłączone*, blocked, unsupported) with *Włącz*/*Wyłącz*. Turning off removes the phone from the account (new `DELETE …/subscriptions`) and unsubscribes it. The *Włącz powiadomienia* button on the Dodaj tab is gone. Supersedes "no button in the app" (Round 12). |
| App icon | The user's icon (basket + calendar on light green) replaces the generated one: 192 and 512 px, plus a padded maskable 512 px for Android's shaped icons. |

## Round 17: settings like the phone's, tabs at the bottom

| Topic | Decision |
|-------|----------|
| Settings page | Full screen, no tabs, ← to go back; cards with round coloured icons like Android's settings. Supersedes the settings tab (Round 16). |
| Lists | *Aktualna lista: Pimpki* opens a *Listy* page: rows with copy-link and delete-from-phone buttons, and *+ Nowa lista* opening a name dialog. `#listy` is that page with no list open (the start page with 0 or 2+ lists). Deleting a list that had this phone's notifications turns them off. |
| Theme and notifications | Horizontal segmented choices: *Ciemny* \| *Jasny* \| *Systemowy* (default), *Włączone* \| *Wyłączone*. |
| Tabs | A WhatsApp-like bottom bar (icon in a pill + label). The cog moved to a slim top bar that also shows the list's name. |
| Swipes | Left/right swipe flips the tabs (left: Dodaj → Zrób zakupy, right: back). |
| Leaving a store | Always asks once a store is chosen: *Wyjść ze sklepu?*, plus *Zaznaczenia zostaną utracone.* when something is struck. Supersedes "asks only with strikes" (Round 12). |
| Jadłospis | A first tab *Jadłospis* (`#<id>/jadlospis`) showing *Work in progress :)*. Dodaj stays the default page of a list. |
| Store name | In the top bar (*Pimpki › biedronka_hynka*); the *← Sklepy* button is gone, the phone's Back is enough. |
| Current group, again | The probe line slides from the top of the visible list (scrolled to the top) to its bottom (scrolled to the end), with extra space below the list, so the first group can be highlighted too. Supersedes "the middle" (Round 16). |
| Colours | Greens from the icon instead of blue. `theme-color` (the phone's bars) follows the page background in both themes. |
| Last list | The start page opens the list used last on this phone, if it's still opened there. |
