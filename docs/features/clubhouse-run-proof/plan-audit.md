# Fuller proof on the page of a run — plan audit

## Spec coverage

| Criterion | Tasks                  | Covered? |
| --------- | ---------------------- | -------- |
| AC-1      | T-1, T-12, T-15, T-20  | yes      |
| AC-2      | T-1, T-15              | yes      |
| AC-3      | T-1, T-15              | yes      |
| AC-4      | T-2, T-16              | yes      |
| AC-5      | T-2, T-16              | yes      |
| AC-6      | T-2, T-16              | yes      |
| AC-7      | T-3, T-15              | yes      |
| AC-8      | T-3, T-15              | yes      |
| AC-9      | T-4, T-15              | yes      |
| AC-10     | T-1, T-15              | yes      |
| AC-11     | T-5, T-17              | yes      |
| AC-12     | T-17                   | yes      |
| AC-13     | T-10, T-19             | yes      |
| AC-14     | T-19, T-23             | yes      |
| AC-15     | T-10, T-12, T-13, T-19 | yes      |
| AC-16     | T-7                    | yes      |
| AC-17     | T-8, T-18              | yes      |
| AC-18     | T-8, T-18              | yes      |
| AC-19     | T-5, T-17              | yes      |
| AC-20     | T-6, T-18              | yes      |
| AC-21     | T-9, T-21              | yes      |
| AC-22     | T-9, T-21              | yes      |
| AC-23     | T-14, T-23             | yes      |
| AC-24     | T-14                   | yes      |
| AC-25     | T-14                   | yes      |
| AC-26     | T-22                   | yes      |
| AC-27     | T-9, T-13              | yes      |
| AC-28     | T-11, T-12             | yes      |
| AC-29     | T-11                   | yes      |

AC-28 and AC-29 are delivered by the route as it is, which judges the caller first; T-11 keeps the acts behind that.

## Architecture conformance

All tasks conform: each names a file listed under "Components". The two new files, `RunActs.kt` and `run_acts.tsx`, have their lines under "File placement", each naming an existing file it copies. No task writes again what the investigation lists: the plan calls `textIn`, `parseWrittenTime`, `WrittenText`, `When` and `standingOf` by what they do, and the architecture names them.

Every step of the data flow that takes something from outside names its check: the caller in step 1, the size in step 2, the form in step 3, each field in step 4, the answer in step 7. Every list has its limit: 20,000 events, 200 acts, 3 settlings, 20 paths.

## Findings

| ID  | Severity | Where               | Problem                                                                                                                             | Recommendation                                       |
| --- | -------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| F-1 | Minor    | architecture.md D-2 | The bars on the Board ask for the same answer, so a record made to hold 200 acts of the longest texts sends them there too, unseen. | Measure such an answer when the feature is verified. |
| F-2 | Minor    | architecture.md D-6 | A name such as `cli:dev` tells a reader without the background little.                                                              | Look at it on the page when verifying.               |

## Verdict

pass: every criterion has a task, and no finding is Critical or Important.
