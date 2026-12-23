import type Database from 'better-sqlite3';
import {readMigrationFiles, type MigrationMeta} from 'drizzle-orm/migrator';
import {z} from 'zod';

/** Drizzle's own table and columns, which every store made so far already has. */
const CREATE_APPLIED = `CREATE TABLE IF NOT EXISTS __drizzle_migrations (
  id SERIAL PRIMARY KEY,
  hash text NOT NULL,
  created_at numeric
)`;

const appliedSchema = z.array(
  z.object({hash: z.string(), createdAt: z.number()})
);

interface Pending {
  readonly migration: MigrationMeta;
  /** Whether the store already holds what it makes, applied under another number. */
  readonly made: boolean;
}

/**
 * The migrations newer than the last one the store recorded, oldest first.
 *
 * A branch numbers its migration again when another lands before it, and the
 * file keeps its content but is given a later time. A store that applied it
 * under the earlier one holds its tables already, which its hash tells.
 */
function pendingIn(
  sqlite: Database.Database,
  migrations: readonly MigrationMeta[]
): readonly Pending[] {
  const applied = appliedSchema.parse(
    sqlite
      .prepare('SELECT hash, created_at AS createdAt FROM __drizzle_migrations')
      .all()
  );
  const last = Math.max(-Infinity, ...applied.map(row => row.createdAt));
  const hashes = new Set(applied.map(row => row.hash));
  return migrations
    .filter(migration => migration.folderMillis > last)
    .map(migration => ({migration, made: hashes.has(migration.hash)}));
}

/**
 * Brings the store up to the migrations in the folder, all of them or none.
 * One the store applied under another number is recorded and not run again:
 * Drizzle's own `migrate` compares times alone, and would run it.
 */
export function applyMigrations(
  sqlite: Database.Database,
  migrationsFolder: string
): void {
  const migrations = readMigrationFiles({migrationsFolder});
  sqlite.exec(CREATE_APPLIED);
  // Opening a store that is up to date takes no write lock.
  if (pendingIn(sqlite, migrations).length === 0) return;
  const record = sqlite.prepare(
    'INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)'
  );
  sqlite
    .transaction(() => {
      // Read again under the lock: another process may have applied them meanwhile.
      for (const {migration, made} of pendingIn(sqlite, migrations)) {
        if (!made)
          for (const statement of migration.sql) sqlite.exec(statement);
        record.run(migration.hash, migration.folderMillis);
      }
    })
    .immediate();
}
