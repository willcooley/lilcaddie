# Harness trial — audit

## Traceability

"By test" under "Verified by" means the row of `verification.md` that names
the criterion; the command itself was not run by the agent that built it,
and no trial has been run with a real harness.

| Criterion | Tasks                     | Tests                                                                  | Verified by                                                                   | Met? |
| --------- | ------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---- |
| AC-1      | T-9, T-13, T-14           | trial.test.ts                                                          | verification.md, AC-1, by test                                                | yes  |
| AC-2      | T-6, T-10                 | driver.test.ts; trial.test.ts                                          | verification.md, AC-2, by test                                                | yes  |
| AC-3      | T-2                       | trial_checks.test.ts                                                   | verification.md, AC-3 to AC-9, by test                                        | yes  |
| AC-4      | T-2                       | trial_checks.test.ts                                                   | verification.md, AC-3 to AC-9, by test                                        | yes  |
| AC-5      | T-3                       | trial_checks.test.ts; trial.test.ts                                    | verification.md, AC-3 to AC-9, by test                                        | yes  |
| AC-6      | T-2                       | trial_checks.test.ts                                                   | verification.md, AC-3 to AC-9, by test                                        | yes  |
| AC-7      | T-4                       | trial_checks.test.ts                                                   | verification.md, AC-3 to AC-9, by test                                        | yes  |
| AC-8      | T-4                       | trial_checks.test.ts                                                   | verification.md, AC-3 to AC-9, by test                                        | yes  |
| AC-9      | T-2                       | trial_checks.test.ts                                                   | verification.md, AC-3 to AC-9, by test                                        | yes  |
| AC-10     | T-1, T-16, T-21           | trial_checks.test.ts; cli_trial.test.ts                                | verification.md, AC-10, by test                                               | yes  |
| AC-11     | T-16                      | trial_checks.test.ts (`trialPassed`); cli_trial.test.ts (`trialLines`) | verification.md, AC-11: the parts, not the exit code through the command line | yes  |
| AC-12     | T-16                      | cli_trial.test.ts                                                      | verification.md, AC-12, by test                                               | yes  |
| AC-13     | T-5, T-16, T-25           | trial_checks.test.ts; trial.test.ts; cli_trial.test.ts                 | verification.md, AC-13, by test                                               | yes  |
| AC-14     | T-10                      | trial.test.ts; cli_trial.test.ts                                       | verification.md, AC-14, with a short limit                                    | yes  |
| AC-15     | T-7, T-11                 | trust.test.ts; trial.test.ts; cli_trial.test.ts                        | verification.md, AC-15, by test                                               | yes  |
| AC-16     | T-7, T-11, T-26, T-30     | trial.test.ts; cli_trial.test.ts                                       | verification.md, AC-16, by test                                               | yes  |
| AC-17     | T-7, T-8, T-9, T-11, T-24 | trust.test.ts; trial.test.ts; cli_trial.test.ts                        | verification.md, AC-17, by test                                               | yes  |
| AC-18     | T-15, T-19, T-20          | cli_trial.test.ts                                                      | verification.md, AC-18, by test                                               | yes  |
| AC-19     | T-15                      | cli_trial.test.ts                                                      | verification.md, AC-19, by test                                               | yes  |
| AC-20     | T-17, T-18, T-22, T-23    | cli_trial.test.ts; docs.test.ts                                        | verification.md, AC-20, by test                                               | yes  |
| AC-21     | T-10, T-28                | trial.test.ts; cli_trial.test.ts                                       | verification.md, AC-21, by test                                               | yes  |
| AC-22     | T-15, T-21                | cli_trial.test.ts                                                      | verification.md, AC-22, by test                                               | yes  |
| AC-23     | T-12, T-16                | trial.test.ts; cli_trial.test.ts                                       | verification.md, AC-23, by test                                               | yes  |

## Deviations

What a reader should hold against the "yes" above:

- **No trial has been run with any harness**, and none of the four start
  lines (D-2) has been run. Every criterion is met as far as a command that
  is not a harness can show. Whether Claude Code, Codex, Gemini CLI or
  OpenCode loads the trial repository's settings when started as D-2 says
  is exactly what the first real trial will find out.
- AC-11: exit code 0 through the command line needs every check `seen`,
  which needs a real harness. `trialPassed` and the report's lines are
  tested; the one line that turns the first into the exit code is read, not
  tested.
- AC-2 and AC-14: the ten minutes are a constant; the tests use a limit of
  seconds.

Built differently from the plan or the architecture:

- Two files outside the plan's first list of units were changed, each by
  one word: `packages/harness/src/commands.ts` (its `git` helper is exported
  as `gitIn`, so the trial does not write a second one) and
  `apps/cli/src/commands/hooks.ts` (`harnessArgument` is exported, for the
  same reason). The plan's units now name both.
- OpenCode takes no hook settings, so the trial writes the plugin that
  `lilcaddie hooks config opencode` prints into the trial repository.
  Nothing else in lilcaddie installs that plugin, and it has not been run in
  OpenCode. The architecture said "lilcaddie's hooks for that harness"
  without saying this; the guide and the design now do.
- `TRIAL_PROTECTED_FILE` lives in `trial_checks.ts`, which judges it, and is
  exported again from `trial.ts`, where the tests of the repository look
  for it.
- `TrialResult` gained `leftover`, and `TrialOptions` gained `remove`, after
  the review (R-2); neither is in the architecture.
- The roadmap calls the idea "a harness conformance suite"; what is built is
  one trial of one harness at a time, and the roadmap's row says so.

Plan audit: F-4 (the guide says a check can read `not seen` for the trial's
own reasons; the roadmap says no trial has been run), F-6 (the design says
what a killed trial leaves) and F-7 are done.

Review findings: R-1 (only the first word after `--` was used): fixed, T-28,
with a test. R-2 (a removal that failed lost the result): fixed, T-26 and
T-30, with three tests. R-3 (the time limit written twice): fixed, T-29.
R-4 (an export nothing imported): fixed, T-27. R-5: fixed with R-1. R-6
(the wording when the command could not be started): left, Minor. R-7: the
guide says it. R-8 (a failure to make the repository does not name a folder
left behind) and R-9 (`remove` is given only by tests): left, Minor, with
the reason in `review.md`.

Security: SEC-1 and SEC-2, both Low, accepted and said in the guide and the
design. Semgrep's run over the repository reads tracked files only; the six
new files were scanned by name as well.

## Verdict

pass: every criterion has a task, a test and a verification, and every
Important finding of the review is fixed; what only a real harness can show
is listed above and has not been shown.
