# A trial's cleanup fails when the trust record cannot be changed — audit

## Traceability

| Criterion | Tasks                     | Tests                                                                                                                                                          | Verified by                                    | Met? |
| --------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ---- |
| AC-1      | T-1, T-2 (`plan.md`, U-1) | `packages/harness/src/trial.test.ts`: "removes the trial repository and gives the result when the record of what was agreed to cannot be changed" (`tests.md`) | `verification.md`, functional checks, row AC-1 | yes  |
| AC-2      | T-1 (`plan.md`, U-1)      | `packages/harness/src/trial.test.ts`: "reports why the trial failed part-way, not that the record of what was agreed to could not be changed" (`tests.md`)     | `verification.md`, functional checks, row AC-2 | yes  |

The fix is at the cause `root-cause.md` names: the call to `forgetTrust` in `removeTrialRepository` no longer throws out of the cleanup, for all three callers.

## Deviations

- Verification is by the tests, not by a trial run by hand: making a trial repository is refused to an agent (`E_HUMAN_ONLY`), and that was not worked round. `verification.md` says so and gives the command for a person's own try, which is not done.
- `bug.md` was corrected in the reproduce phase, after the report phase had passed: its steps and AC-2 first described a failure while the trial repository was being made, which cannot be brought about from outside, and now describe a trial that fails part-way. The cleanup that is fixed is the same one in both.
- The plan's "Approach" says nothing but the catch changes. After review finding R-1 the change is larger, by tasks T-2 to T-4: `TrialResult` has a new `stillAgreed`, and `lilcaddie harness try` prints a line for it and carries it in its `--json` document. `root-cause.md`, under "Blast radius of the fix", was written before that and does not mention the new field.
- Review R-1 (Important): the first fix ignored the failure. Resolved by T-2, T-3 and T-4 and their tests; the second review closed it.
- Review R-2 (Minor): the printed path may differ in letter case from the record's key on Windows. Left, and noted.
- Security SEC-1 and SEC-2 (Low): accepted. SEC-3 (Low): a Gitleaks false positive in build output, not in this change, suppressed by fingerprint in a new `.gitleaksignore` at the repository root on the owner's decision. That file is outside the plan's work units.
- The first decision recorded in the fix phase (to pass the failure over) was replaced by a second (to report it).

## Verdict

pass — both criteria have a task, a test and a verification that can be pointed to, and the one Important review finding is resolved.
