# YellAtStores: Requirements

A shared grocery list for two people (the author and Asia). Either of you adds groceries
(Polish free text) to a list kept in a database, and the other gets a phone notification. In the
shop, you pick a store and get the list grouped by store section plus a map of the store. You
mark what you couldn't get, confirm, and everything you bought leaves the list.

Stores, products and recipes are JSON in this repo, edited with a local editor. The list lives
in a database on Cloudflare, one list per account.

## 1. Components

| Part | Runs where | Purpose |
|------|------------|---------|
| **Site** | `yellatstores.<account>.workers.dev`, static files served by the Worker | The app: add to the list, shop. |
| **Worker** | Cloudflare Workers, same address, under `/api/` | Serves the site, stores lists (D1), sends notifications (Web Push). |
| **Database** | Cloudflare D1 (SQLite) | Accounts, list items, notification subscriptions. See [data_layout.md](data_layout.md#database). |
| **Editor** | Locally: Node terminal menu + browser page for drawing/viewing | Edits `data/`. Not deployed. |
| **Data** | `data/*.json` | Stores, products, recipes. Single source of truth for them. See [data_layout.md](data_layout.md). |
| **Tests** | Locally and in CI: `npm test` | Site logic, Worker, editor commands, the real data, and live tests against dev. |

**Two environments**, each a separate Worker + D1 database + secret + notification keys:

| Env | Address | Used by |
|-----|---------|---------|
| **prod** | `yellatstores.<account>.workers.dev` | Your phones. Deployed by CI only. |
| **dev** | `yellatstores-dev.<account>.workers.dev` | Local development and the live tests. Its accounts and lists are separate from prod. |

Workflow: change code/data locally → `npm test` (also uploads the current code to dev and tests it
there) → commit → push. CI runs the same tests and deploys prod only if they all pass. If they
fail, the previous version stays live.

**Language rules:** code, identifiers, comments, docs, commit messages and the **editor UI** are in
**English**. The **site UI**, notification texts and the data content are in **Polish**.

**Dependencies:** none in `package.json`, which exists only for `"type": "module"` and the test
script. The one approved tool is **wrangler** (Cloudflare's deploy tool), always run as
`npx wrangler@<pinned version>`. Anything else needs the user's explicit approval.

## 2. Site

Plain HTML + vanilla JS (ES modules) + CSS. No build step. Mobile-first (Android Chrome), but it
should look good on a PC too.

### 2.1 Access

- **No login.** Every request to the API carries the **secret** of the environment. Each phone
  types it once; it's kept in `localStorage`. With it, a phone can create accounts and open any
  account whose id it knows.
- If the secret is missing, or the API rejects it, the site asks for it (*Podaj hasło*) before
  anything else.
- **Account** (a list) = a random id of 10 hex characters, in the URL fragment:
  `yellatstores.<account>.workers.dev/#3fabc981ff`, plus a **name** chosen when it's created
  (e.g. *Pimpki*, at most 40 characters). Names are unique, compared normalised (*Pimpki* =
  *pimpki*); a taken name gives *Lista o tej nazwie już istnieje*. You share the link and bookmark
  it. There's no renaming in the app, no list of all accounts and no deleting (the Cloudflare
  dashboard if ever needed).
- An unknown account id shows *Nie znaleziono listy* and a link to the lists (`#listy`).

**`localStorage`** holds only the secret, whether notifications are on for this phone, the
**opened accounts** (id and name of each account this phone has opened, in the order first
opened), the **last list** (the account whose page was shown last), and the **theme** (§2.10).
Nothing else
(in particular, not the last store).

### 2.2 Pages and URLs

| URL fragment | Page |
|--------------|------|
| none | **Start**: goes straight to the last list, if it's still among the opened accounts; else to the only opened account; else shows the lists (`#listy`), to pick or create one. Always replacing the history entry. |
| `#<id>/ustawienia` | **Settings** (*Ustawienia*, §2.10). |
| `#<id>/ustawienia/listy`, `#listy` | **Lists** (*Listy*, §2.10); `#listy` when no list is open. Never jumps on its own. |
| `#<id>/jadlospis` | **Jadłospis** tab, the first one: for now just *Work in progress :)*. |
| `#<id>` | **Dodaj do listy** tab (the default). |
| `#<id>/zakupy` | **Zrób zakupy** tab: the store choice. |
| `#<id>/zakupy/<store>` | **Zrób zakupy**: shopping in that store (store name `encodeURIComponent`-ed). |

