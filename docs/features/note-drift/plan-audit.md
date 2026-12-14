# Notes that no longer match the code — plan audit

## Spec coverage

| Criterion | Tasks                              | Covered? |
| --------- | ---------------------------------- | -------- |
| AC-1      | T-1                                | yes      |
| AC-2      | T-1                                | yes      |
| AC-3      | T-2                                | yes      |
| AC-4      | T-3                                | yes      |
| AC-5      | T-4                                | yes      |
| AC-6      | T-5                                | yes      |
| AC-7      | T-7                                | yes      |
| AC-8      | T-6                                | yes      |
| AC-9      | T-10                               | yes      |
| AC-10     | T-5                                | yes      |
| AC-11     | T-5                                | yes      |
| AC-12     | T-8                                | yes      |
| AC-13     | T-9                                | yes      |
| AC-14     | T-9, T-23                          | yes      |
| AC-15     | T-8, T-9                           | yes      |
| AC-16     | T-9                                | yes      |
| AC-17     | T-15                               | yes      |
| AC-18     | T-20                               | yes      |
| AC-19     | T-20                               | yes      |
| AC-20     | T-22                               | yes      |
| AC-21     | T-20                               | yes      |
| AC-22     | T-25                               | yes      |
| AC-23     | T-15, T-24                         | yes      |
| AC-24     | T-15, T-24                         | yes      |
| AC-25     | T-13, T-23                         | yes      |
| AC-26     | T-14, T-23                         | yes      |
| AC-27     | T-16, T-22                         | yes      |
| AC-28     | T-21                               | yes      |
| AC-29     | T-17, T-18, T-25                   | yes      |
| AC-30     | T-16, T-25                         | yes      |
| AC-31     | T-11, T-12                         | yes      |
| AC-32     | T-19, T-26, T-27, T-28, T-29, T-30 | yes      |

Every criterion has at least one task. AC-5, AC-6 and AC-7 are covered more narrowly than they are written; see F-1.

## Architecture conformance

All tasks conform. Each task of U-1 falls in `drift.ts`, `memory.ts`, `worktree.ts`, `record.ts` or the index, as the Components list has them; U-2's in `note_drift.ts` and `doctor.ts`; D-1 is T-3 to T-10, D-2 is T-10, D-3 is T-17, D-4 and D-5 are T-20 to T-25, D-6 is T-13 and T-14, D-7 is T-4, T-5 and T-7, D-8 is T-9 and T-11. The two new files are placed, each with the existing file it copies. No file is in two units.

## Findings

| ID  | Severity  | Where                                                                     | Problem                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Recommendation                                                                                                                                                                                                                                           |
| --- | --------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Important | plan.md "Review of inputs"; architecture.md D-7; spec.md AC-5, AC-6, AC-7 | The plan and the architecture apply three criteria more narrowly than the specification words them (product names are not file names; a single name needs the look of code; a dotted name needs its first part defined). The specification was not changed, because this flow forbids changing it after its phase. The reason is sound: as written, the rules report `Node.js`, `replaces` and `console.log`. But a reader of spec.md alone is told something the build will not do. | Accept, since the narrowing is recorded as a decision and is cheap to widen. The tests must hold both sides of each narrowed rule, tests.md must say which reading it tests, and the audit and the closing message must name the deviation to the owner. |
| F-2 | Minor     | architecture.md D-6; T-14                                                 | Past 20,000 mapped files the comparison with the disk is skipped and the report says the map is `current`, which it does not know.                                                                                                                                                                                                                                                                                                                                                   | In the build, do not claim it: give the report a way to say the comparison was not made, or say nothing about the map's age in that case.                                                                                                                |
| F-3 | Minor     | T-10; architecture.md D-2                                                 | `check-ignore` joins a list that is a security boundary (which git commands a caller may run). The plan says the security review reads it; nothing in the tests phase is said to.                                                                                                                                                                                                                                                                                                    | Test that the helper still refuses a command outside the list, and that `ignoredPaths` passes paths only after `--`.                                                                                                                                     |
| F-4 | Minor     | T-11, T-12; AC-31                                                         | The speed criterion is planned for the queries, and the one git start and the `stat` of each mapped file are not in its tasks. On Windows a process start can be a large part of 2 seconds.                                                                                                                                                                                                                                                                                          | Have the speed test include a git repository and a missing path, so the whole check is timed.                                                                                                                                                            |
| F-5 | Minor     | T-9, T-15, T-20 and others                                                | Several tasks serve three or four criteria or join two changes with "and" (T-9 reports both bare file names and symbols). The skill asks for one change to a task.                                                                                                                                                                                                                                                                                                                   | Leave; each is one function. Tick them only when every criterion they name is done.                                                                                                                                                                      |
| F-6 | Minor     | spec.md AC-13; T-9, T-12                                                  | A bare file name is looked for among mapped files only, so a file of a mapped extension the map does not hold (over its size limit, or past its 50,000-file limit) would be reported as gone.                                                                                                                                                                                                                                                                                        | Leave; say in the guide that a bare name is checked against the code map.                                                                                                                                                                                |
| F-7 | Minor     | T-25; architecture.md step 2                                              | If the drift check itself throws (a store that opens and then fails), doctor would end with an error and print none of its other findings.                                                                                                                                                                                                                                                                                                                                           | In the build, turn a failure of this check into one finding that says the check could not be made, as `recordFinding` does for the record.                                                                                                               |

## Verdict

pass: every criterion is planned and the tasks fit the architecture; F-1 is an accepted, recorded deviation that the tests and the audit must carry, and nothing critical is open.
