# Outside detector as gate evidence — plan audit

## Spec coverage

| Criterion | Tasks                | Covered? |
| --------- | -------------------- | -------- |
| AC-1      | T-18, T-21           | yes      |
| AC-2      | T-19, T-21           | yes      |
| AC-3      | T-19, T-21           | yes      |
| AC-4      | T-19, T-21           | yes      |
| AC-5      | T-19, T-23           | yes      |
| AC-6      | T-23                 | yes      |
| AC-7      | T-19, T-21           | yes      |
| AC-8      | T-13, T-21           | yes      |
| AC-9      | T-13, T-21           | yes      |
| AC-10     | T-13, T-21           | yes      |
| AC-11     | T-4, T-21            | yes      |
| AC-12     | T-5, T-21, T-24      | yes      |
| AC-13     | T-3, T-21            | yes      |
| AC-14     | T-8, T-21            | yes      |
| AC-15     | T-8, T-21            | yes      |
| AC-16     | T-7, T-21            | yes      |
| AC-17     | T-7, T-21            | yes      |
| AC-18     | T-15, T-22           | yes      |
| AC-19     | T-14, T-22           | yes      |
| AC-20     | T-17, T-22           | yes      |
| AC-21     | T-1, T-3, T-17, T-22 | yes      |
| AC-22     | T-2, T-17, T-22      | yes      |
| AC-23     | T-18, T-22           | yes      |
| AC-24     | T-16, T-22           | yes      |
| AC-25     | T-9, T-17, T-22      | yes      |
| AC-26     | T-12, T-22           | yes      |
| AC-27     | T-17, T-22           | yes      |
| AC-28     | T-11, T-22           | yes      |
| AC-29     | T-11, T-22           | yes      |
| AC-30     | T-11, T-22           | yes      |
| AC-31     | T-14, T-22           | yes      |
| AC-32     | T-20, T-22           | yes      |
| AC-33     | T-25, T-26           | yes      |
| AC-34     | T-27, T-28, T-29     | yes      |
| AC-35     | T-23                 | yes      |
| AC-36     | T-10, T-12, T-22     | yes      |
| AC-37     | T-6, T-21, T-24      | yes      |

Every risk in impact.md has a task: a malformed report (T-1, T-3, T-22), a stale report (T-12, T-17), the report path (T-11, T-12), a finding the engine would reject (T-7, T-23), size (T-2), false blocks (T-5, T-6, T-24), path forms (T-8). The risk that the command is an agent's string needs no task: the command comes from a trusted loop file, as data-flow step 1 says.

## Architecture conformance

All tasks conform. Every file a task creates has a line under "File placement" at the same path, naming an existing file it copies. No task writes something the investigation lists as existing: `reportPath`, `couldNotStart`, `tail` and `notApplicable` are used, not rewritten. Each data-flow step where outside data arrives names its check and its limit: the loop file's options in step 2, an earlier file at the report path in step 3 (20 MB), the command's output in step 4 (64,000 characters and a time limit), the report in step 6 (20 MB, every shape checked).

## Findings

| ID  | Severity | Where                                                      | Problem                                                                                                                                                                                                         | Recommendation                                                                                                                                                |
| --- | -------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | architecture.md data flow step 2; plan.md T-13, T-14, T-16 | The architecture says `timeoutMs` and `failedExit` are checked like `level`; only T-13 names a refusal of a wrong value.                                                                                        | When building T-14 and T-16, refuse a `timeoutMs` that is not a positive number and a `failedExit` that is not a list of integers, and test both in T-22.     |
| F-2 | Minor    | spec.md AC-35; plan.md T-23                                | AC-35 is behaviour that exists today, so its only task is a test.                                                                                                                                               | Keep it: the test holds the behaviour for the new gate. Its test will pass before the build; say so in tests.md.                                              |
| F-3 | Minor    | plan.md T-12; investigation.md                             | `tests-run.mjs` deletes and rewrites its report without calling `context.wrote`, and the plan says the new gate calls it. Whether a report file that changes while gates run spoils a pass was not established. | In the build, read how the engine uses `wrote` and do what makes a pass hold when the detector rewrites its report; a hand-made test context must provide it. |
| F-4 | Minor    | spec.md AC-34; plan.md T-27, T-29                          | The how-to is written twice, in `docs/GUIDE.md` and in the guide's source, so the two can drift.                                                                                                                | Accepted: every section of the guide exists in both today.                                                                                                    |

## Verdict

pass: every criterion has a task, the tasks fit the architecture, and the four findings are Minor.
