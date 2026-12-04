# The driver recovers from a stalled or failed round — plan audit

## Spec coverage

| Criterion | Tasks                                | Covered? |
| --------- | ------------------------------------ | -------- |
| AC-1      | T-4, T-15, T-27                      | yes      |
| AC-2      | T-5, T-15                            | yes      |
| AC-3      | T-5, T-15                            | yes      |
| AC-4      | T-5, T-15                            | yes      |
| AC-5      | T-5, T-15                            | yes      |
| AC-6      | T-1, T-3, T-7, T-8, T-15, T-17, T-24 | yes      |
| AC-7      | T-1, T-2, T-3, T-9, T-17, T-18       | yes      |
| AC-8      | T-7, T-15                            | yes      |
| AC-9      | T-6, T-15, T-19, T-22                | yes      |
| AC-10     | T-6, T-15, T-22                      | yes      |
| AC-11     | T-10, T-15, T-16, T-24, T-28         | yes      |
| AC-12     | T-11, T-15                           | yes      |
| AC-13     | T-10, T-15                           | yes      |
| AC-14     | T-12, T-15                           | yes      |
| AC-15     | T-10, T-15                           | yes      |
| AC-16     | T-10, T-15                           | yes      |
| AC-17     | T-6, T-15, T-19, T-22                | yes      |
| AC-18     | T-13, T-15                           | yes      |
| AC-19     | T-13, T-15                           | yes      |
| AC-20     | T-14, T-15, T-21                     | yes      |
| AC-21     | T-14, T-15, T-21, T-22               | yes      |
| AC-22     | T-14, T-15, T-21, T-22               | yes      |
| AC-23     | T-20, T-22, T-23, T-25, T-26         | yes      |

Every risk in impact.md has a task: the change to `execCommandHere` (T-1 to
T-3, with the existing tests unchanged), processes left running (T-3, T-18),
a working harness stopped (T-6, T-24), cost (T-13, T-21), a watch left
running (T-9, T-15), retries with the old wait (T-15), other harnesses
(T-28).

## Architecture conformance

All tasks conform. The architecture adds no file and the plan creates none.
Each field the architecture adds to an exported type has a task that names
its users (T-7, T-14). No task writes again what the investigation lists as
existing: T-1 reuses `killProcessTree`, T-6 follows `driveWaits`, T-11
waits through `options.sleep`, T-19 reads with `whole`.

Edges: both options name where they are checked (data flow step 1); the one
read made while a round runs is one row per wake (step 3); the loop's bound
is stated (step 8).

## Findings

| ID  | Severity | Where                                           | Problem                                                                                                                                         | Recommendation                                                                                               |
| --- | -------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| F-1 | Minor    | architecture.md "Data flow" step 3, plan.md T-8 | The architecture gives the watch's interval (15 seconds, or the stall time if shorter); the task does not, and a test needs a much shorter one. | Build the interval as an option a test may set, as `sleep` is, with the architecture's value as its default. |
| F-2 | Minor    | spec.md AC-23, plan.md T-20, T-22               | The criterion is proved by the arguments built for the sandbox, not by a sandbox run.                                                           | Say so in the tests document, and try it in the verification phase.                                          |
| F-3 | Minor    | plan.md T-15                                    | One task carries the tests of twenty-one criteria.                                                                                              | Leave: it is one file; the tests document lists each test against its criterion.                             |

## Verdict

pass: every criterion has tasks, the plan and the architecture agree, and the three findings are minor notes for the build.
