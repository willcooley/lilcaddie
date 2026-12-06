# A trial's cleanup fails when the trust record cannot be changed — root cause

## Cause

`removeTrialRepository` in `packages/harness/src/trial.ts` calls `forgetTrust(root)` on line 100 as its first statement, outside the `try` that guards the removal of the folder on lines 102 to 108. It treats forgetting as something that cannot fail.

`forgetTrust` (`packages/core/src/project/trust.ts:234`) can fail: when the record names the repository it goes through `changeTrust`, which takes the lock in `withTrustLock` and throws `E_CONCURRENT` after 20 tries when `trusted.json.lock` is held, or `E_STORE` when the lock or the record cannot be written. A trial's repository is always named in the record, because `makeTrialRepository` calls `recordTrust` for it.

The chain to the symptom: the throw on line 100 leaves `removeTrialRepository` before the folder is removed, so the folder stays. `runTrial` calls `removeTrialRepository` in three places (`trial.ts:226` and `:229`, and `makeTrialRepository` at `:160`); in the two that sit in a `catch`, the new throw replaces the error being handled, because `throw error` on the next line is never reached.

Confirmed by wrapping line 100 in `try { … } catch {}` for one run: all 21 tests of `trial.test.ts` passed, the two new ones included. The change was undone.

## Why it was not caught

`trial.test.ts` tests a removal that fails (the `remove` option that throws) but never a `forgetTrust` that fails, and until the change on this branch there was little to make it fail: it read and wrote the file with no lock, so only a folder that could not be written to would throw. The lock, and `E_CONCURRENT` with it, came with the commit this branch carries (89a936b), whose tests in `packages/core/src/project/trust.test.ts` cover `forgetTrust` itself and not its callers. Code review of that commit found it.

## Where else

Searched for `forgetTrust` and `recordTrust` in `apps/**/*.ts` and `packages/**/*.ts` outside tests and `trust.ts`: `forgetTrust` is called only at `packages/harness/src/trial.ts:100`. `recordTrust` is called at `packages/harness/src/trial.ts:149`, `apps/cli/src/commands/approval.ts:184` and `packages/viewer/src/act.ts:51`; in each the agreement is the thing being done, not a cleanup after it, so a failure there should reach the person and does. None found with the same mistake.

## Blast radius of the fix

`removeTrialRepository` is not exported; its three callers are all in `trial.ts` (`makeTrialRepository`'s `catch`, and `runTrial`'s `catch` and its return). `runTrial` and `makeTrialRepository` are called by `lilcaddie trial` in `apps/cli`. A fix inside `removeTrialRepository` changes one thing a caller can see: a trial whose record could not be changed now ends with its result, or its own error, where it used to throw the record's. What it leaves is an entry in `trusted.json` for a folder that has been deleted, or, with `--keep`, for the kept folder, whose definitions lilcaddie itself wrote and whose digest the entry is tied to.
