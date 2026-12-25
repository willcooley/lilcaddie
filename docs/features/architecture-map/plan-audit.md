# Architecture map — plan audit

The second audit, by the session that wrote the plan, not by a separate reader.
The first found F-1 to F-7 and sent the work back to planning.

## Spec coverage

| Criterion | Tasks                                          | Covered? |
| --------- | ---------------------------------------------- | -------- |
| AC-1      | T-1, T-3, T-44, T-50                           | yes      |
| AC-2      | T-1, T-3                                       | yes      |
| AC-3      | T-4, T-41, T-42, T-45                          | yes      |
| AC-4      | T-4, T-45                                      | yes      |
| AC-5      | T-3, T-5, T-49                                 | yes      |
| AC-6      | T-3, T-5, T-49                                 | yes      |
| AC-7      | T-5, T-23, T-49                                | yes      |
| AC-8      | T-5, T-45                                      | yes      |
| AC-9      | T-5, T-49                                      | yes      |
| AC-10     | T-49                                           | yes      |
| AC-11     | T-1, T-43                                      | yes      |
| AC-12     | T-5, T-42                                      | yes      |
| AC-13     | T-5, T-49                                      | yes      |
| AC-14     | T-5, T-49                                      | yes      |
| AC-15     | T-45                                           | yes      |
| AC-16     | T-49                                           | yes      |
| AC-17     | T-4, T-46                                      | yes      |
| AC-18     | T-19, T-21, T-23, T-46                         | yes      |
| AC-19     | T-23, T-46                                     | yes      |
| AC-20     | T-23, T-33, T-46, T-52, T-55                   | yes      |
| AC-21     | T-23, T-46                                     | yes      |
| AC-22     | T-21, T-46                                     | yes      |
| AC-23     | T-8, T-30, T-46, T-53, T-54                    | yes      |
| AC-24     | T-8, T-46                                      | yes      |
| AC-25     | T-21, T-46                                     | yes      |
| AC-26     | T-23, T-45                                     | yes      |
| AC-27     | T-6                                            | yes      |
| AC-28     | T-6                                            | yes      |
| AC-29     | T-6                                            | yes      |
| AC-30     | T-7                                            | yes      |
| AC-31     | T-6, T-47                                      | yes      |
| AC-32     | T-6                                            | yes      |
| AC-33     | T-6, T-47                                      | yes      |
| AC-34     | T-9, T-10, T-12, T-48                          | yes      |
| AC-35     | T-10, T-12, T-48                               | yes      |
| AC-36     | T-11, T-17, T-26, T-48                         | yes      |
| AC-37     | T-13, T-23, T-45                               | yes      |
| AC-38     | T-23, T-45                                     | yes      |
| AC-39     | T-13, T-48                                     | yes      |
| AC-40     | T-11, T-17, T-48                               | yes      |
| AC-41     | T-17, T-26, T-48                               | yes      |
| AC-42     | T-21, T-23, T-48                               | yes      |
| AC-43     | T-23, T-48                                     | yes      |
| AC-44     | T-9, T-48                                      | yes      |
| AC-45     | T-9, T-48                                      | yes      |
| AC-46     | T-14, T-16, T-17, T-32, T-37, T-52             | yes      |
| AC-47     | T-15, T-32, T-37                               | yes      |
| AC-48     | T-15                                           | yes      |
| AC-49     | T-16, T-39                                     | yes      |
| AC-50     | T-24, T-27, T-28, T-29, T-31, T-35, T-38, T-51 | yes      |
| AC-51     | T-25, T-31, T-35                               | yes      |
| AC-52     | T-2, T-25, T-35                                | yes      |
| AC-53     | T-1, T-35, T-40                                | yes      |
| AC-54     | T-24, T-35                                     | yes      |
| AC-55     | T-18, T-20, T-33, T-36                         | yes      |
| AC-56     | T-19, T-36                                     | yes      |
| AC-57     | T-20, T-36                                     | yes      |
| AC-58     | T-40                                           | yes      |
| AC-59     | T-24, T-38                                     | yes      |
| AC-60     | T-3, T-25, T-39                                | yes      |
| AC-61     | T-25, T-39, T-49                               | yes      |
| AC-62     | T-23, T-40, T-49                               | yes      |
| AC-63     | T-22, T-23                                     | yes      |
| AC-64     | T-22, T-34, T-49                               | yes      |

## Architecture conformance

All tasks conform. Every task sits in a component that `architecture.md` names,
every new file has a line under "File placement" that names an existing file it
copies, and no task writes again what "Relevant code" lists. Each step of "Data
flow" where data arrives from outside names its check, its judge of the caller
and its limit.

The findings of the first audit, looked up in the documents as they are now:

- F-1, features could not be reached: T-23 adds the approved features to the application's view, T-49 the place to open them.
- F-2, the text list was cut: `architecture.md` step 4 and T-5 keep every part.
- F-3, results of rule packs were never read: T-26 reads them, failed judgings included.
- F-4, rules were cut in silence: step 6 and T-9 list every rule and name a file that was not read.
- F-5, the engine's README was missed: T-54, in U-9.
- F-6, a check on an old index: T-16 and step 3 refresh it first.
- F-7 was noted only.

## Findings

| ID  | Severity | Where                           | Problem                                                                                                                      | Recommendation                                                                   |
| --- | -------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| F-8 | Minor    | `plan.md` T-26; `spec.md` AC-39 | The record of a judging holds a rule pack's result with no file or line, so a broken control cannot show where it is broken. | Say on the page that the place was not recorded, with the command that shows it. |
| F-9 | Minor    | `plan.md` U-3                   | The unit holds 12 files and 17 tasks, far more than any other, so most of the work cannot be done side by side.              | Accepted: its files meet in `engine.ts` and `index.ts`.                          |

## Verdict

pass: no Critical and no Important finding is open.
