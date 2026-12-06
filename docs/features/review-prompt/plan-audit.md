# A review's instructions written by lilcaddie, not by the builder — plan audit

## Spec coverage

| Criterion | Tasks                              | Covered? |
| --------- | ---------------------------------- | -------- |
| AC-1      | T-5, T-24, T-28, T-30, T-33        | yes      |
| AC-2      | T-5, T-24, T-28, T-30, T-34        | yes      |
| AC-3      | T-20, T-35, T-36                   | yes      |
| AC-4      | T-1, T-20, T-35, T-36              | yes      |
| AC-5      | T-2, T-21, T-35, T-36              | yes      |
| AC-6      | T-20, T-35, T-36                   | yes      |
| AC-7      | T-20, T-35, T-36                   | yes      |
| AC-8      | T-22, T-28, T-35, T-36             | yes      |
| AC-9      | T-3, T-22                          | yes      |
| AC-10     | T-4, T-23                          | yes      |
| AC-11     | T-24, T-27                         | yes      |
| AC-12     | T-25, T-31, T-32, T-40, T-41, T-42 | yes      |
| AC-13     | T-25, T-31                         | yes      |
| AC-14     | T-6, T-8, T-12, T-14, T-26, T-33   | yes      |
| AC-15     | T-6, T-12, T-34                    | yes      |
| AC-16     | T-9, T-26                          | yes      |
| AC-17     | T-11                               | yes      |
| AC-18     | T-10, T-26                         | yes      |
| AC-19     | T-15                               | yes      |
| AC-20     | T-7, T-16                          | yes      |
| AC-21     | T-17                               | yes      |
| AC-22     | T-19                               | yes      |
| AC-23     | T-18                               | yes      |
| AC-24     | T-13, T-29, T-37, T-39             | yes      |
| AC-25     | T-13, T-38, T-39                   | yes      |

## Architecture conformance

All tasks conform. The architecture lists `describe.ts` beside `engine.ts` under one component line, and the plan gives it to U-2 with the gate it describes; both name the same file and the same change. Every file a task creates has a line under "File placement": `packages/core/src/engine/instructions.ts` (copies `observe.ts`) and the four generated template files (copy `feature-report.json` and `.md`), which sit inside the folder U-6 owns.

## Findings

| ID  | Severity | Where                                   | Problem                                                                                                                                                                                                                      | Recommendation                                                                                                                                                         |
| --- | -------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | `plan.md` T-23                          | It speaks of "`withoutWritten`'s source of truth in `observe.ts`", which is the private `writtenPaths`; `observe.ts` is not among U-3's files, so it cannot be exported there.                                               | Do the task with what is exported: list the changed files, call `withoutWritten` on them, and exclude the ones it removes. No change to `observe.ts` is then needed.   |
| F-2 | Minor    | `plan.md` T-1, `architecture.md` step 4 | The architecture bounds the read (the runner's output cap, 2,000 untracked files, a refusal past either) and no task names those bounds.                                                                                     | Build the bounds as part of T-1 and the refusal as part of T-19, with a named constant for each, and test both in the tests phase.                                     |
| F-3 | Minor    | `spec.md` AC-1, AC-2, AC-12; `plan.md`  | The specification says the instructions are "returned" and the plan writes them to a file and returns its path. The plan states the reading and why (answers are cut at 24,000 characters). The owner has not yet been told. | Tell the owner in the report, and say it in the guide (T-40). If the owner wants the text inline for small changes, that is a later change to the tool's answer alone. |
| F-4 | Minor    | `architecture.md` D-6                   | The audit no longer re-reads the earlier phases' documents. It is recorded as a decision at moderate confidence and was applied without waiting for a person.                                                                | Name it first among the things the owner should look at in the report.                                                                                                 |

## Verdict

pass: every criterion has tasks, the tasks fit the architecture, and the four findings are Minor, each with a way to handle it while building.
