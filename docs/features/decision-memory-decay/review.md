# Decisions fade from later runs — code review

## Scope

The whole uncommitted change on `idea/decision-memory-decay` against
`31a89b2`: `packages/core/src/memory/decay.ts` (new), `project.ts`,
`context.ts`, `engine.ts`, `describe.ts`, `briefing.ts`, `index.ts`, the
four callers that print a status (`apps/cli/src/command.ts`,
`apps/cli/src/json.ts`, `apps/mcp/src/server.ts`,
`packages/harness/src/hooks.ts`), the seven test files and the documents.
Read line by line against `spec.md`, `plan.md` and `architecture.md`.

This is the second visit. The first found three Important findings (R-1
to R-3) and one Minor (R-4), and returned the work. The whole diff was read
again, with what changed since: `Engine.stillShown` now reads the runs only
when a decision from another run is among the memories, and a status and a
briefing each call it once with all their candidates (R-1, closed);
`faded === 0` is gone from the session start (R-2, closed);
`MAX_RUNS_COUNTED` is no longer exported (R-3, closed). `pnpm verify` exits
0 with 2,494 tests. The table holds what is still open.

## Findings

| ID  | Severity | Where                 | Problem                                                                                                                                              | Recommendation                                                                  |
| --- | -------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| R-4 | Minor    | `docs/ROADMAP.md:717` | The row says the feature was tried "through the command line on a throwaway repository". At the time of this review it has been tried in tests only. | The verification phase tries it so, or the row is changed to say what was done. |

## Verdict

approve: no Critical or Important finding is open; R-4 is Minor and is answered by the verification phase.
