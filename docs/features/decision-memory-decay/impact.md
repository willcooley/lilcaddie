# A run's decisions stop crowding later runs — impact

## Files and modules touched

| File or module                                                                                                             | New, changed or removed                                                                                   | What depends on it                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `packages/core/src/project/project.ts`                                                                                     | changed: a `memory.decisionRuns` setting in `configSchema`, carried on `Project` and passed to the engine | every `loadProject` and `openProject` caller; `lilcaddie schema`                                       |
| `packages/core/src/project/project.test.ts`                                                                                | changed: the setting accepted, defaulted, rejected                                                        | nothing                                                                                                |
| `packages/core/src/engine/context.ts`                                                                                      | changed: the setting in `EngineContext` and `EngineOptions`                                               | the engine and everything that builds one in a test                                                    |
| `packages/core/src/memory/decay.ts`                                                                                        | new: which decision memories are still shown to a run                                                     | the engine                                                                                             |
| `packages/core/src/memory/decay.test.ts`                                                                                   | new                                                                                                       | nothing                                                                                                |
| `packages/core/src/memory/README.md`                                                                                       | changed: the rule                                                                                         | readers                                                                                                |
| `packages/core/src/engine/engine.ts`                                                                                       | changed: one method that applies the rule with the engine's store and setting                             | `describe.ts`, `briefing.ts`                                                                           |
| `packages/core/src/engine/describe.ts`                                                                                     | changed: `relevantMemories` leaves faded decisions out; the status says how many                          | the hooks, the command line's status and its JSON, the MCP server's `loop_status`, the exposure record |
| `packages/core/src/engine/briefing.ts`                                                                                     | changed: the briefing leaves the same ones out                                                            | the prompt hook                                                                                        |
| `packages/core/src/engine/describe.test.ts`, `packages/core/src/engine/briefing.test.ts`                                   | changed or new: tests of what is shown                                                                    | nothing                                                                                                |
| `packages/core/src/index.ts`                                                                                               | changed: exports                                                                                          | packages that import `@lilcaddie/core`                                                                 |
| `docs/GUIDE.md`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` | changed: the setting, the rule, what was and was not measured                                             | the web page; `lilcaddie ask`                                                                          |

## Behaviour that changes

**This changes what agents are shown by default.** From the first status
after the change, in every repository, a decision recorded in a run is no
longer shown unasked once more than three runs of that loop have started
since. Until now it was shown for good. A person who wants today's behaviour
sets `"memory": {"decisionRuns": "always"}`.

Everything else an agent sees is the same: memories of other kinds, the
order among those shown, searching and listing. A status that leaves
decisions out gains one line saying how many and how to search for them.
`lilcaddie status --json` gains a field for that count.

What `lilcaddie tune report` counts changes with it: a decision that is no
longer shown stops gathering exposures.

## Risks

| Risk                                                                   | Likelihood | Effect                                                                 | How it will be caught                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A decision that still mattered stops being shown                       | medium     | an agent repeats a question or chooses differently from an earlier run | it is still found by `memory_recall`; the status says decisions were left out and how to search (AC-15); a person keeps a lasting one as a fact with the command that exists; the number is a setting |
| The default surprises an owner who relied on old decisions being shown | medium     | a change in agents' behaviour with no change of theirs                 | it is the owner's decision, recorded as one that waits for them; the guide and the roadmap say it; one setting restores it                                                                            |
| The count of later runs is slow on a long record                       | low        | every status and hook call is slower                                   | one query bounded at 200 rows over an indexed table (AC-16); a test with 201 runs                                                                                                                     |
| A memory left out is still recorded as shown                           | low        | the tuning report misattributes outcomes                               | `relevantMemories` is the one place both the status and the exposure read; a test that the exposure of a status does not name a faded decision                                                        |
| Memories of other kinds are disturbed                                  | low        | a lesson or warning disappears or moves                                | AC-8: tests that a status with no decisions is byte for byte what it was, and that non-decisions keep their order                                                                                     |
| The rule and the reordering by track record interfere                  | low        | a wrong order                                                          | the filter runs before `rankByTrackRecord` sees a list; `learning.test.ts` unchanged                                                                                                                  |

## Data and migrations

- **One new setting**, `memory.decisionRuns`, in `.lilcaddie/config.json`: a whole number from 0 to 50, or `"always"`. The file is covered by `lilcaddie trust`.
- No table, no column, no event kind. Nothing is written: the rule reads `source_run` and `created_at`, which every memory already has, and `runs`.

## Rollback

Set `"memory": {"decisionRuns": "always"}` and every decision is shown as
before, from the next status. To take the feature out, revert the code;
nothing was stored, so nothing is left behind.
