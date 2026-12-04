# Land the branches finished work came back on — audit

## Traceability

| Criterion | Tasks                                   | Tests                                 | Verified by                                   | Met? |
| --------- | --------------------------------------- | ------------------------------------- | --------------------------------------------- | ---- |
| AC-1      | T-5, T-8, T-30 to T-32, T-38 to T-42    | landing.test.ts                       | verification.md, functional checks, row AC-1  | yes  |
| AC-2      | T-10, T-25, T-34                        | landing.test.ts; cli_land.test.ts     | verification.md, functional checks, row AC-2  | yes  |
| AC-3      | T-7, T-22                               | landing.test.ts                       | verification.md, functional checks, row AC-3  | yes  |
| AC-4      | T-1, T-11, T-23                         | landing_plan.test.ts; landing.test.ts | verification.md, functional checks, row AC-4  | yes  |
| AC-5      | T-2, T-23, T-25                         | landing_plan.test.ts; landing.test.ts | verification.md, functional checks, row AC-5  | yes  |
| AC-6      | T-22, T-24, T-34, T-52                  | landing.test.ts; cli_land.test.ts     | verification.md, functional checks, row AC-6  | yes  |
| AC-7      | T-21, T-34                              | landing.test.ts; cli_land.test.ts     | verification.md, functional checks, row AC-7  | yes  |
| AC-8      | T-26, T-34                              | landing.test.ts; cli_land.test.ts     | verification.md, functional checks, row AC-8  | yes  |
| AC-9      | T-10, T-27                              | landing.test.ts                       | verification.md, functional checks, row AC-9  | yes  |
| AC-10     | T-9, T-27, T-38, T-44, T-47, T-53, T-54 | landing.test.ts; cli_land.test.ts     | verification.md, functional checks, row AC-10 | yes  |
| AC-11     | T-4, T-14                               | landing_plan.test.ts; landing.test.ts | verification.md, functional checks, row AC-11 | yes  |
| AC-12     | T-6, T-15                               | landing.test.ts                       | verification.md, functional checks, row AC-12 | yes  |
| AC-13     | T-16                                    | landing.test.ts                       | verification.md, functional checks, row AC-13 | yes  |
| AC-14     | T-13, T-37                              | landing.test.ts; cli_land.test.ts     | verification.md, functional checks, row AC-14 | yes  |
| AC-15     | T-29, T-33, T-50, T-51                  | landing.test.ts; cli_land.test.ts     | verification.md, functional checks, row AC-15 | yes  |
| AC-16     | T-3                                     | landing_plan.test.ts                  | verification.md, functional checks, row AC-16 | yes  |
| AC-17     | T-28, T-34                              | landing.test.ts; cli_land.test.ts     | verification.md, functional checks, row AC-17 | yes  |
| AC-18     | T-36                                    | cli_land.test.ts                      | verification.md, functional checks, row AC-18 | yes  |
| AC-19     | T-35                                    | cli_land.test.ts                      | verification.md, functional checks, row AC-19 | yes  |
| AC-20     | T-12, T-17, T-18, T-19                  | landing.test.ts; cli_ci.test.ts       | verification.md, functional checks, row AC-20 | yes  |
| AC-21     | T-20                                    | landing.test.ts                       | verification.md, functional checks, row AC-21 | yes  |

## Deviations

Built differently from the plan or the architecture:

- **The limit on judgements is reported, not enforced** (plan T-3; architecture, data flow 7, which says the search stops when the limit is reached). Splitting in halves judges at most 2N − 1 lists, so with the base's judgement a landing cannot pass 2N + 2; a stop that can never run would be untested code. `landingJudgementLimit` is a function of the number of candidates, where the plan named a constant. AC-16 is met: tests hold the count for twelve candidates that all fail and for every set of failing candidates among seven. The architecture's sentence no longer describes what was built.
- **Branch names are checked with the file's existing `REF_NAME` rule**, not with `git check-ref-format` (plan T-6). The rule is stricter, already guarded `changedFromRef`, and needs no extra process.
- **`judgeFolder` takes the loop and the folder**, not the loaded project (plan T-12): it used nothing else of the project.
- **Functions the plan did not name**: `changedOnBranch` in `worktree.ts`, for T-19; `runGit`, for R-3.
- **A fourth outcome for a candidate, `not-judged`**, for a landing that stopped at the base or the preparing command; and an optional `leftover` on the result, for R-2. The spec's two reasons for leaving a candidate out are unchanged.
- **`impact.md` lists the landing's files under `orchestrator/`**; they are under `project/` (architecture D-4).
- **`packages/core/src/work/work.ts` was added to unit U-4** on the return visit, to export `MAX_WORK_LISTED` for R-4.
- **The impact analysis promised a kept test** that a candidate's git filter does not run. It was shown with a throwaway test in the security phase and is not kept (SEC-2, open, Low).
- **AC-9 and AC-10 say "however it ended".** A process that is killed leaves the scratch worktree behind, and a delete that fails is reported, not undone; neither is reached by a test. The base and the candidates are untouched in every case, since nothing writes them. The guide says how to clear a folder left behind.
- **Verification was by tests, not by a person's landing.** The command refuses an agent, so the one thing run by hand was that refusal. A landing typed by the owner, on this repository with its real gates, has not been done; `verification.md` gives the command.
- **The tests phase was visited four times**: once for Prettier re-wrapping a protected test file, and twice for the review's findings.

Review findings:

- R-1 (a made-up result when the judged commit cannot be read): fixed, it throws.
- R-2 (a failed delete replacing the result): fixed; the removal answers and never throws, and the folder is reported.
- R-3 (`gitWrite` repeating `gitHere`): fixed, one `runGit`.
- R-4 (a second 500): fixed, `MAX_WORK_LISTED`.
- R-5 (two unused exports): fixed.
- R-6 (two bare numbers): fixed, named.
- R-7 (behaviour with no test): fixed, eleven tests; they showed two wrong words in the command's output, fixed in T-52.
- R-8 (a NUL byte in a source file): fixed.
- R-15 (the leftover line with no test): fixed, three tests and one export.
- R-9, R-10, R-11, R-12, R-13, R-14, R-16: Minor, left, each with its reason in `plan.md` under "Review of inputs".

Security findings: SEC-1 (Medium, the gates run candidates' code on the machine, outside the sandbox) is accepted and documented; SEC-2 (Low) and SEC-3 (Low) are open follow-ups. None is Critical or High.

## Verdict

pass: every criterion has tasks, tests and a verification row, and every Critical and Important review finding is resolved; the deviations above are recorded, the largest being that no person has yet typed a landing.
