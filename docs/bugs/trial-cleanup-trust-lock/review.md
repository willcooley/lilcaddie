# A trial's cleanup fails when the trust record cannot be changed — code review

## Scope

Second visit. The working tree against commit 89a936b: `packages/harness/src/trial.ts`, `apps/cli/src/commands/trial.ts`, and the tests added to `packages/harness/src/trial.test.ts` and `apps/cli/src/cli_trial.test.ts`. Read against `bug.md`, `root-cause.md` and `plan.md` in this folder, and against `forgetTrust`, `rootKey` and `withTrustLock` in `packages/core/src/project/trust.ts`.

## Findings

| ID  | Severity  | Where                                  | Problem                                                                                                                                                                                                                                                                                                    | Recommendation                                                                                                                                                                 |
| --- | --------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R-1 | Important | `packages/harness/src/trial.ts:98-106` | Closed on this visit. On the first visit the failure of `forgetTrust` was caught and ignored. Now `forgotten` turns it into `stillAgreed` on the trial's result, `trialLines` prints a line naming the entry to remove, and the `--json` answer carries it; tests in both packages hold each of the three. | Nothing more to do.                                                                                                                                                            |
| R-2 | Minor     | `apps/cli/src/commands/trial.ts:60-64` | The line tells the person to remove `<folder>` from `trusted.json`, giving the folder as the trial made it. On Windows the record's key is that path in lower case (`rootKey`, `packages/core/src/project/trust.ts:57`), so the two differ in the case of their letters.                                   | Leave it: the entry is the only one under the temporary folder with that name, and printing the key would mean exporting `rootKey` from core for one message. Noted for later. |

Passes 1 to 10 on the code as it is now found nothing Critical or Important. Each criterion is met and held by a test that fails if the `try` in `forgotten` is removed. The new tests compare exact values: the folder itself, `null`, the whole JSON document, the whole line. `TrialCleanup` and `forgotten` are used and not exported, and nothing outside the diff already does their job. Where a trial throws, the cleanup's answer is not used and the trial's own error is thrown, which is what AC-2 asks; a kept folder is then still agreed to without a line saying so, since only one error can be thrown.

## Verdict

approve — no Critical or Important finding is open; R-2 is Minor and is left.
