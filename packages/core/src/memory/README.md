# memory

What earlier sessions learned, kept outside any harness so the next session,
in any tool, starts with it.

`memory.ts` holds everything: the input schema, `writeMemory` and
`recallMemories`.

## Shape

A memory is one self-contained sentence with:

- a **scope**: `repo`, `loop:<name>` or `path:<glob>`
- a **kind**: fact, correction, decision, learning, preference, warning
- optional **tags**, and an optional **key**

## Writing

```
writeMemory(tx, input)
  ├─ no key   → insert a new memory
  └─ key      → find the active memory with the same scope and key,
                insert the new one, and mark the old one superseded
  one memory.written event either way
```

Nothing is deleted. A superseded memory stays in the table and in the ledger;
it just stops being recalled.

An agent's decision becomes a memory when it takes effect: at once if it was
applied autonomously, on approval if it was held, never if it was rejected.
That happens in `../engine/records.ts`.

## Recalling

```
recallMemories(conn, {query, scopes, kind, limit})
  ├─ query has words → FTS5 full-text search, ranked by BM25
  └─ otherwise       → newest first
```

Query text is treated as plain words: each is quoted before it reaches SQLite,
so `*`, `:`, `NEAR` and parentheses have no effect. An unknown scope is
refused rather than answered with "nothing", because an empty answer would
read as "nothing was learned".

`recallForPaths(conn, files)` recalls the memories attached to files by a
`path:<glob>` scope: the glob matches the file, or names a directory the file
is under. The code map shows them with a file's outline.

The status an agent sees includes the memories relevant to where it is
(`relevantMemories` in `../engine/describe.ts`): first those attached to the
files that differ from the last commit, then the repository's and its loop's.

## Changing it

The FTS5 index and its triggers are in the hand-written migration
`../../drizzle/0001_ledger_guards_and_fts.sql`, not in the Drizzle schema. A
new column that should be searchable needs both.
