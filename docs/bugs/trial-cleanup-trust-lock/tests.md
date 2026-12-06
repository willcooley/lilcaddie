# A trial's cleanup fails when the trust record cannot be changed — reproduction

## Reproduction

- AC-1 `packages/harness/src/trial.test.ts` — "removes the trial repository and gives the result when the record of what was agreed to cannot be changed"
- AC-2 `packages/harness/src/trial.test.ts` — "reports why the trial failed part-way, not that the record of what was agreed to could not be changed"
- R-1 `packages/harness/src/trial.test.ts` — "says the trial repository is still agreed to when the record of what was agreed to cannot be changed"
- R-1 `packages/harness/src/trial.test.ts` — "names no repository as still agreed to when the trial repository was forgotten"
- R-1 `apps/cli/src/cli_trial.test.ts` — "says which entry to remove when the trial repository is still agreed to"
- R-1 `apps/cli/src/cli_trial.test.ts` — "prints one versioned document for a script, and nothing else" (an existing test, which now expects `stillAgreed` in the document)

The first two and the first R-1 test hold the lock by creating `trusted.json.lock` in the stubbed home from the trial's `onReady`, after the trial repository has been agreed to.

## Observed failure

AC-1: `runTrial` rejects in place of giving its result:

```
LilCaddieError: Another lilcaddie is changing C:\Temp\lilcaddie-home-u6y3Z7\.lilcaddie\trusted.json, so it was left as it is.
 ❯ forgetTrust ../core/src/project/trust.ts:237:3
 ❯ removeTrialRepository src/trial.ts:100:3
 ❯ runTrial src/trial.ts:229:31
```

AC-2: the error thrown is the cleanup's, not the trial's:

```
AssertionError: expected 'Another lilcaddie is changing C:\Temp…' to be 'stopped part-way' // Object.is equality
```

## Other tests

`packages/harness/src/trial.test.ts` run by itself: 2 failed (the two above), 19 passed, the 19 being every test that was there before. Lint and typecheck of `@lilcaddie/harness` pass with the new tests. The whole suite was not run by hand in this phase; it passed in CI on this branch's commit before these tests were added, and the phase's gate runs it.

Return visit, after the code review's R-1: the four R-1 tests above were added or extended, and fail until the trial's result says what is still agreed to: `expected undefined to be 'C:\Temp\lilcaddie-trial-tmp-AFuNPr\li…'`, `expected undefined to be null`, `expected { …(10) } to deeply equal { …(11) }` and `expected 'claude honoured every check.' to be 'The trial repository is still agreed …'`. With them, `trial.test.ts` has 2 failed and 21 passed, and `cli_trial.test.ts` 2 failed and 16 passed. The two AC tests pass, the first fix being in place. No existing test was weakened; the helper that builds a result in `cli_trial.test.ts` gained the new field.