- An account is added to the opened accounts the first time it loads successfully on this phone.
  It leaves only by the delete button in *Listy*.
- **Swiping** left/right on an account page flips between the tabs, like WhatsApp: left goes to
  the tab on the right (*Jadłospis* → *Dodaj do listy* → *Zrób zakupy*, the store choice), right
  to the one on the left. A swipe is at least 60 px and
  mostly horizontal; ones starting in the text box don't count (that moves the cursor).
- An account page has a **bottom bar** with the three tabs *Jadłospis*, *Dodaj do listy*, *Zrób
  zakupy* (an icon in a pill over the label, the active one highlighted, like WhatsApp), and a
  slim **top bar** with the list's name (*Pimpki › biedronka_hynka* while in a store) and a
  **cog icon** at the right that opens settings. Changing lists is rare, so it lives there rather
  than in plain sight.
- Each step adds a history entry, so the phone's Back button works.
- An unknown store name in the URL shows the store choice.

### 2.3 Dodaj do listy

- A **textarea** (one item per line, syntax in §2.4) and a **Dodaj** button. After a successful
  save, the textarea is cleared.
- Below it, **what's already on the list**: flat, in the order the items were first added, each as
  `name (notes)` (§2.5) with an **×** button.
  - × asks first: *Usunąć „mleko (3x)" z listy?* [Usuń] [Anuluj]. Usuń removes the whole line,
    whatever its quantity is at that moment.
  - Changing a quantity = delete and add again.
- **Suggestions before saving.** When Dodaj is pressed and some lines name unknown products that
  have close names (§2.4, step 6):
  - Nothing is saved yet. A dialog *Czy chodziło o?* opens for the first such name, with one
    button per suggestion and one *Zostaw „ogrórki"* button.
  - Picking a suggestion replaces the name in the textarea, on every line naming it, quantities and
    notes kept (`2 ogrórki (małe)` → `2 ogórki (małe)`). *Zostaw* keeps it as typed.
  - Then the dialog moves to the next such name, in list order. After the last one, the list is
    saved straight away.
  - Closing the dialog (× or Back) cancels: nothing is saved, and the picks so far stay in the
    textarea.
  - Unknown names without suggestions don't stop the save.
- **Refreshing:** the list is loaded when the page opens, after each save or delete, on switching
  tabs, and when the page comes back to the foreground (e.g. after tapping a notification). No
  polling.

### 2.4 From typed text to list items

The site does this; the Worker only stores and merges the result.

1. **Split** the input on newlines only (one entry per line). Trim and drop empty entries.
   Commas and semicolons are ordinary characters, so a note can hold them: `mleko (2l, bez laktozy)`.
