-- Web Push subscriptions: one row per phone (endpoint), belonging to one account.

CREATE TABLE subscriptions (
  endpoint TEXT PRIMARY KEY,
  account  TEXT NOT NULL REFERENCES accounts(id),
  p256dh   TEXT NOT NULL,       -- the phone's public key (base64url)
  auth     TEXT NOT NULL        -- the phone's auth secret (base64url)
);
