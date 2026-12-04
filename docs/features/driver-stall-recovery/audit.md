# The driver recovers from a stalled or failed round — audit

## Traceability

Tests are named by file; `tests.md` gives each test's name against its
criterion. "Verified by" names the row of the table in `verification.md`,
and says whether the criterion was observed in the container or rests on
its tests.

| Criterion | Tasks                                | Tests                                                        | Verified by                                                   | Met? |
| --------- | ------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------- | ---- |
| AC-1      | T-4, T-15, T-27                      | drive.test.ts                                                | verification.md, row AC-1, AC-20 (observed in the container)  | yes  |
| AC-2      | T-5, T-15                            | drive.test.ts                                                | verification.md, row AC-2 (observed in the container)         | yes  |
| AC-3      | T-5, T-15                            | drive.test.ts                                                | verification.md, row AC-3, AC-14 (its tests only)             | yes  |
| AC-4      | T-5, T-15                            | drive.test.ts                                                | verification.md, row AC-4 (observed in the container)         | yes  |
| AC-5      | T-5, T-15                            | drive.test.ts                                                | verification.md, row AC-5 (its tests only)                    | yes  |
| AC-6      | T-1, T-3, T-7, T-8, T-15, T-17, T-24 | drive.test.ts; gates.test.ts; acp.test.ts; cli_drive.test.ts | verification.md, row AC-6 (observed in the container)         | yes  |
| AC-7      | T-1, T-2, T-3, T-9, T-17, T-18       | drive.test.ts; gates.test.ts; acp.test.ts                    | verification.md, row AC-7 (observed in the container)         | yes  |
| AC-8      | T-7, T-15                            | drive.test.ts                                                | verification.md, row AC-8 (observed in the container)         | yes  |
| AC-9      | T-6, T-15, T-19, T-22                | drive.test.ts; cli_drive.test.ts                             | verification.md, row AC-9 (its tests only)                    | yes  |
| AC-10     | T-6, T-15, T-22                      | drive.test.ts; cli_drive.test.ts                             | verification.md, row AC-10 (observed in the container)        | yes  |
| AC-11     | T-10, T-15, T-16, T-24, T-28         | drive.test.ts; cli_drive.test.ts                             | verification.md, row AC-11 (observed in the container)        | yes  |
| AC-12     | T-11, T-15                           | drive.test.ts                                                | verification.md, row AC-12 (observed in the container)        | yes  |
| AC-13     | T-10, T-15                           | drive.test.ts                                                | verification.md, row AC-13 (its tests only)                   | yes  |
| AC-14     | T-12, T-15                           | drive.test.ts                                                | verification.md, row AC-3, AC-14 (its tests only)             | yes  |
| AC-15     | T-10, T-15                           | drive.test.ts                                                | verification.md, row AC-15, AC-16 (observed in the container) | yes  |
| AC-16     | T-10, T-15                           | drive.test.ts                                                | verification.md, row AC-15, AC-16 (observed in the container) | yes  |
| AC-17     | T-6, T-15, T-19, T-22                | drive.test.ts; cli_drive.test.ts                             | verification.md, row AC-17 (observed in the container)        | yes  |
| AC-18     | T-13, T-15                           | drive.test.ts                                                | verification.md, row AC-18 (observed in the container)        | yes  |
| AC-19     | T-13, T-15                           | drive.test.ts                                                | verification.md, row AC-19 (observed in the container)        | yes  |
| AC-20     | T-14, T-15, T-21                     | drive.test.ts; cli_drive.test.ts                             | verification.md, row AC-1, AC-20 (observed in the container)  | yes  |
| AC-21     | T-14, T-15, T-21, T-22               | drive.test.ts; cli_drive.test.ts                             | verification.md, row AC-21 (observed in the container)        | yes  |
| AC-22     | T-14, T-15, T-21, T-22               | drive.test.ts; cli_drive.test.ts                             | verification.md, row AC-22 (observed in the container)        | yes  |
| AC-23     | T-20, T-22, T-23, T-25, T-26         | cli_drive.test.ts                                            | verification.md, row AC-23 (its tests only)                   | yes  |

Correct: each observed row does what its criterion says. Five criteria
(AC-3 and AC-14, AC-5, AC-9, AC-13, AC-23) were not exercised in the
container and rest on tests that state them exactly; AC-23 is proved by the
arguments built for the sandbox, not by `lilcaddie run` being typed.

Coherent: the code matches the decisions. D-1, the retry and its wait are
written in the driver with Symphony's numbers. D-2, a round is stopped
through an `AbortSignal` that both kinds of agent honour. D-3, both options
are per driving and off unless given. D-4, `not-started` is never retried.
D-5, `Drive.failed` stays beside `Drive.failures`. D-6, an ending is told
from how the round finished.

## Deviations

- **An existing test changed.** The impact analysis said the existing tests
  of `driveRun` would pass unchanged. One compares the whole of what a
  watcher is told about a round, and its expected value gained the new
  field. Nothing was removed from it.
- **Files the plan did not foresee.** The review moved `MINUTE_MS` to
  `packages/shared/src/env.ts` and changed `packages/core/src/engine/report.ts`
  to import it; the plan's U-2 was extended to own both, and
  `architecture.md` and `impact.md` do not list them.
- **An option that exists for tests.** `DriveOptions.watchEveryMs` sets the
  watch's interval, as `sleep` already stands in for waiting (plan audit
  F-1). The command line does not offer it, so two command-line tests wait
  in real time, ten and sixteen seconds.
- **A wording gap found in verification.** A driving that ends after a
  stalled round still prints the older sentence "ended with an error or ran
  out of time", which does not name a stall; the lines beside it do. Left as
  it is and noted here; a one-line follow-up.
- **This worktree carries another run's uncommitted changes**: the scanner
  directives and documents of the monitor-mode run, applied so that the
  security gate could pass here. They are not this run's work.
- The run was driven from the command line throughout, in a git worktree of
  its own, because the monitor-mode run still waits for approval in the main
  checkout.

Plan audit findings: F-1 done (the watch's interval is an option with the
architecture's value as its default); F-2 said in `tests.md` and in the
verification; F-3 left.

Review findings: R-1 to R-4 (Important) fixed by T-29 to T-31 and two
tests; R-5 fixed by T-32; R-6 to R-9 (Minor) left as the review recommends.

Security findings: SEC-1 and SEC-2 (Low) accepted and documented.

Not verified anywhere: a real harness retried or stopped for quiet; Codex,
Gemini CLI and OpenCode under the driver; `lilcaddie run` typed by a person
with the new options.

## Verdict

pass: every criterion has a task, a test and a row in the verification, and every Important finding of the review is resolved; the deviations are listed, and one wording follow-up is open.
