# Fuller proof on the page of a run — audit

## Traceability

| Criterion | Tasks                  | Tests                            | Verified by                             | Met? |
| --------- | ---------------------- | -------------------------------- | --------------------------------------- | ---- |
| AC-1      | T-1, T-12, T-15, T-20  | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-1  | yes  |
| AC-2      | T-1, T-15              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-2  | yes  |
| AC-3      | T-1, T-15              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-3  | yes  |
| AC-4      | T-2, T-16              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-4  | yes  |
| AC-5      | T-2, T-16              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-5  | yes  |
| AC-6      | T-2, T-16              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-6  | yes  |
| AC-7      | T-3, T-15              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-7  | yes  |
| AC-8      | T-3, T-15              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-8  | yes  |
| AC-9      | T-4, T-15              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-9  | yes  |
| AC-10     | T-1, T-15              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-10 | yes  |
| AC-11     | T-5, T-17              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-11 | yes  |
| AC-12     | T-17, T-25             | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-12 | yes  |
| AC-13     | T-10, T-19, T-24       | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-13 | yes  |
| AC-14     | T-19, T-23             | run_acts.test.ts                 | verification.md, functional check AC-14 | yes  |
| AC-15     | T-10, T-12, T-13, T-19 | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-15 | yes  |
| AC-16     | T-7                    | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-16 | yes  |
| AC-17     | T-8, T-18              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-17 | yes  |
| AC-18     | T-8, T-18              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-18 | yes  |
| AC-19     | T-5, T-17              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-19 | yes  |
| AC-20     | T-6, T-18              | run_acts.test.ts; RunActsTest.kt | verification.md, functional check AC-20 | yes  |
| AC-21     | T-9, T-21              | run_page.test.ts; RunActsTest.kt | verification.md, functional check AC-21 | yes  |
| AC-22     | T-9, T-21              | run_page.test.ts; RunActsTest.kt | verification.md, functional check AC-22 | yes  |
| AC-23     | T-14, T-23             | run_page.test.ts                 | verification.md, functional check AC-23 | yes  |
| AC-24     | T-14                   | run_page.test.ts                 | verification.md, functional check AC-24 | yes  |
| AC-25     | T-14                   | run_parts.test.tsx               | verification.md, functional check AC-25 | yes  |
| AC-26     | T-22                   | run_page.test.ts                 | verification.md, functional check AC-26 | yes  |
| AC-27     | T-9, T-13              | run_page.test.ts; RunActsTest.kt | verification.md, functional check AC-27 | yes  |
| AC-28     | T-11, T-12             | SeeingTest.kt                    | verification.md, functional check AC-28 | yes  |
| AC-29     | T-11                   | SeeingTest.kt                    | verification.md, functional check AC-29 | yes  |

The code against the decisions of architecture.md: D-1 is the list in `run_acts.tsx`; D-2 is `acts` in `OpenedRun`; D-3 is `required` from the server and `standingOf` in the page; D-4 is `?: true` in `RunView.kt`; D-5 is the last sentence of `RunActs`, on every page that knows the acts; D-6 is `writerOf`, which changes no name but to cut one past 300 characters.

## Deviations

- The plan was built in two visits. T-24 and T-25 were added after the code review.
- The tests were corrected once before the code was finished, since one of them sent a record the server rightly refuses. tests.md says which.
- A check's line on the page of a run now wraps on a narrow window (`run_page.tsx`). It is in no task: at 320 wide the longer words of an advisory check left its name one letter a line.
- Review findings: R-1 (a sentence that could be untrue) is resolved by T-24, R-2 (files not named among what was not sent) by T-25, and R-3 (two behaviours without a test) by two tests.
- Security findings: SEC-1 (a name is the one the checkout wrote) is as designed and in the server's README. SEC-2 (a name that turns the direction of writing) is Low and open.
- Visual finding: V-1 (the part "Phases" of a record that cannot be read) is Minor, older than this change, and open.
- The review was made by the agent that wrote the code. Nobody else has read it.

## Verdict

pass: every criterion has a task, a test and a verification, and no Critical or Important finding of the review is open.
