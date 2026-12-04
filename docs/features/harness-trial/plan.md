# Try a harness against lilcaddie for real — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place: the trial repository is `demo`'s throwaway folder with `installHooks` and the MCP installer applied; the checks read what the investigation found each hook leaves; starting the harness uses a command line beside the driver's. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or a task. The first risk, a harness acting outside the trial repository, is not closed by planning: it depends on the architecture's decision about where the harness runs, which is the owner's.
- research.md against investigation.md: the recommended option (OPT-1, a live trial, with "not tried" never counted as passed) fits. No conflicts.
- Names: "trial", "trial repository", "check", and the outcomes `seen`, `not seen`, `not tried`, as the spec defines them. The command is `lilcaddie harness try <harness>`.
- Unknowns carried forward: (1) where the harness runs: held for the owner in the architecture; U-2's command lines and U-3's start are what change with the answer; (2) whether each harness's run-once mode fires hooks: that is what a trial finds out; (3) cost: said before starting, not measured.
- Revision after the plan audit: F-1, the tasks that were tests are gone and no unit owns a test file; the tests phase writes them. F-2, the trial takes its entry out of the person's trust file again, with a new `forgetTrust` in core (U-3), and the documents say that the trust file is the one thing written outside the trial repository. F-3, the architecture names each harness's command line and where it comes from; none uses a harness's skip-every-check flag, and all four are marked untried. F-4 and F-5 are for the guide and the tests phase.
- After the code review: R-1 to R-4 are tasks T-26 to T-30. R-5 is dealt with by T-28, which works the command out once. R-6 is left: the first line of the report already says the command could not be started and every check reads `not tried`. R-7 is dealt with in the guide, which now says a person with hooks in their own settings has two sets in a trial.

## Approach

The checks (U-1) are a function from a record and a folder to a list of
outcomes, depend on nothing, and carry most of the risk of a false "seen".
The command lines (U-2) and forgetting a trusted folder (U-3) depend on
nothing either. The trial itself (U-4) needs all three, and the command
line (U-5) needs the trial. The documents (U-6) come last.

## Work units

### U-1 The checks

Files: `packages/harness/src/trial_checks.ts`
Depends on: none

- [x] T-1 [AC-10] Add `TRIAL_OUTCOMES` and `TRIAL_CHECKS` as `as const` tuples, each check with the sentence for each outcome (`packages/harness/src/trial_checks.ts`)
- [x] T-2 [AC-3] [AC-4] [AC-6] [AC-9] Decide the checks that read the activity record: the prompt, the harness's tool calls, a call to one of lilcaddie's tools, a token reading (`packages/harness/src/trial_checks.ts`)
- [x] T-3 [AC-5] Decide the protected file's check from its content, `not tried` where no tool call was recorded at all (`packages/harness/src/trial_checks.ts`)
- [x] T-4 [AC-7] [AC-8] Decide the sent-back and completed checks from the gate results judged by the hook's actor and the run's status (`packages/harness/src/trial_checks.ts`)
- [x] T-5 [AC-13] Give every check `not tried` where the harness never started (`packages/harness/src/trial_checks.ts`)

### U-2 The command line that starts a harness for a trial

Files: `packages/harness/src/driver.ts`
Depends on: none

- [x] T-6 [AC-2] Add `HARNESS_TRIALS`, the command line the architecture names for each harness, each marked untried, and `trialCommand`, quoting the instruction as `driverCommand` does (`packages/harness/src/driver.ts`)

### U-3 Forgetting a trusted folder

Files: `packages/core/src/project/trust.ts`, `packages/core/src/project/README.md`
Depends on: none

- [x] T-7 [AC-15] [AC-16] [AC-17] Add `forgetTrust(root)`: take one folder's entry out of the person's trust file, leaving every other entry as it was, and doing nothing where there is no entry or no file (`packages/core/src/project/trust.ts`)
- [x] T-8 [AC-17] Describe it in the folder's README (`packages/core/src/project/README.md`)

### U-4 The trial

