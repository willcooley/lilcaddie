# @looprig/core

The engine: everything looprig does, with no opinion about how it is invoked.
The CLI, the MCP server and the hook adapters are thin layers over it.

Depends on `@looprig/shared` only.

## Layout

```
src/
  project/       finds a project, loads its .looprig files, assembles an engine
  engine/        runs a loop against the store (see below)
  orchestrator/  routing rules and the working-tree fingerprint
  loop/          loop definitions, gates, the bounded-autonomy policy
  memory/        scoped memory with supersession and ranked recall
  codemap/       an index of the source tree: definitions, references, imports
  activity/      the record of every tool call and command
  artifact/      the template language and deterministic rendering
  store/         SQLite via Drizzle: schema, migrations, the hash-chained ledger
drizzle/         generated migrations, plus one hand-written
```

Folders depend one way, and there are no cycles between them:

```
project       ← engine, and everything below
engine        ← orchestrator, loop, memory, codemap, activity, artifact, store
orchestrator  ← loop, store
loop          ← store
memory        ← store
codemap       ← orchestrator (git file listing), memory (types), store
activity      ← store
artifact      ← (nothing in core)
store         ← (nothing in core)
```

Each folder has its own README: what it holds, how data moves through it and
how to add to it.

A folder may import from folders below it in this list, never from one
above. `project` is the only place that knows how to turn files on disk into
a running engine.

## The engine

`Engine` (in `engine/engine.ts`) is the public face. The work is in modules of
plain functions beside it, each taking an `EngineContext`, layered one way:

```
context        shared types, input schemas, lookups      (imports no sibling)
cursor         the compare-and-swap pointer              ← context
runs           start, pause, abort, end                  ← context, cursor
run_artifacts  render and verify a run's artifacts       ← context
records        evidence, outputs, decisions, approval    ← context, runs
advance        evaluate gates, apply the policy          ← context, cursor, runs, run_artifacts
routing        the orchestrator's move between runs      ← context, cursor, runs
status         the read-only view                        ← context
```

To add an operation: write a function in the module it belongs to, then expose
it on `Engine` with one line. A function's signature is stated once; `Engine`
derives its method from it.

## Working here

```sh
pnpm --filter @looprig/core test
pnpm --filter @looprig/core db:generate   # after editing src/store/schema.ts
```

Two rules matter more here than anywhere else, and `docs/ENGINEERING.md`
explains both: every state change is one transaction that writes a ledger
event and its projection together (D8), and the `events` table is never
changed without asking.
