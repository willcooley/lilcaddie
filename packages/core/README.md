# @lilcaddie/core

The engine: everything lilcaddie does, with no opinion about how it is invoked.
The CLI, the MCP server and the hook adapters are thin layers over it.

Of this repository's packages, it depends on `@lilcaddie/shared`, and on
`@lilcaddie/standards` for the rule library, which is data.

## Layout

```
src/
  project/       finds a project, loads its .lilcaddie files, assembles an engine
  engine/        runs a loop against the store (see below)
  forward/       the record of a run sent to a Clubhouse server
  orchestrator/  routing rules and the working-tree fingerprint
  loop/          loop definitions, gates, the bounded-autonomy policy, the command runner
  standards/     the `standards` gate: rule packs resolved, checked and signed off
  memory/        scoped memory with supersession and ranked recall
  codemap/       an index of the source tree: definitions, references, imports
  profile/       what a session is told about the application
  activity/      the record of every tool call and command
  agent/         messages between agents, as ledger events
  hub/           the process that publishes those messages to subscribers
  a2a/           the same agents over the Agent2Agent protocol (its own entry: `@lilcaddie/core/a2a`)
  artifact/      the template language and deterministic rendering
  store/         SQLite via Drizzle: schema, migrations, the hash-chained ledger
drizzle/         generated migrations, plus one hand-written
```

Folders depend one way, with three exceptions: `codemap` and `profile` import
each other (refreshing the map refreshes the profile, and the profile reports
the map's size), and so do `loop` and `orchestrator` (the working tree asks
git through the command runner, and the runner answers with the working
tree's git), and `engine` and `forward` (a run that ends, or a run kept on a
record of its own that is taken in as a bundle, queues its record and the
engine sends what waits, and sending writes its events through the engine's
context). `standards` takes only types from `loop`,
which runs its gate.

```
a2a           ← hub, agent, project
hub           ← agent, project
project       ← engine, agent, and everything below
engine        ← forward, orchestrator, loop, standards, memory, codemap, profile, activity, artifact, store
forward       ← engine, store
orchestrator  ← loop, store
loop          ← orchestrator (git, for the runner), standards, store
standards     ← loop (types only), artifact, store
memory        ← store
codemap       ← orchestrator (git file listing), memory (types), profile, store
profile       ← codemap, memory, store
agent         ← activity, store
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
context        shared types, input schemas, lookups      ← signing (types only)
signing        signatures, keys, approvers               ← context
cursor         the compare-and-swap pointer              ← context
invariants     protected files, break-glass              ← context, signing
observe        evidence lilcaddie runs itself              ← context
runs           start, pause, abort, end                  ← context, cursor, invariants, signing
run_artifacts  render and verify a run's artifacts       ← context
records        evidence, outputs, decisions, approval    ← context, runs, signing, learning
advance        evaluate gates, apply the policy          ← context, cursor, invariants, learning, observe, runs, run_artifacts
routing        the orchestrator's move between runs      ← context, cursor, runs
status         the read-only view                        ← context, invariants
conformance    checks the record backs its claims        ← context, run_artifacts, signing
history        runs and gate results, across runs        (imports no sibling)
describe       the status as text                        ← engine, track_record
exposure       what a status showed an agent             ← context, engine (types only)
learning       a lesson drafted from gate results        ← context
tuning         how phases came out, across runs          ← learning
track_record   memories ordered by that record           ← tuning (types only)
```

To add an operation: write a function in the module it belongs to, then expose
it on `Engine` with one line. A function's signature is stated once; `Engine`
derives its method from it.

## Working here

```sh
pnpm --filter @lilcaddie/core test
pnpm --filter @lilcaddie/core db:generate   # after editing src/store/schema.ts
```

Two rules matter more here than anywhere else, and `docs/ENGINEERING.md`
explains both: every state change is one transaction that writes a ledger
event and its projection together (D8), and the `events` table is never
changed without asking.
