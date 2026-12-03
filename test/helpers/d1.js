// A stand-in for Cloudflare D1 over Node's built-in SQLite, with the real migrations applied, so
// the Worker's SQL runs unchanged in unit tests. Covers the part of the D1 API the Worker uses:
// prepare().bind().all() / .run() / .first(), and batch() (one transaction).

import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const MIGRATIONS = fileURLToPath(new URL('../../worker/migrations/', import.meta.url));

export function createD1() {
  const db = new DatabaseSync(':memory:');
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    db.exec(readFileSync(MIGRATIONS + file, 'utf8'));
  }
  const statement = (sql, params = []) => ({
    bind: (...values) => statement(sql, values),
    async all() {
      return { success: true, results: db.prepare(sql).all(...params), meta: {} };
    },
    async run() {
      const { changes } = db.prepare(sql).run(...params);
      return { success: true, results: [], meta: { changes } };
    },
    async first() {
      return db.prepare(sql).get(...params) ?? null;
    },
    runSync: () => {
      const s = db.prepare(sql);
      return s.columns().length > 0 ? { results: s.all(...params) } : (s.run(...params), { results: [] });
    },
  });
  return {
    prepare: (sql) => statement(sql),
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map((s) => ({ success: true, ...s.runSync(), meta: {} }));
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
