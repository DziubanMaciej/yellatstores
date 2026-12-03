-- Accounts and their shopping lists. See docs/data_layout.md#database.
-- Web Push subscriptions come with the notifications (Phase 13).

CREATE TABLE accounts (
  id         TEXT PRIMARY KEY,  -- 10 random hex characters
  created_at TEXT NOT NULL      -- ISO time
);

CREATE TABLE items (
  account  TEXT NOT NULL REFERENCES accounts(id),
  key      TEXT NOT NULL,       -- normalize(name)
  name     TEXT NOT NULL,       -- canonical product name, or the typed text (first spelling kept)
  quantity INTEGER NOT NULL,    -- > 0 while on the list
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
