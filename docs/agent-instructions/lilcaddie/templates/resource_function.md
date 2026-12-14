# Template: a function that takes a resource

- **Applies to:** a file handle, a database, a child process, a lock, a
  lease.
- **Rules:** R-18, R-19, R-22.
- **Taken from:** `openStore` in `packages/core/src/store/store.ts`,
  shortened; `docs/ENGINEERING.md` D2 explains each step.

```ts
export function openStore(file: string, journal?: string): Store {
  const mode = parseJournal(journal ?? readEnv(ENV.journal)); // 1. validate first
  // …
  let sqlite: Database.Database;
  try {
    sqlite = new Database(file, {timeout: 5_000}); // 2. acquire, bounded
  } catch (error) {
    throw new LilCaddieError(
      `Could not open the state store at ${file}: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: `Check that the path is a file this user may create and write, or point ${ENV.db} at one.`,
        cause: error,
      }
    );
  }
  let db: Db;
  try {
    sqlite.pragma(`journal_mode = ${JOURNAL_PRAGMA[mode]}`); // 3. one guard, no gaps
    // …
    migrate(db, {migrationsFolder});
  } catch (error) {
    sqlite.close(); // 4. release, then rethrow with the cause
    if (error instanceof LilCaddieError) throw error;
    throw new LilCaddieError(
      `Could not open the state store at ${file}: ${errorChain(error)}`,
      {code: 'E_SCHEMA', hint: '…', cause: error}
    );
  }
  // …
}
```

The numbered comments are for this template only; the source has none.

What to keep when you change it:

1. Validate every input before the resource exists. Throwing there leaks
   nothing.
2. Acquire it, with a timeout.
3. Put everything between the acquisition and the hand-off inside one `try`.
4. In `catch`, release, then rethrow a `LilCaddieError` with a `code`, a
   `hint` and the `cause`.

And write the test that makes step 3 fail: it is the only thing that catches
a leak (`'releases the file handle when setup fails after the open'` in
`packages/core/src/store/store.test.ts`).
