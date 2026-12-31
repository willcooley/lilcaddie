# Notifications from Clubhouse — plan audit

## Spec coverage

| Criterion | Tasks                  | Covered? |
| --------- | ---------------------- | -------- |
| AC-1      | T-13, T-17, T-18, T-20 | yes      |
| AC-2      | T-11                   | yes      |
| AC-3      | T-9, T-11              | yes      |
| AC-4      | T-11                   | yes      |
| AC-5      | T-11, T-22             | yes      |
| AC-6      | T-17                   | yes      |
| AC-7      | T-8, T-17              | yes      |
| AC-8      | T-5                    | yes      |
| AC-9      | T-12                   | yes      |
| AC-10     | T-12                   | yes      |
| AC-11     | T-8, T-16              | yes      |
| AC-12     | T-13, T-18             | yes      |
| AC-13     | T-6                    | yes      |
| AC-14     | T-6                    | yes      |
| AC-15     | T-10, T-21             | yes      |
| AC-16     | T-10                   | yes      |
| AC-17     | T-9                    | yes      |
| AC-18     | T-9                    | yes      |
| AC-19     | T-7, T-14              | yes      |
| AC-20     | T-13                   | yes      |
| AC-21     | T-15                   | yes      |
| AC-22     | T-14, T-15             | yes      |
| AC-23     | T-15, T-22             | yes      |
| AC-24     | T-1, T-4, T-19         | yes      |
| AC-25     | T-2, T-4               | yes      |
| AC-26     | T-3, T-19              | yes      |

The risks of impact.md: R-1 is met by T-6 and T-13, R-2 by T-4 and T-15, R-3 by T-11, R-4 by T-12, R-5 by T-8, T-10 and T-17, R-6 by T-9, R-7 by T-4 and T-19, R-8 by T-14.

## Architecture conformance

All tasks conform. Every new file of the plan has its line under "File placement" at the same path. T-1 moves a function instead of writing it again; `secretOrNull`, `keyOf`, `now` and `stored` are called as they are.

## Findings

| ID  | Severity | Where                        | Problem                                                                                                                        | Recommendation                                                                                  |
| --- | -------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| F-1 | Minor    | spec.md AC-9                 | A name in a script that writes its vowels as marks of their own, such as Hindi, gets `?` for each mark, as a mark is no letter | Leave it: the link still leads to the run. Say in the server's README which characters are kept |
| F-2 | Minor    | architecture.md, data flow 5 | Only due rows are dropped, so a wait that was put off and is over keeps its row for up to four hours                           | Leave it: there is one row to a run, and it is never posted                                     |
| F-3 | Minor    | architecture.md D-2          | The new table is a one-way decision that waits for the owner's approval                                                        | Ask for it before the table is built                                                            |

## Verdict

pass: every criterion has a task, and nothing Critical or Important was found.
