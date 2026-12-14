# A piece of work names where it came from — plan audit

## Spec coverage

| Criterion | Tasks                  | Covered? |
| --------- | ---------------------- | -------- |
| AC-1      | T-9                    | yes      |
| AC-2      | T-9                    | yes      |
| AC-3      | T-2, T-3, T-24         | yes      |
| AC-4      | T-7                    | yes      |
| AC-5      | T-1, T-2, T-9, T-13    | yes      |
| AC-6      | T-9                    | yes      |
| AC-7      | T-10                   | yes      |
| AC-8      | T-2, T-11              | yes      |
| AC-9      | T-1, T-7               | yes      |
| AC-10     | T-13                   | yes      |
| AC-11     | T-13                   | yes      |
| AC-12     | T-13                   | yes      |
| AC-13     | T-6                    | yes      |
| AC-14     | T-6                    | yes      |
| AC-15     | T-16, T-22, T-23       | yes      |
| AC-16     | T-12, T-17             | yes      |
| AC-17     | T-18                   | yes      |
| AC-18     | T-19, T-20, T-21       | yes      |
| AC-19     | T-12, T-16, T-18, T-21 | yes      |
| AC-20     | T-14                   | yes      |
| AC-21     | T-14                   | yes      |
| AC-22     | T-4, T-8               | yes      |
| AC-23     | T-8                    | yes      |
| AC-24     | T-13                   | yes      |

## Architecture conformance

All tasks conform. Each task names a component the architecture lists,
and each of D-1 to D-8 has its task: D-1 in T-2, T-10 and T-11; D-2 in
T-2 and T-3; D-3 and D-4 in T-13; D-5 in T-10 and T-11; D-6 in T-12,
which adds no seen hash to `WorkItem`; D-7 in T-14; D-8 in T-16, T-18 and
T-21. The four new files in the plan's `Files:` lines
(`0013_work_source.sql`, `meta/0013_snapshot.json`, `team-board.md`,
`team-board-plan.md`) each have a line under "File placement" at the same
path, naming the file it copies. No task writes again something the
investigation lists as existing: the tasks call `parseInput`,
`parsePayload`, `withoutSecrets`, `oneLine` and `uniqueIndex` by name.
Every step of "Data flow" where data arrives names its check and its
limit.

## Findings

| ID  | Severity | Where                           | Problem                                                                                                                                                                                                                  | Recommendation                                                                                                                        |
| --- | -------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | `plan.md` T-25, T-26, T-27      | The three document tasks are tagged AC-5, which they serve only loosely: they record the agreed design, which no criterion asks for. The team board's plan asks for them, and the spec's assumptions name the agreement. | Keep them; say in the final report that they come from the plan the owner gave and not from a criterion.                              |
| F-2 | Minor    | `plan.md` T-13, `spec.md` AC-12 | AC-12 (a local piece with an issue name is refused) is delivered by two things together: `workLinkSchema` allows only `github`, and `workInputSchema` is strict. No single line of code is "the refusal".                | The tests phase writes a test for each way in: a link whose source is `local`, and an issue name passed to `Engine.addWork`.          |
| F-3 | Minor    | `plan.md` T-3                   | The migration's file name depends on the generator taking `--name`. If it does not, the file will have another name and the `Files:` line will be wrong.                                                                 | If the name differs, the build phase reports it and the plan's path is corrected where the loop allows, not the file renamed by hand. |
| F-4 | Minor    | `plan.md` T-23                  | `site/docs.html` is written by the build. Whether the build writes it on every run or only by a separate command was not read from the code.                                                                             | The build phase finds the command that writes it and runs that; it is not edited by hand.                                             |

## Verdict

pass: every criterion has a task, the plan and the architecture agree,
and the four findings are Minor.