2. **Parse each entry** into `{ name, quantity, notes[] }`.
   - **Notes**: each `( … )` group in the entry is one note. `mleko (bez laktozy)` → note `bez laktozy`.
   - **Quantity**: a whole number. **No quantity written = 1.**

     | Form | Example | Counts as quantity? |
     |------|---------|---------------------|
     | `N name` | `2 mleko`, `12 jajek`, `1 mleko` | ✓ (any number, including 1) |
     | `Nx name`, `xN name` | `2x mleko`, `x2 mleko` | ✓ |
     | `N x name` | `2 x mleko` | ✓ |
     | `name Nx`, `name xN` | `mleko 2x`, `mleko x2` | ✓ |
     | `name N` | `mleko 2` | ✗. Stays part of the name, so it won't match |
     | Polish number word 1–10 | `jedno mleko`, `dwa mleka`, `pięć jajek` | ✓: `jeden`/`jedna`/`jedno`, `dwa`/`dwie`, `trzy`, `cztery`, `pięć`, `sześć`, `siedem`, `osiem`, `dziewięć`, `dziesięć` |
     | Units | `mleko 2l`, `500g mąki` | ✗. Won't match. Write `mleko (2l)` instead |

   - Inflected names after numbers (`mleka`, `jajek`) only match if they are aliases.
