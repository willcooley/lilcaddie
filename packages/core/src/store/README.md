# store

The state store: one SQLite file, by default `.lilcaddie/state/lilcaddie.db`.
Everything lilcaddie remembers is here, which is what lets any harness pick up
where another stopped.

| Module      | Holds                                                           |
| ----------- | --------------------------------------------------------------- |
| `schema.ts` | Every table, in Drizzle. Row types are inferred from it         |
| `store.ts`  | `openStore`: open, migrate, `write` transactions, sandbox check |
| `ledger.ts` | `appendEvent`, `queryEvents`, `verifyChain`, `EVENT_KINDS`      |
|             | `ledgerTip`, `findAnchor`: the head hash, and finding one kept  |

Migrations live in `../../drizzle` and are applied when the store is opened.
When the CLI is bundled into one file they are copied beside it, and
`store.ts` looks in both places.

## Two kinds of table

```
events        the ledger: append-only, hash-chained. The system of record.

cursors  runs  gate_results  decisions  approvals  evidence
break_glass  outputs  memories  artifacts  activity
              projections: the current state, for fast reads.

indexed_files  code_symbols  code_refs  app_profile
              caches of the working tree, not of the ledger: rebuilt
              from the files (see ../codemap and ../profile).
```

`events` is what happened. Every other table is a view of it that could, in
principle, be rebuilt from it.

## How a change is written

```
engine function
  └─ store.write(tx => {            one IMMEDIATE transaction
       appendEvent(tx, {...})         1. the event, chained to the last one
       tx.insert / tx.update ...      2. the projection it changes
     })                             both commit, or neither does
```

`appendEvent` accepts only a transaction handle, so an event cannot be written
outside one. Each event stores the hash of the one before it:

```
hash(n) = sha256(hash(n-1) + "\n" + canonical({seq, run_id, kind, actor, payload, created_at}))
```

Database triggers abort any `UPDATE` or `DELETE` on `events`. If someone edits
the file behind lilcaddie's back anyway, `verifyChain` reports the first event
whose hash no longer matches (`lilcaddie ledger verify`).

## Rules

- **Never write a projection without its event**, and never the reverse. (D8)
- **Never change the `events` table without asking.** Every hash depends on
  its shape.
- **Add an event kind to `EVENT_KINDS` first.** It is an `as const` tuple, so
  a misspelt kind is a compile error, and queries reject unknown kinds.
- **After editing `schema.ts`:** `pnpm --filter @lilcaddie/core db:generate`,
  and commit the generated migration.
- `write` callbacks are synchronous and must not call `write` again; pass `tx`
  down to helpers.

## Journal mode

DELETE, not WAL: WAL's shared-memory file does not work across a Docker
Desktop bind mount, which the sandbox needs. `LILCADDIE_JOURNAL=wal`
opts in for native-only use.
