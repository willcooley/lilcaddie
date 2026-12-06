# A trial's cleanup fails when the trust record cannot be changed — plan

## Review of inputs

- root-cause.md against bug.md: the unguarded `forgetTrust` at `packages/harness/src/trial.ts:100` explains both symptoms, the folder left behind and the trial's own error replaced. No conflicts.
- tests.md against bug.md: AC-1 and AC-2 each have a failing test in `packages/harness/src/trial.test.ts`. No conflicts.
- Where else: no other place shares the mistake, so there is no task beyond the one below.

## Approach

In `removeTrialRepository`, catch what `forgetTrust` throws, the way the removal of the folder beside it already catches its own failure, so the function goes on to remove the folder and returns to its caller. Nothing else changes: `forgetTrust`, the lock and the three callers stay as they are.

## Work units

### U-1 Trial cleanup

Files: `packages/harness/src/trial.ts`
Depends on: none

- [x] T-1 [AC-1] [AC-2] Catch a failure of `forgetTrust` in `removeTrialRepository` so the folder is still removed and the caller's own error is the one thrown (`packages/harness/src/trial.ts`)
- [x] T-2 [R-1] Have `removeTrialRepository` say whether the agreement was taken back, with `runTrial` giving the folder in a new `stillAgreed` of `TrialResult`, `null` when it was forgotten (`packages/harness/src/trial.ts`)

### U-2 What the command says

Files: `apps/cli/src/commands/trial.ts`
Depends on: U-1

- [x] T-3 [R-1] Print a line from `trialLines` naming the entry to remove when `stillAgreed` is set (`apps/cli/src/commands/trial.ts`)
- [x] T-4 [R-1] Carry `stillAgreed` in the `--json` answer of `harness try` (`apps/cli/src/commands/trial.ts`)
