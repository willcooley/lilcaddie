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
  design/        a site's theme, `DESIGN.md`: read, judged, and written as CSS
  memory/        scoped memory with supersession and ranked recall
  codemap/       an index of the source tree: definitions, references, imports
  architecture/  the map drawn from that index: parts, topics, advice, the project's rules
  profile/       what a session is told about the application
  activity/      the record of every tool call and command
  agent/         messages between agents, as ledger events
  device/        the page a phone or a security key approves a run on
  guard/         what the guard keeps when it does not refuse
  work/          the work queue: proposals, claims, file reservations
  hub/           the process that publishes those messages to subscribers
  a2a/           the same agents over the Agent2Agent protocol (its own entry: `@lilcaddie/core/a2a`)
  artifact/      the template language and deterministic rendering
  store/         SQLite via Drizzle: schema, migrations, the hash-chained ledger
drizzle/         generated migrations, plus one hand-written
```

Folders depend mostly one way. These pairs import each other: `codemap` and
`profile` (refreshing the map refreshes the profile, and the profile reports
the map's size), `codemap` and `memory`, `loop` and `orchestrator` (the
working tree asks git through the command runner, and the runner answers with
the working tree's git), `loop` and `standards` (the gate, and the values
both use), `loop` and `project` (the runner asks whether a person agreed
before it runs a command, and the project loads loops), `engine` and
`project` (the engine takes from it what is said of an agreement and of
files, and the project makes an engine), `activity` and `agent`, `engine` and `guard`, and `engine` and
`forward` (a run that starts, moves on or ends, or a run kept on a record of its own that is taken
in as a bundle, queues its record and the engine sends what waits, and sending
writes its events through the engine's context).

```
a2a           ← hub, agent, project
device        ← engine, project
hub           ← agent, project, activity
project       ← engine, forward, architecture, orchestrator, work, loop, standards, store, activity, agent, artifact, memory, codemap, profile, design
engine        ← project, forward, architecture, orchestrator, loop, standards, memory, codemap, profile, activity, agent, artifact, guard, work, store
guard         ← engine, store
architecture  ← codemap, profile, standards, store
work          ← store
forward       ← engine, store
orchestrator  ← loop, store
loop          ← project, orchestrator, standards, store
standards     ← loop, artifact, store
design        ← loop
memory        ← codemap, orchestrator, store
codemap       ← orchestrator, profile, memory, store
profile       ← codemap, memory, store
agent         ← activity, store
activity      ← agent, store
artifact      ← (nothing in core)
store         ← (nothing in core)
```

Each folder has its own README: what it holds, how data moves through it and
how to add to it.

Apart from those pairs, a folder may import from folders below it in this
list, never from one above. `project` is the only place that knows how to turn files on disk into
a running engine.

## The engine

`Engine` (in `engine/engine.ts`) is the public face. The work is in modules of
plain functions beside it, each taking an `EngineContext`, layered one way:

`context.ts` is the bottom layer; what each module holds, and the one way they
import each other, are in [`src/engine/README.md`](src/engine/README.md).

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
