# Edit-time checks — plan audit

## Spec coverage

| Criterion | Tasks                          | Covered? |
| --------- | ------------------------------ | -------- |
| AC-1      | T-1, T-3, T-4, T-8, T-10, T-16 | yes      |
| AC-2      | T-5, T-11                      | yes      |
| AC-3      | T-5, T-11                      | yes      |
| AC-4      | T-15                           | yes      |
| AC-5      | T-15                           | yes      |
| AC-6      | T-15                           | yes      |
| AC-7      | T-13                           | yes      |
| AC-8      | T-15                           | yes      |
| AC-9      | T-4                            | yes      |
| AC-10     | T-9                            | yes      |
| AC-11     | T-9                            | yes      |
| AC-12     | T-6                            | yes      |
| AC-13     | T-14                           | yes      |
| AC-14     | T-7                            | yes      |
| AC-15     | T-12                           | yes      |
| AC-16     | T-2                            | yes      |
| AC-17     | T-10                           | yes      |
| AC-18     | T-11                           | yes      |

## Architecture conformance

All tasks conform. Every component in `architecture.md` is owned by one unit, and the three new files (`quick_checks.ts`, `quick_checks.test.ts`, `hooks_quick.test.ts`) each have a line under "File placement" naming the file they copy. No task rewrites anything "Relevant code" lists as existing: T-9 to T-13 call `targetPaths`, `READ_TOOLS`, `openProject`, `addContext`, `truncate` and `logActivity` by name, and T-3 moves `grepGate`'s matching instead of writing it again. Every step of "Data flow" that takes outside data names where it is checked (`parsePayload`, `targetPaths`), and the step that reads files names its limits (50 files, `MAX_FILE_READ_BYTES`, `MAX_REPORTED`, 5 seconds).

## Findings

| ID  | Severity | Where                    | Problem                                                                                                                                             | Recommendation                                                                                                    |
| --- | -------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | `plan.md` T-15           | The task is a constraint ("call nothing that records gate results"), not a change, so it can only be ticked by the tests for AC-4 to AC-6 and AC-8. | Tick it when those tests pass; the tests phase must assert attempts, evaluations and position before and after.   |
| F-2 | Minor    | `impact.md`, first table | It notes the viewer's guide pages may need the same passage as `docs/GUIDE.md`; no task covers them.                                                | During the build, search `packages/viewer/src/docs` for the gate table; if it lists gate keys, record a decision. |
| F-3 | Minor    | `spec.md` AC-12          | The check is synchronous, so "stop waiting" can only happen between files; one very slow file read would overrun.                                   | Accept: each file is capped at `MAX_FILE_READ_BYTES`, so one read is bounded.                                     |

## Verdict

pass: every criterion has a task, the plan fits the architecture, and the three findings are minor.