3. **Expand recipes**: an entry **with no quantity and no notes** that matches a recipe name or
   alias (normalised) is replaced by the recipe's ingredients, each with quantity 1 and the note
   `spaghetti` (the recipe's canonical name).
   - `2 spaghetti` or `spaghetti (bez sera)` → no match → unknown product.
   - No nested recipes, and no removing ingredients.
4. **Resolve** the name to a product by exact normalised match on the product name or an alias.
   Resolved items take the canonical product name. Unknown ones keep the name as typed.
5. **Merge** (within one Dodaj, and with what's already on the list; the Worker does the latter):
   - Items with the same **key** become one. The key is the normalised name (canonical product
     name, or the typed text for unknown products), so unknown items merge with the same typed
     text too.
   - **Quantities are summed.** Other notes are kept in order of appearance, and a note identical
     (after normalisation) to one already there isn't repeated.

     | On the list | Added | Result |
     |---|---|---|
     | `jabłka (3x)` | `2 jabłka` | `jabłka (5x)` |
     | `mleko` | `2 mleko (bez laktozy)` | `mleko (3x, bez laktozy)` |
     | `mleko (bez laktozy)` | `mleko (bez laktozy)` | `mleko (2x, bez laktozy)` |
     | `pomidory (2x)` | `spaghetti` | `pomidory (3x, spaghetti)` |
     | `pomidory (spaghetti)` | `spaghetti` | `pomidory (2x, spaghetti)` |
     | `ogrórki` (unknown) | `ogrórki` | `ogrórki (2x)` |

6. **Suggestions** for unknown products (used by the dialog in §2.3): up to 3 product or recipe
   names close to what was typed.
   - Close = within about one edit per three letters of the typed name (an edit: insert, delete or
     change a letter, or swap two neighbours), compared normalised, against names and aliases.
     Closest first. Always at least 1 edit allowed.
   - Recipes are suggested only for entries without a quantity or notes, since a recipe with
     them wouldn't expand.

### 2.5 Showing an item

`name (notes)`: the quantity comes first, **only when it's more than 1**, as `Nx`, then the other
notes. `jabłka (5x, spaghetti)`, `mleko (bez laktozy)`, `chleb`.

### 2.6 Notifications (Web Push)

- Turned on and off in **settings → Powiadomienia** (§2.10), which shows the state for this phone
  and the open list as a two-way choice *Włączone* | *Wyłączone*, or instead the text
  *Zablokowane w ustawieniach telefonu.* (permission refused) or *Ten telefon nie obsługuje
  powiadomień.*
- *Włączone* asks Android for permission and registers this phone's subscription with the account.
  *Wyłączone* removes it from the account and from the phone. A phone gets one account's
  notifications: turning them on in another list moves the phone there.
- **When:**
  - **Items added** (each Dodaj): title *Lista zakupów*, body *Dodano: jabłka (2x), mleko, chleb*.
    At most 5 items, then *i N więcej*.
  - **Shopping done**: title *Zakupy zrobione*, body *Biedronka Hynka. Zostało na liście: 2.*, or
    *Biedronka Hynka. Lista jest pusta.*
  - **Item deleted** (×): title *Lista zakupów*, body *Usunięto: mleko (3x)*. Nothing when the
    item was already gone.
- **To whom:** every subscribed device of the account, **including the one that did it**. This is
  temporary, for testing; it will change to "everyone except the sender" once notifications are
  known to work.
- Tapping a notification opens the account on the Dodaj tab.
- Android only. No iOS support needed.

### 2.7 Zrób zakupy

**Store choice**: a vertical list of big rectangular buttons, one per store, in `stores.json` order.
Picked every time, never remembered.

**Shopping view**:
- The store's name is in the top bar. There's no back button on the page: the phone's Back returns
  to the store choice. Leaving the store any way (a tab, a swipe, the cog, the phone's Back)
  always asks first: *Wyjść ze
  sklepu?* [Wyjdź] [Anuluj], adding *Zaznaczenia zostaną utracone.* when anything is struck.
  Not after *Zakończ zakupy*.
- **Grouping** of the list items, as before:
  - **Locate** each item in the chosen store: a section, or Unknown with a reason note:
    *nieznany produkt* / *nieprzypisany w tym sklepie* / *nie ma w tym sklepie*. The reason note
    comes after the other notes.
  - **Group**: section groups in the order the sections appear in `stores.json`, then a
    **Nieznane** group last. Only sections with items are listed. Inside a group, items keep the
    list order.
  - Shown as a header with the section name, then items (§2.5).
  - **No suggestions** here.
- **Strikethrough**: tapping an item toggles its strikethrough. **Struck = not bought.** Most items
  are never struck. Strikes live only in the open page: a reload loses them.
- **Map**: SVG built from sections and decorations, labelled.
  - Sections with list items are highlighted and show a **count badge** (all items, struck or not).
    Item names are **not** drawn on the map. Strikes don't show on the map.
  - Other sections are dimmed, in the same style as decorations.
  - **Do not show section ids** anywhere on the site. They are an editor-only aid; render the
    map without the `showIds` option.
- **Layout**: the map is **pinned and always visible**; only the list scrolls.
  - Phones: the map at the top, taking at most about 32% of the screen height, the list below.
  - Screens 800px and wider: side by side, the list on the left, the map on the right.
- **Current group**: the group under a **probe line** that slides through the list's visible area
  as you scroll: at its top when scrolled to the top, at the middle halfway, at its bottom when
  scrolled to the end, so every group, the first and the last too, can be highlighted. There's
  extra empty space below the list so it always scrolls enough. The current group is highlighted
  together with its section on the map, and this follows scrolling. When the line is above
  every group, it's the first group. While Nieznane is the current group, nothing is highlighted on
  the map.
- **Tapping a highlighted section** on the map scrolls the list smoothly so that its group is at
  the top, and it becomes current until you scroll yourself. Tapping a dimmed section or a group header does nothing.
- **Zakończ zakupy** button at the bottom of the list. It asks first, [Zakończ zakupy] [Anuluj],
  with one of:
  - nothing struck: *Wszystkie produkty zostały kupione i zostaną usunięte z listy.*
  - some struck: *Zakupy, które nie zostały kupione, pozostaną na liście:* then one line per
    struck item (`- mleko (2x)`), then *Reszta zostanie usunięta.*
  - everything struck: *Nic nie zostało kupione. Lista się nie zmieni.*

  Then:
  - Every item **not struck** counts as bought. The Worker subtracts the **quantities that were on
    screen**, and an item with nothing left is removed. So an item added meanwhile (or more of the
    same product) stays on the list, and items deleted meanwhile are ignored.
  - Struck items stay on the list, whole. Partial quantities aren't supported (fix them in Dodaj).
  - The account's devices get the *Zakupy zrobione* notification (§2.6), and the page shows the
    Dodaj tab.
- **Empty list**: the map shows as usual (all dimmed), there's no product text, and Zakończ zakupy
  is shown dimmed and inactive.

### 2.8 Connection errors

If a request fails, the site shows *Brak połączenia, spróbuj ponownie* and keeps its state (typed
text, strikes), so you can retry. No offline mode.

### 2.9 Install as an app

The site has a `manifest.json` and a simple icon, so Chrome can add it to the home screen, where it
opens full screen like an app. The installed app always starts at the bare address (no account
id), so the start page (§2.2) takes you to your list.

### 2.10 Settings

**Colours**: greens from the icon (buttons, the highlighted group and map sections, the active
tab). The phone's status and navigation bars take the page's background (light or dark), not a
colour of their own.

Full-screen pages, styled like the phone's settings (rounded cards, a coloured round icon per
row). No tabs; a **←** at the top left goes back (settings → the list, *Listy* → settings), as
does the phone's Back.

**Ustawienia** (`#<id>/ustawienia`), one card each:
- **Aktualna lista: Pimpki** (*Zmień, udostępnij lub załóż listę*, ›): opens *Listy*.
- **Wygląd**: a horizontal choice *Ciemny* | *Jasny* | *Systemowy* (each with an icon; the chosen
  one filled). *Systemowy*, the default, follows the phone. Kept in `localStorage` and applied
  before the page draws, so there's no flash.
- **Powiadomienia**: *Włączone* | *Wyłączone* the same way (§2.6).

**Listy** (`#<id>/ustawienia/listy`, or `#listy` with no list open and no ←): one row per opened
list (its name, or the id for lists without one; *Otwarta* under the open one). Tapping a row opens
the list. Each row has:
- **copy** (two pages icon): copies the list's link to the clipboard (the icon turns into ✓ for a
  moment). If the phone refuses, a dialog shows the link instead.
- **delete** (bin): *Usunąć „Pimpki” z tego telefonu? Sama lista zostanie, można ją znowu otworzyć
  z linku.* [Usuń] [Anuluj]. Only this phone forgets it; if this phone had its notifications, they
  are turned off. Deleting the open list goes to `#listy`.

Below: **+ Nowa lista** opens a dialog *Nowa lista* with the name field [Utwórz] [Anuluj]. A taken
name shows *Lista o tej nazwie już istnieje* in the dialog; success goes to the new list.

## 3. Worker

One Cloudflare Worker per environment, code in `worker/`.

- **Static files**: `site/` at `/`, `data/` at `/data/`.
- **API** under `/api/`. Every API request needs `Authorization: Bearer <secret>`, otherwise `401`.
  The API is in [data_layout.md](data_layout.md#api).
- **Merging** happens in the database in one atomic batch, so two phones adding at the same time
  can't lose each other's items.
- **Notifications**: sent after the response (`waitUntil`), to all subscriptions of the account.
  Subscriptions the push service reports as gone (`404`/`410`) are deleted.
- Shared code: the Worker imports `site/lib/normalize.js` for keys. It doesn't read `data/`.

## 4. Editor

Node, no dependencies, **English UI**. A **terminal menu** (numbered options) drives everything.
Commands that need visuals open a **local browser page**, and the terminal waits until you click
**Done** there. **Testable:** commands talk to the user only through an injected `io` object, so
tests run them with scripted answers against a temporary data directory. It edits `data/` only;
accounts and lists exist only in the database.

| # | Command | Description |
|---|---------|-------------|
| E1 | **Create store** | Enter a name, then the layout page opens (see below). |
| E2 | **Edit store layout** | Pick a store; the layout page opens. Products are assigned by section id, so renaming a section keeps its products. No removing. |

**Layout page** (used by E1 and E2):
- Each section shows its **id** in its top-left corner. A new section gets the next free id
  (highest id + 1).
- Drag on empty space to draw a rect. A popup then asks: section or decoration, its name or label,
  and for decorations whether to draw the box or show text only.
- Drag a rect to move it. Select it and drag a corner handle to resize it. Coordinates are whole units.
- Click a rect (without moving it) to rename it in the same popup. For decorations the popup also
  edits the label and the box/text-only setting. The kind of an existing rect can't change.
- Rects closer than 1 unit to another rect are shown **red**, and **Done refuses to save** while any
  are red.
- The mouse wheel zooms in and out around the pointer (no Ctrl needed); dragging with the middle or right mouse button pans (no context menu over the map).
- Undo (drawing, moving, resizing, renaming), Cancel, Done.

| # | Command | Description |
|---|---------|-------------|
| E3 | **Add product** | Name and aliases. Rejects anything that collides after normalisation. |
| E4 | **Add aliases** | Pick a product **or recipe** and add aliases. |
| E5 | **Add recipe** | Name, aliases, ingredients picked from products. |
| E6 | **Assign products to store** | Pick a store; a browser page shows the **unassigned** products one at a time (alphabetically) above the store map with section ids. **Click a section** to assign the product, or use **Not in this store** (`null`), **Skip** (stays unassigned), **Back** (previous product, its answer is cleared) or **Done**. Every click is saved immediately. |
| E7 | **View store** | Browser page: the map with labels and section ids, and beside it the products sorted alphabetically, grouped by section, plus "not in store" and "unassigned" groups. Linked highlight between a section on the map and its group in the list: slight on hover, strong on click (toggle, one at a time). |
| E8 | **Validate** | Run the integrity checks on `data/` and print the errors. |

Every save validates first and refuses to write invalid data. Nothing can be deleted from the
editor (edit the JSON by hand, or `git checkout data/`).

## 5. Tests

- One command: `npm test` (runs `node --test` on `test/**/*.test.js`). Everything lives in `test/`.
- **Site logic** (`site/lib/`): parsing, quantities, recipe expansion, resolving, merging,
  suggestions, display, grouping, the shopping confirm, the current-group rule, SVG map structure.
- **Worker** (unit, offline): the API run in Node against a real SQLite database (`node:sqlite`,
  built in) behind a small D1 stand-in, with the push sender faked. Web Push encryption and
  signing are checked against the RFC 8291 / RFC 8292 test vectors.
- **Live** (`test/live/`): `npm test` first uploads the current code to **dev**, then runs API and
  static-file checks against it. It **fails** when the Cloudflare token or the dev secret is
  missing (from `.secrets.json` locally, or from GitHub secrets in CI).
- **Editor**: each command, driven with scripted input against a temp copy of the data. The
  resulting files are then checked with the **same `validate()`**.
- **Real data**: `validate('data/')` runs as one of the tests.
- The site's DOM wiring and the service worker are checked by hand, as before (automating a
  browser would need a dependency).
- No git hook. You run the tests by hand, and CI runs them before deploying.

## 6. Claude skill: fill-aliases

Proposes missing aliases for products **and recipes** (singular/plural, genitive plural, true
synonyms; no English). It shows a table for approval first, then writes and validates. See
[skills.md](skills.md).

## 7. Hosting

Cloudflare Workers (static assets + API) and D1, free plan, `*.workers.dev` addresses. Deployed by
GitHub Actions with wrangler. Setup and secrets: [hosting.md](hosting.md).

## 8. Non-goals (for now)
- Walking path or route suggestions.
- Plurals, inflection, fuzzy matching (beyond the suggestions in §2.4), units.
- Quantities or notes on recipe entries, nested recipes. Matching unknown items automatically.
- Partial quantities when shopping. Editing an item in place (delete and add again instead).
- Tracking who added what. Account names, listing or deleting accounts. Logins beyond the secret.
- Offline mode. Live updates (polling or sockets) while a page is open.
- iOS support. A notification on/off switch in the app.
- A custom domain (it would need the DNS moved to Cloudflare).
- Deleting anything from the editor. Bulk import. Product categories.
- Dependencies (unless explicitly approved; wrangler is the one approved tool).
