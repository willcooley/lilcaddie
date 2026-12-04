# A run's decisions stop crowding later runs — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. The rule needs only what a memory and a run already carry; the two places memories are chosen are `relevantMemories` and `promptBriefing`; searching and listing are separate paths that stay untouched (AC-11, AC-12). No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or a task below. No conflicts.
- research.md against investigation.md: the recommended option (OPT-1, decay by later runs, with a setting) fits: one filter before the existing ranking. No conflicts.
- Names: "decision memory", "shown" and "later" as the spec defines them; the setting is `memory.decisionRuns`.
- Unknowns carried forward: (1) whether the owner wants this on by default: the architecture records it as a decision that waits for them, and T-1's default is the one line to change if they do not; (2) whether three is right: one measurement; a setting; (3) how often an old decision helps: not measured, said in the documents.
- Revision after the plan audit: F-1, the count of decisions left out is returned by a new `shownMemories` beside `relevantMemories` and passed to `describeStatus` by each caller that prints a status, in a unit of their own (U-4), and `lilcaddie status --json` gains the field; F-2, the one query reads the newest 200 runs of every loop and the count is made per loop from those rows; F-3, the tasks that were tests are gone, and AC-11 and AC-12 belong to the task that leaves the reads alone; F-4 is for the tests phase.
- After the code review: R-1, R-2 and R-3 have a task each (T-25, T-26, T-27); R-4 is left for the verification phase, which tries the feature through the command line on a throwaway repository, so that the roadmap's row says what was done. No finding concerns a test, and none was changed.

## Approach

The setting (U-1) and the rule (U-2) depend on nothing and can be built at
the same time: the rule takes the number as an argument. Applying it where
memories are chosen (U-3) needs both. The callers that print a status (U-4)
need U-3. The documents (U-5) come last.

## Work units

### U-1 The setting

Files: `packages/core/src/project/project.ts`, `packages/core/src/engine/context.ts`
Depends on: none

- [x] T-1 [AC-4] [AC-5] [AC-6] Add `memory: {decisionRuns}` to `configSchema`, a whole number from 0 to 50 or `"always"`, defaulting to 3 (`packages/core/src/project/project.ts`)
- [x] T-2 [AC-7] Name what is accepted in the error for any other value (`packages/core/src/project/project.ts`)
- [x] T-3 [AC-4] Carry it on `Project` and from `openProject` into the engine's options, as `maxClaimed` is carried (`packages/core/src/project/project.ts`)
- [x] T-4 [AC-4] Add `decisionRuns` to `EngineOptions` and `EngineContext` (`packages/core/src/engine/context.ts`)

### U-2 The rule

Files: `packages/core/src/memory/decay.ts`, `packages/core/src/memory/README.md`
Depends on: none

- [x] T-5 [AC-1] [AC-2] [AC-3] [AC-5] [AC-6] Add `stillShown`, splitting a list of memories into those kept, in their order, and the decision memories faded for a run, given the store, the run's id and the number (`packages/core/src/memory/decay.ts`)
- [x] T-6 [AC-8] [AC-9] Keep every memory that is not of kind `decision` or has no `sourceRun` (`packages/core/src/memory/decay.ts`)
- [x] T-7 [AC-14] [AC-16] Read the start time and loop of the newest 200 runs with one query, once for a call, and count per memory the rows of the loop its scope names that started after it was written (`packages/core/src/memory/decay.ts`)
- [x] T-8 [AC-3] Describe the rule in the folder's README (`packages/core/src/memory/README.md`)
- [x] T-27 [R-3] Do not export `MAX_RUNS_COUNTED` (`packages/core/src/memory/decay.ts`)

### U-3 Where memories are chosen

Files: `packages/core/src/engine/engine.ts`, `packages/core/src/engine/describe.ts`, `packages/core/src/engine/briefing.ts`, `packages/core/src/index.ts`
Depends on: U-1, U-2

- [x] T-9 [AC-4] Fill `decisionRuns` in the engine's context from its options, 3 when none is given (`packages/core/src/engine/engine.ts`)
- [x] T-10 [AC-3] Add `Engine.stillShown`, calling the rule with the engine's store and its setting (`packages/core/src/engine/engine.ts`)
- [x] T-11 [AC-3] [AC-13] Add `shownMemories`, which builds the candidate lists `relevantMemories` builds today, passes them through `engine.stillShown` before they are ranked, and returns the memories chosen with the number of distinct decisions set aside (`packages/core/src/engine/describe.ts`)
- [x] T-12 [AC-1] [AC-2] [AC-11] [AC-12] Make `relevantMemories` return the memories of `shownMemories`, its signature unchanged, so that its callers (the exposure record, the tests, the hooks) need no change; `recall` and `listMemories` are not touched (`packages/core/src/engine/describe.ts`)
- [x] T-13 [AC-15] Give `describeStatus` a last argument, the number left out, 0 by default; when it is more than 0 add one line under the memories saying how many decisions from earlier runs are no longer shown and that `memory_recall` finds them (`packages/core/src/engine/describe.ts`)
- [x] T-14 [AC-10] In `promptBriefing`, pass its list through `engine.stillShown` (`packages/core/src/engine/briefing.ts`)
- [x] T-15 [AC-3] Export the rule's types (`packages/core/src/index.ts`)
- [x] T-25 [R-1] Pass every candidate of a status through `engine.stillShown` in one call, and every candidate of a briefing in one call; in `Engine.stillShown` read the runs only when a decision from another run is among the memories (`packages/core/src/engine/describe.ts`, `packages/core/src/engine/briefing.ts`, `packages/core/src/engine/engine.ts`)

### U-4 The callers that print a status

Files: `apps/cli/src/command.ts`, `apps/cli/src/json.ts`, `apps/mcp/src/server.ts`, `packages/harness/src/hooks.ts`
Depends on: U-3

- [x] T-16 [AC-15] In `printStatus`, call `shownMemories` and pass its number to `describeStatus` (`apps/cli/src/command.ts`)
- [x] T-17 [AC-15] In the status document, add `decisionsNotShown`, the number from `shownMemories` (`apps/cli/src/json.ts`)
- [x] T-18 [AC-15] In the MCP server's `status`, call `shownMemories` and pass its number to `describeStatus` (`apps/mcp/src/server.ts`)
- [x] T-19 [AC-15] In the hooks' `statusText` and `sessionStart`, call `shownMemories` and pass its number to `describeStatus` (`packages/harness/src/hooks.ts`)
- [x] T-26 [R-2] Take `faded === 0` out of the condition under which a session start says nothing (`packages/harness/src/hooks.ts`)

### U-5 The documents

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`
Depends on: U-4

- [x] T-20 [AC-3] [AC-6] Describe the rule and the setting in the guide, with how to keep a decision for good (`docs/GUIDE.md`)
- [x] T-21 [AC-6] Add the setting to the viewer's how-to (`packages/viewer/src/docs/sections/howto.ts`)
- [x] T-22 [AC-6] Regenerate the web guide (`site/docs.html`)
- [x] T-23 [AC-3] Describe the rule in the design (`docs/ARCHITECTURE.md`)
- [x] T-24 [AC-4] Record what is built and that the number rests on one measurement (`docs/ROADMAP.md`)
