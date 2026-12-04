# A gate that judges the pull request — plan audit

## Spec coverage

| Criterion | Tasks                        | Covered? |
| --------- | ---------------------------- | -------- |
| AC-1      | T-10, T-11, T-14, T-15, T-16 | yes      |
| AC-2      | T-6, T-11                    | yes      |
| AC-3      | T-6, T-11                    | yes      |
| AC-4      | T-6, T-11                    | yes      |
| AC-5      | T-7, T-11                    | yes      |
| AC-6      | T-7, T-11                    | yes      |
| AC-7      | T-8, T-11, T-14              | yes      |
| AC-8      | T-3, T-11                    | yes      |
| AC-9      | T-9, T-11                    | yes      |
| AC-10     | T-9, T-11                    | yes      |
| AC-11     | T-9, T-11                    | yes      |
| AC-12     | T-6, T-11                    | yes      |
| AC-13     | T-7, T-11                    | yes      |
| AC-14     | T-5, T-11, T-17              | yes      |
| AC-15     | T-5, T-11                    | yes      |
| AC-16     | T-5, T-11                    | yes      |
| AC-17     | T-2, T-11                    | yes      |
| AC-18     | T-10, T-11                   | yes      |
| AC-19     | T-4, T-11, T-13, T-18        | yes      |
| AC-20     | T-12                         | yes      |
| AC-21     | T-1, T-11                    | yes      |

Every risk in impact.md has a task: a misread answer (T-1, T-5, T-11), a
changed tool (T-4, T-5), a crafted or long name (T-2, T-7, T-11), a long
wait (T-3, T-8), a command that changes something (T-4), the written list
(T-12), what is untried (T-17).

## Architecture conformance

All tasks conform. Each of the three new files is under "File placement"
with the file it copies. No task writes again what exists: T-3 uses
`notApplicable`, T-5 uses `couldNotStart` and `tail`.

Edges: every place data arrives from outside names its check (the options
in step 1, each tool's answer in steps 2 and 4), and each loop and list is
bounded (60 looks, 500 entries read, 10 named, 15 lines shown, 200
characters a name).

## Findings

| ID  | Severity | Where                                           | Problem                                                                                                                                                                                                                      | Recommendation                                                                                                                                                             |
| --- | -------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | impact.md "Risks", plan.md                      | The impact analysis promises a case in the false-block corpus for an answer with hints before it; no task adds one. The corpus's cases are of gates that read documents, and its test may not fit a gate that runs commands. | Look at `false_blocks.test.ts` in the tests phase; add the case there if its form fits, and otherwise keep the same input as a test in `gate_pr_ready.test.ts` and say so. |
| F-2 | Minor    | architecture.md "Data flow" step 5, plan.md T-8 | The gate sleeps 30 seconds between looks, and a test cannot wait that long.                                                                                                                                                  | Let the interval be an option a test may set, with 30 seconds as its default, and say in the guide that it is for tests.                                                   |
| F-3 | Minor    | spec.md AC-15, plan.md T-5                      | "Says it is not signed in" depends on the tool's words, which were not seen today.                                                                                                                                           | Match the phrases `gh` documents ("gh auth login", "not logged in"), and let anything else fall to AC-16, which is safe.                                                   |

## Verdict

pass: every criterion has tasks, the plan and the architecture agree, and the three findings are minor notes for the tests and the build.
