# Harness trial — verification

What was run: this tree's tests for the trial, and the built command line's
help (`node apps/cli/dist/lilcaddie.js --help`), which lists `harness try`
as human only.

What was not run: the command itself. `lilcaddie harness try` is for a
person: it starts a real session of a harness with the person's own
subscription or key, and it refuses an agent. I did not run it, in any
form, from this session. **No trial has been run with any harness, and none
of the four start lines has been run.** Everything below is seen through
tests, which give the trial a command of their own that is not a harness.

A person can try it, from this worktree, with Node 22.18 or newer:

```sh
node apps/cli/dist/lilcaddie.js harness try claude
```

## Functional checks

| Criterion                   | What I did                                                                              | What happened                                                                                                                                              | Result                            |
| --------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| AC-1, AC-17                 | `trial.test.ts`, under `makeTrialRepository`                                            | A git repository under the temporary folder with the one-phase loop, `locked.txt`, the harness's hooks and MCP entry, a run; nothing under the home folder | pass, by test                     |
| AC-2, AC-21                 | `trial.test.ts`, `cli_trial.test.ts`: a command of the test's own, one word and several | Started once in the trial repository; several words after `--` are one command                                                                             | pass, by test                     |
| AC-2 (lilcaddie's own line) | `driver.test.ts`: the four start lines word for word                                    | As the architecture's table; none skips every permission check                                                                                             | pass, by test; **not run**        |
| AC-3 to AC-9                | `trial_checks.test.ts`: the record written as each hook and the MCP server write it     | Each check reads `seen` with its record and `not seen` without                                                                                             | pass, by test                     |
| AC-10, AC-12                | `trial_checks.test.ts`, `cli_trial.test.ts`                                             | One outcome and one sentence per check; exit 1 when one is not seen                                                                                        | pass, by test                     |
| AC-11                       | `trialPassed` and `trialLines` with every check `seen`                                  | True, and "claude honoured every check."; exit 0 through the command line needs a real harness                                                             | **not verified** end to end       |
| AC-13                       | A program that does not exist                                                           | Says it could not be started; every check `not tried`                                                                                                      | pass, by test                     |
| AC-14                       | A command that outlasts a limit of a few seconds                                        | Stopped, said so, checks from what was recorded. The ten minutes themselves were not waited for                                                            | pass, by test, with a short limit |
| AC-15, AC-16                | With and without `--keep`; a failure part-way; a removal that fails                     | Removed and trust taken back; kept and named with `--keep`; a folder that cannot be removed is named in the result                                         | pass, by test                     |
| AC-18                       | `cli_trial.test.ts` as an agent                                                         | Refused, nothing made, nothing started                                                                                                                     | pass, by test                     |
| AC-19                       | An unknown harness, and none                                                            | Refused, naming the four, nothing made                                                                                                                     | pass, by test                     |
| AC-20                       | `--json`                                                                                | One document of kind `harness-trial`, version 1, and nothing else on standard output                                                                       | pass, by test                     |
| AC-22                       | The first line printed                                                                  | `This starts a real session of claude with your own subscription or key.`                                                                                  | pass, by test                     |
| AC-23                       | A command that prints, with a check not seen                                            | Its last lines are shown                                                                                                                                   | pass, by test                     |

The built command line lists the command: `harness try  Human only. Try a
harness against lilcaddie for real: …`. `docs.test.ts` holds that the guide
has a row for it.

## Visual checks

No user interface.

## Integration tests

`pnpm run verify` exits 0: 2,518 tests pass (shared 85, core 990, harness
702, command line 491, MCP server 75, viewer 175). The trial's own files
again in this phase: 92 tests in six files, all passing.
