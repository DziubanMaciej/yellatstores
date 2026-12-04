-- Lists get names, unique after normalisation. Older accounts may have none (NULL).

ALTER TABLE accounts ADD COLUMN name TEXT;
ALTER TABLE accounts ADD COLUMN name_key TEXT; -- normalize(name)
CREATE UNIQUE INDEX accounts_name_key ON accounts (name_key);
