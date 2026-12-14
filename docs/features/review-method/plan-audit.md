# The review method on the record — plan audit

## Spec coverage

| Criterion | Tasks                                          | Covered? |
| --------- | ---------------------------------------------- | -------- |
| AC-1      | T-1, T-2, T-11, T-12, T-16                     | yes      |
| AC-2      | T-1, T-2, T-11, T-12, T-16                     | yes      |
| AC-3      | T-12, T-16                                     | yes      |
| AC-4      | T-3, T-12, T-16                                | yes      |
| AC-5      | T-11, T-16, T-20, T-22                         | yes      |
| AC-6      | T-14, T-16, T-19, T-20, T-21, T-22             | yes      |
| AC-7      | T-4, T-5, T-7, T-9, T-13                       | yes      |
| AC-8      | T-7, T-9                                       | yes      |
| AC-9      | T-8, T-9                                       | yes      |
| AC-10     | T-6, T-7, T-9, T-13                            | yes      |
| AC-11     | T-4, T-7, T-9                                  | yes      |
| AC-12     | T-23, T-26                                     | yes      |
| AC-13     | T-14, T-16, T-25, T-26                         | yes      |
| AC-14     | T-14, T-16, T-25, T-26                         | yes      |
| AC-15     | T-14, T-16, T-25, T-26                         | yes      |
| AC-16     | T-17                                           | yes      |
| AC-17     | T-10, T-12, T-15, T-16, T-19, T-20, T-21, T-22 | yes      |
| AC-18     | T-10, T-16, T-19, T-20, T-21                   | yes      |
| AC-19     | T-2, T-12, T-16                                | yes      |
| AC-20     | T-2, T-12, T-16                                | yes      |
| AC-21     | T-14, T-16, T-25, T-26                         | yes      |
| AC-22     | T-10, T-16                                     | yes      |
| AC-23     | T-11, T-16, T-19, T-20, T-21, T-22             | yes      |
| AC-24     | T-11, T-16                                     | yes      |
| AC-25     | T-11, T-16                                     | yes      |
| AC-26     | T-12, T-16                                     | yes      |
| AC-27     | T-18, T-27, T-28, T-29, T-30                   | yes      |
| AC-28     | T-24, T-26                                     | yes      |

Every criterion has at least one task that builds it and one that tests it, except AC-27 and AC-28, which are words in documents and skills: AC-28 is tested by T-26, and AC-27 is read in the verification phase. Risks in impact.md: the migration (T-3, and the store's existing tests), an edited row (T-13, T-16), the stricter gate (T-4, T-9), the report (T-14, T-25, T-26), the size of the answer (T-10, T-16); "agents state `separate` when it was not" is not addressed by a task, by the specification's own non-goal, and T-27 and T-29 say so in the documents.

## Architecture conformance

All tasks conform. Each file a task creates has a line under "File placement" at the same path, and each of those lines names an existing file beside it that it copies; the eight new files were checked against the folder listings. No task writes something the investigation lists as existing: `checksResidue` reads what `latestUse` in `waivers.ts` reads, but per run and not per gate, which that function does not offer.

Edges of the data flow: the method arrives from outside and is checked in step 1 by `evidenceInputSchema`; the caller is judged in step 2 by `requireActive` and `assertTurn`; the residue's size is limited in step 5 to 50 entries.

## Findings

| ID  | Severity | Where                                          | Problem                                                                                                                                                                                                                                             | Recommendation                                                                                                                              |
| --- | -------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | architecture.md data flow step 5; plan.md T-10 | The residue gives at most 50 entries, but nothing says how many gate results and evidence rows are read to find them. A run has at most a few hundred gate results (its evaluations are budgeted), so this is bounded in practice, not by the code. | In T-10, read with a stated limit on rows, and parse each result's stored evidence with a schema, as `latestUse` does.                      |
| F-2 | Minor    | architecture.md Components; plan.md T-10, T-12 | The architecture names `residueShownThisVisit` in `residue.ts`; no task names it. T-12 describes what it does.                                                                                                                                      | Build it under T-12, in `residue.ts`, which U-3 owns.                                                                                       |
| F-3 | Minor    | plan.md T-13                                   | "Its caveat is what its event says" must hold for reported rows only: an observed row's caveat is already written by `observe.ts`, and whether its event carries the caveat was not read.                                                           | In T-13, apply the caveat comparison to reported rows, as the task's wording says, and read `observe.ts` before touching the observed path. |
| F-4 | Minor    | spec.md AC-6; plan.md "Review of inputs"       | AC-6 is delivered in the report and in the answer to recording; the viewer's timeline will still show a review record without its method.                                                                                                           | Leave, by the specification's non-goals; name it in the run's report as a follow-up.                                                        |
| F-5 | Minor    | impact.md Rollback                             | Whether an older build opens a store with the added columns is deferred to the verification phase and has no task.                                                                                                                                  | Try it there with the released 0.1.5 build if one is at hand, or say it was not tried.                                                      |

## Verdict

pass: every criterion is covered, the tasks fit the architecture, and the five findings are Minor.