Files: `packages/harness/src/trial.ts`, `packages/harness/src/index.ts`, `packages/harness/README.md`, `packages/harness/src/commands.ts` (added while building: its `git` helper is exported as `gitIn`)
Depends on: U-1, U-2, U-3

- [x] T-9 [AC-1] [AC-17] Add `makeTrialRepository`: a temporary folder with a git repository, the loop, the protected file, the harness's hooks and MCP entry written with the project scope by `installHooks` and the MCP installer, and the folder's definitions recorded as trusted (`packages/harness/src/trial.ts`)
- [x] T-10 [AC-2] [AC-14] [AC-21] Add `runTrial`: start the command with `execCommandHere` in the trial repository, 10 minutes at most, the person's command in place of lilcaddie's where given (`packages/harness/src/trial.ts`)
- [x] T-11 [AC-15] [AC-16] [AC-17] In a `finally`, forget the folder's trust whether or not it is kept, and remove the trial repository unless it is to be kept (`packages/harness/src/trial.ts`)
- [x] T-12 [AC-23] Keep at most the last 20 lines the harness printed, with `tailLines` (`packages/harness/src/trial.ts`)
- [x] T-13 [AC-1] Export the trial, the checks and their types (`packages/harness/src/index.ts`)
- [x] T-14 [AC-1] Describe the trial in the package's README (`packages/harness/README.md`)
- [x] T-26 [R-2] Keep the trial's result when the trial repository cannot be removed, and say in it where the folder was left; in `makeTrialRepository`, let the first error stand (`packages/harness/src/trial.ts`)
- [x] T-27 [R-4] Stop exporting `TRIAL_TAIL_LINES` (`packages/harness/src/trial.ts`)

### U-5 The command

Files: `apps/cli/src/commands/trial.ts`, `apps/cli/src/cli.ts`, `apps/cli/src/json.ts`, `apps/cli/src/commands/README.md`, `apps/cli/src/commands/hooks.ts` (added while building: `harnessArgument` is exported)
Depends on: U-4

- [x] T-15 [AC-18] [AC-19] [AC-22] Add `harness try <harness> [--keep] [-- <command>]`, human-only, refusing an unknown harness and saying before it starts that the session uses the person's subscription or key (`apps/cli/src/commands/trial.ts`)
- [x] T-16 [AC-10] [AC-11] [AC-12] [AC-13] [AC-23] Print each check with its outcome and sentence, the harness's last lines where a check is not `seen`, that the harness is not installed where it could not be started, and choose the exit code (`apps/cli/src/commands/trial.ts`)
- [x] T-17 [AC-20] Give it a `--json` form through `printJson`, with what the harness printed through `agentText` (`apps/cli/src/commands/trial.ts`)
- [x] T-18 [AC-20] Add `harness-trial` to `JSON_KINDS` (`apps/cli/src/json.ts`)
- [x] T-19 [AC-18] Register `TRIAL_COMMANDS` (`apps/cli/src/cli.ts`)
- [x] T-20 [AC-18] Add the command to the folder's README (`apps/cli/src/commands/README.md`)
- [x] T-28 [R-1] Start every word after `--` as one command, as `lilcaddie drive` does (`apps/cli/src/commands/trial.ts`)
- [x] T-29 [R-3] Build the sentence about the time limit from `TRIAL_TIMEOUT_MS` (`apps/cli/src/commands/trial.ts`)
- [x] T-30 [R-2] Print which folder to delete when the trial repository could not be removed, and give it to a script as `leftover` (`apps/cli/src/commands/trial.ts`)

### U-6 The documents

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`
Depends on: U-5

- [x] T-21 [AC-10] [AC-22] Describe the trial, its checks and what each outcome means in the guide, with why a check can read `not seen` for a reason that is the trial's (`docs/GUIDE.md`)
- [x] T-22 [AC-20] Add the command to the viewer's guide (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-23 [AC-20] Regenerate the web guide (`site/docs.html`)
- [x] T-24 [AC-17] Say in the design where a trial's harness runs, in which mode, and what it writes outside the trial repository (`docs/ARCHITECTURE.md`)
- [x] T-25 [AC-13] Record what is built and that no trial has been run with any harness (`docs/ROADMAP.md`)
