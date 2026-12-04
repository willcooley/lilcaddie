# A run's decisions stop crowding later runs — investigation

## How it works today

A decision becomes a memory in `rememberDecision`
(`packages/core/src/engine/records.ts`): its question, what was chosen and
why are joined into one sentence and written with `writeMemory` as kind
`decision`, in the scope `loop:<the run's loop>` (or `repo` with no run),
with `sourceRun` set to the run. That happens at once for a decision that
takes effect by itself, on approval for one that was held, and never for one
that was rejected (`packages/core/src/memory/README.md`).

The `memories` table (`packages/core/src/store/schema.ts`) has `kind`,
`scope`, `source_run` and `created_at` among its columns. `Memory`
(`packages/core/src/memory/memory.ts`) carries `sourceRun` and `createdAt`.

What a status shows is chosen by `relevantMemories` in
`packages/core/src/engine/describe.ts`. It builds three lists in order:
memories attached to the files that differ from the last commit
(`recallForChangedFiles`, four at most); memories matching the run's goal
and the phase's instructions by text, in the scopes `repo` and
`loop:<loop>`; and the newest memories in those scopes. The second and third
are each moved a few places by `rankByTrackRecord`
(`packages/core/src/engine/track_record.ts`). It then takes memories from
the lists in that order until it has `MAX_CONTEXT_MEMORIES`, skipping the
application's own notes (`isAppNote`). Nothing looks at a memory's kind or
at which run it came from. `memoryLines` prints them under a heading.

A prompt's briefing (`promptBriefing` in
`packages/core/src/engine/briefing.ts`) chooses memories the same way from
two lists (attached to the files of the names in the prompt; matching those
names by text), skipping app notes and those the session was already shown.

`relevantMemories` is called by the hooks (`packages/harness/src/hooks.ts`,
for session start and stop), by the command line's status
(`apps/cli/src/command.ts`, which also records the exposure) and by its JSON
form (`apps/cli/src/json.ts`). The MCP server's `loop_status` goes through
`describeStatus` in the same file.

Searching (`recallMemories`, `engine.recall`, the `memory_recall` tool,
`lilcaddie memory recall`) and listing (`engine.listMemories`,
`lilcaddie memory list`) are separate paths that `relevantMemories` does not
touch.

The `runs` table has `loop` and `started_at`, with an index on status and
start time. `engine.runs(limit)` returns recent runs.

## Relevant code

- `packages/core/src/engine/describe.ts` — `relevantMemories`, `memoryLines`, `MAX_CONTEXT_MEMORIES`: where a status's memories are chosen and printed.
- `packages/core/src/engine/briefing.ts` — `promptBriefing`: the second place memories are chosen.
- `packages/core/src/engine/records.ts` — `rememberDecision`: where a decision memory is made, with its run.
- `packages/core/src/memory/memory.ts` — `Memory`, `recallMemories`, `writeMemory`: the type and the reads to leave alone.
- `packages/core/src/memory/README.md` — says how memories are chosen; must stay true.
- `packages/core/src/engine/track_record.ts` — `rankByTrackRecord`: the existing reordering, which must keep working on what is left.
- `packages/core/src/engine/engine.ts` — `recall`, `trackRecord`, `runs`: what `relevantMemories` calls; where a new read is added.
- `packages/core/src/engine/context.ts` — `EngineContext`, `EngineOptions`: how a project setting reaches the engine (`maxClaimed` is the example).
- `packages/core/src/project/project.ts` — `configSchema`, `Project`, `openProject`: where a setting is declared and passed on.
- `packages/core/src/store/schema.ts` — `runs`, `memories`.
- `packages/core/src/engine/briefing.test.ts`, `packages/core/src/engine/learning.test.ts`, `packages/core/src/engine/engine_records.test.ts` — how memories shown and ranked are tested: a real store, runs started, memories written.
- `packages/core/src/engine/tuning.ts` and `exposure.ts` — what was shown is recorded and reported; they read what `relevantMemories` returns.
- `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `packages/viewer/src/docs/sections/*.ts` — where memory and the settings are described.

## Constraints

- (a) Source is grouped by the part of the product it serves: `packages/core/src/memory/memory.ts`, `packages/core/src/engine/describe.ts`.
- (b) A test sits beside its code: `packages/core/src/engine/briefing.test.ts`, `packages/core/src/memory/memory.test.ts`.
- (c) Lower case with underscores, tests end `.test.ts`: `track_record.ts`, `engine_records.test.ts`.
- (d) Shared code lives in `packages/shared/src`; `core` exports through `packages/core/src/index.ts`.
- (e) `core` imports `shared` only; within `core`, `engine` imports `memory` and `store`, and `memory` does not import `engine`.
- Every list has a limit and every query is bounded (rule D10); SQL is written with the query builder (rule D11).
- A setting is parsed by `configSchema`, a strict object: an unknown key is rejected, and a closed set is an `as const` tuple (rules D1, G4).
- A status is made on every hook call and every `lilcaddie status`: what is added must be one cheap query.
- The exposure record names the memories shown; a memory left out must not be recorded as shown.
- No change to the `events` table and none needed: nothing is written.

## Unknowns

- Whether three later runs is the right number: there is one measurement, four runs of one loop in a throwaway repository (`docs/ROADMAP.md` §4).
- Whether the owner wants this on by default at all. The roadmap says of the present behaviour "This is as designed … whether it should be is the owner's to decide". The architecture records it as a decision for them.
- How often a decision from an earlier run helped: one of six did in the one trial. Nothing measures it.
- `isAppNote`, `shownBefore` and the bodies of `track_record.ts` beyond `rankByTrackRecord` were not opened.
