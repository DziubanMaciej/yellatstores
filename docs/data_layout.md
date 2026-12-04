# Data layout

All catalogue data is in `data/`: three JSON files. The local editor writes them, and the site only
reads them (the Worker serves them at `/data/`). The shopping lists are in a database instead: see
[Database](#database).

Content (names, aliases, section names) is in Polish. Field names are in English.

Shape: objects keyed by name (decided). Only store sections and decorations are arrays,
because their order matters. Caveat: if you hand-edit and type the same key twice, `JSON.parse`
silently keeps the last one, and validation can't detect it.

## Name matching

Every comparison of names (product names, aliases, recipe names, user input) goes through
one `normalize()` function:

1. trim, collapse inner whitespace to one space
2. lowercase
3. strip diacritics: `ą→a ć→c ę→e ł→l ń→n ó→o ś→s ź→z ż→z`. Note: `ł` is **not** split
   by Unicode NFD, so it needs an explicit mapping.

No plurals, no inflection, no fuzzy matching. Every form you type must exist as a name or
alias. The `fill-aliases` Claude skill helps with that (see [skills.md](skills.md)). The site
only *suggests* close names for unknown products (requirements §2.4); it never matches them
on its own.

## `data/products.json`

Store-independent product catalogue. Key = canonical product name (shown on the site).

```json
{
  "makaron": { "aliases": ["makarony", "makaronu"] },
  "passata": { "aliases": [] },
  "pomidory": { "aliases": ["pomidor", "pomidorów"] }
}
```

## `data/recipes.json`

Key = recipe name. A recipe expands into existing products. No nested recipes.

```json
{
  "spaghetti": {
    "aliases": ["spaghetti bolognese", "spaghetti bolońskie"],
    "ingredients": ["pomidory", "passata", "makaron"]
  }
}
```

## `data/stores.json`

Key = store name (shown on the site's store buttons).

```json
{
  "Lidl Główna": {
    "sections": [
      { "id": 1, "name": "Warzywa",  "rect": { "x": 0,  "y": 0, "w": 10, "h": 8 } },
      { "id": 2, "name": "Makarony", "rect": { "x": 12, "y": 0, "w": 4,  "h": 8 } }
    ],
    "decorations": [
      { "rect": { "x": 30, "y": 20, "w": 8, "h": 3 }, "label": "Kasy" },
      { "rect": { "x": 0,  "y": 23, "w": 6, "h": 2 }, "label": "Wejście", "visible": false }
    ],
    "products": {
      "makaron": 2,
      "passata": null,
      "pomidory": 1
    }
  }
}
```

### Sections
- An **array**. Its order is the order of section groups in the site's list. The editor appends
  new sections at the end. To reorder, edit the JSON by hand.
- `id` is a positive integer, unique within the store. The editor assigns it automatically: one
  more than the highest id in the store. Products refer to sections by id, so renaming a section
  doesn't touch them. Ids are shown only in the editor (layout page, View store, Assign products),
  **never on the site**.
- `name` is unique within the store. `rect` is `{x, y, w, h}` in abstract units: top-left origin,
  y grows downwards, `w > 0`, `h > 0`.

### Decorations
Map elements that aren't sections and hold no products: checkouts, entrance, labels.
- `rect` (required), `label` (optional), `visible` (optional, default `true`).
- `visible: false` means the rect isn't drawn and only its label is shown, centred in it. Use this
  for free-standing text.
- Drawn dimmer than sections. On the site, sections with no list items use the same dim style.
- Never overlap anything (see rule 7).

### Products (per store)
`{ productName: sectionId | null }`.

| Entry | Meaning | On the site |
|-------|---------|-------------|
| `"pomidory": 1` | In the section with id 1 | In that section's group (e.g. "Warzywa") |
| `"passata": null` | Checked, the store doesn't carry it | Unknown: *nie ma w tym sklepie* |
| key missing | Never assigned | Unknown: *nieprzypisany w tym sklepie* |
| *(input matches nothing)* | | Unknown: *nieznany produkt* |

### Coordinates
Abstract units, no grid, not tied to pixels. Every renderer (site map, editor view, drawing page)
scales them dynamically to the available space. Store size isn't stored. Renderers take the bounding box of all
sections and decorations and fit it to the screen (SVG `viewBox`).

## Integrity rules

`validate(dir)` checks these. It runs as a test on the real `data/`, before every save in the
editor, and on the output of the editor tests.

1. All three files exist and parse. Every value has the shape described above.
2. After normalisation, product names, product aliases, recipe names and recipe aliases are all
   unique together (no alias can mean two things).
3. Every recipe has at least one ingredient. Every ingredient is an existing product, and no ingredient is listed twice.
4. Section ids are positive integers, and section ids and names are each unique within a store.
5. Every key of a store's `products` is an existing product.
6. Every non-null value of a store's `products` is a section id in that store.
7. Every rect has `w > 0` and `h > 0`. **No two rects in a store overlap or touch**, whether sections,
   decorations, or invisible decorations. Any two rects must be at least **1 unit** apart,
   horizontally or vertically.
8. Files are formatted as the editor writes them:
   - 2-space indent and a trailing newline.
   - Name-keyed objects (products, recipes, stores, a store's products) are sorted in Polish
     alphabetical order.
   - Record fields are in fixed order (`x, y, w, h`; `name, rect`; `rect, label, visible`).
   - Arrays (sections, decorations, aliases, ingredients) keep their stored order.
   - Short objects/arrays of plain values stay on one line (≤ 60 characters), e.g.
     `{ "x": 0, "y": 0, "w": 10, "h": 8 }`.

   A hand-edited file that breaks only this rule can be fixed with the editor's "Validate data".
9. Product names, recipe names and their aliases can't contain `,` `;` `(` `)`. The site's
   list parser reads `( … )` as a note, so such a name could never be matched. (`,` and `;`
   were list separators until Round 8; the rule still rejects them.)

## Database

One Cloudflare D1 (SQLite) database per environment (prod, dev). The schema lives in
`worker/migrations/` (applied by wrangler on deploy, and by the unit tests to a `node:sqlite`
database).

```sql
CREATE TABLE accounts (
  id         TEXT PRIMARY KEY,  -- 10 random hex characters
  created_at TEXT NOT NULL,     -- ISO time
  name       TEXT,              -- the list's name (0003; NULL for lists made before names)
  name_key   TEXT UNIQUE        -- normalize(name): names are unique, compared normalised
);

CREATE TABLE items (
  account  TEXT NOT NULL REFERENCES accounts(id),
  key      TEXT NOT NULL,       -- normalize(name)
  name     TEXT NOT NULL,       -- canonical product name, or the typed text (first spelling kept)
  quantity INTEGER NOT NULL,    -- ≥ 1
  added    INTEGER NOT NULL,    -- list order: when the item was first added
  PRIMARY KEY (account, key)
);

CREATE TABLE notes (
  account  TEXT NOT NULL,
  key      TEXT NOT NULL,       -- the item
  note_key TEXT NOT NULL,       -- normalize(note): identical notes are stored once
  note     TEXT NOT NULL,       -- as first written
  added    INTEGER NOT NULL,    -- note order
  PRIMARY KEY (account, key, note_key)
);

-- worker/migrations/0002_subscriptions.sql:
CREATE TABLE subscriptions (
  endpoint TEXT PRIMARY KEY,    -- Web Push subscription
  account  TEXT NOT NULL REFERENCES accounts(id),
  p256dh   TEXT NOT NULL,
  auth     TEXT NOT NULL
);
```

- **No item ids.** The key identifies an item within a list (merging guarantees one row per key).
- **Adding** is one atomic batch: insert each item, or add to its quantity if the key exists;
  insert notes, ignoring ones already there. So two phones adding at once can't lose items.
- **Confirming shopping** is one atomic batch: subtract the quantities seen, then delete items
  (and their notes) with nothing left. Keys no longer on the list are ignored.
- Items whose product was later renamed in `data/` show as unknown, unless the old name is kept
  as an alias.
- The live tests create a fresh account on dev on every run; dev accounts are never cleaned up.
- A subscription belongs to one account. A phone subscribing to another account moves there.

## API

Served by the Worker under `/api/`. JSON in and out. Every request needs
`Authorization: Bearer <secret>`, otherwise `401`. An unknown account gives `404`.

An item in requests and responses: `{ "name": "jabłka", "quantity": 5, "notes": ["spaghetti"] }`
(the quantity isn't among the notes).

| Request | Body | Does | Response |
|---------|------|------|----------|
| `POST /api/accounts` | `{ "name": "Pimpki" }` (1–40 characters) | Creates an account; `409` when the name is taken | `{ "id": "3fabc981ff", "name": "Pimpki" }` |
| `GET /api/accounts/<id>/items` | — | | `{ "name": "Pimpki", "items": [item…] }` in list order |
| `POST /api/accounts/<id>/items` | `{ "items": [item…] }` (already merged by the site) | Merges them into the list; *Dodano* notification | `{ "name", "items" }` |
| `DELETE /api/accounts/<id>/items/<name>` | — | Removes the item with that key (no error if gone); *Usunięto* notification | `{ "name", "items" }` |
| `POST /api/accounts/<id>/shopping` | `{ "store": "Biedronka Hynka", "bought": [{ "name", "quantity" }…] }` | Subtracts; *Zakupy zrobione* notification | `{ "name", "items" }` |
| `GET /api/push-key` | — | | `{ "key": "<VAPID public key>" }` |
| `POST /api/accounts/<id>/subscriptions` | a `PushSubscription` as JSON | Saves it for this account | `{}` |
| `DELETE /api/accounts/<id>/subscriptions` | `{ "endpoint": "https://…" }` | Removes that phone from this account (no error if it isn't there) | `{}` |

Anything else under `/api/` gives `404`. Bad bodies give `400`.
