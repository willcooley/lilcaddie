# A piece of work names where it came from — research

## Question

How is "one issue is named by at most one piece" best held in a SQLite
table whose existing rows, and every local piece from now on, name no
issue at all?

No package is in question: this is a rule on a table the repository
already owns, written with Drizzle, which it already uses. The options
are ways of writing the rule.

## Options

- **OPT-1** Check in the code only. Inside the transaction that adds a
  piece, look for a piece with the same issue name and refuse if there is
  one. No index. No new dependency.
- **OPT-2** A plain unique index on the nullable issue-name column, plus
  the check of OPT-1 for the message. SQLite counts every NULL as
  different from every other, so any number of local pieces, whose issue
  name is NULL, are allowed. No new dependency.
- **OPT-3** A partial unique index, `WHERE external IS NOT NULL`, plus
  the check of OPT-1 for the message. No new dependency.

## Comparison

| Option | Weekly downloads | Stars | Last release | Licence | Fits our code?                                                                                                                                                                                         | Cost of leaving later            |
| ------ | ---------------- | ----- | ------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| OPT-1  | n/a              | n/a   | n/a          | n/a     | yes, but the rule then lives only in one function: a later writer that inserts another way is not held to it, and conformance could not lean on the table                                              | none                             |
| OPT-2  | n/a              | n/a   | n/a          | n/a     | yes: `uniqueIndex` is already imported and used in `schema.ts`; the column is added by `ALTER TABLE … ADD` without a constraint and the index by a separate `CREATE UNIQUE INDEX`, which SQLite allows | low: drop one index, a migration |
| OPT-3  | n/a              | n/a   | n/a          | n/a     | yes in SQLite; whether `drizzle-kit generate` at the version here writes the `WHERE` for SQLite was not established                                                                                    | low: drop one index, a migration |

What the pages say, in my words:

- SQLite's `ALTER TABLE … ADD COLUMN` cannot add a column that carries a
  `UNIQUE` or `PRIMARY KEY` constraint, and a `NOT NULL` column must come
  with a default that is not NULL. So `source` needs a default, and
  uniqueness of the issue name must be an index made separately, not a
  constraint on the new column.
- For a unique index, SQLite treats each NULL as different from every
  other NULL, the same reading PostgreSQL, MySQL and Oracle take. A plain
  unique index on a nullable column therefore already allows many rows
  with no issue name.
- SQLite supports partial indexes, and a partial index may be unique, in
  which case uniqueness is held only among the rows its `WHERE` admits.
  For this rule that gives the same result as OPT-2; it only keeps the
  NULL rows out of the index.
- Drizzle's documentation shows `uniqueIndex` in a table's third
  argument, and a `.where()` on an index. I could not confirm from an
  official page that the SQLite generator writes the `WHERE` clause.

What I could not find out: what `drizzle-kit generate` 0.31 writes for a
SQLite index with `.where()`, and whether it asks a question when a
unique index is added to a table that has rows. Running it in the build
phase shows both.

## Recommendation

OPT-2, because it puts the rule in the table, where a second writer and a
race between two transactions are both held to it, and it uses only what
`schema.ts` already uses and what SQLite documents plainly. The check in
the code stays, as in OPT-1, because a refusal must name the piece that
has the issue and a constraint error cannot say that (D6). OPT-3 gives
the same behaviour with one more thing that is not confirmed.

What would change this recommendation: a need to forbid something a plain
unique index cannot say, such as one piece an issue only while the piece
is not dropped. That is a partial index, and OPT-3.

## Sources

- https://www.sqlite.org/lang_altertable.html — what `ADD COLUMN` may not
  carry: `UNIQUE`, `PRIMARY KEY`, and `NOT NULL` without a default. Read
  on 2026-12-13.
- https://www.sqlite.org/lang_createindex.html — every NULL counts as
  different in a unique index. Read on 2026-12-13.
- https://sqlite.org/partialindex.html — partial indexes, and a unique
  partial index holding uniqueness over a subset of rows. Read on
  2026-12-13.
- https://orm.drizzle.team/docs/indexes-constraints — `uniqueIndex` and
  `.where()` on an index in Drizzle. Read on 2026-12-13, through a search
  result's summary; the page itself was not opened in full.
