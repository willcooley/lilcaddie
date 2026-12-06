# trial-cleanup-trust-lock — bug report

**Reported:** A trial's cleanup fails on the trust record's lock: removeTrialRepository calls forgetTrust unguarded, so E_CONCURRENT or E_STORE leaves the trial folder behind and, from makeTrialRepository's catch, replaces the error that failed the trial.

**Run:** r_mxb27tx4f66f08 · **Status:** completed · **Severity:** low

**Fix:** A trial's cleanup no longer fails when the agreement cannot be forgotten: the folder is still removed, the trial's own result or error is what the caller gets, and the result and harness try say when the trial repository is still agreed to.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Bug report
 - custom:doc-complete: PASS — docs/bugs/trial-cleanup-trust-lock/bug.md is complete.
 - output:slug: PASS — slug = "trial-cleanup-trust-lock"
 - output:severity: PASS — severity = "low"
 - output:has_ui: PASS — has_ui = false
- [passed] Reproduce
 - custom:doc-complete: PASS — docs/bugs/trial-cleanup-trust-lock/tests.md is complete.
 - trace:AC:bug>tests: PASS — All 2 AC item(s) from docs/bugs/trial-cleanup-trust-lock/bug.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:reproduction: PASS — 1 "reproduction" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Root cause
 - custom:doc-complete: PASS — docs/bugs/trial-cleanup-trust-lock/root-cause.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - protect: PASS — No file matches docs/bugs/*/proof/**, then or now, so there was nothing to protect. A file added there would be caught; files under node_modules, .git and other skipped folders are never looked at.
- [passed] Plan
 - custom:doc-complete: PASS — docs/bugs/trial-cleanup-trust-lock/plan.md is complete.
 - custom:units-isolated: PASS — 2 work unit(s) own 2 file(s), none shared.
 - trace:AC:bug>plan: PASS — All 2 AC item(s) from docs/bugs/trial-cleanup-trust-lock/bug.md are covered.
 - protect: PASS — No file matches docs/bugs/*/proof/**, then or now, so there was nothing to protect. A file added there would be caught; files under node_modules, .git and other skipped folders are never looked at.
- [passed] Fix
 - custom:units-isolated: PASS — 2 work unit(s) own 2 file(s), none shared.
 - custom:tasks-done: PASS — All 4 task(s) are done.
 - trace:R:review>plan: PASS — All 1 R item(s) from docs/bugs/trial-cleanup-trust-lock/review.md are covered.
 - output:summary: PASS — summary = "A trial's cleanup no longer fails when the agreement cannot be forgotten: the folder is still removed, the trial's own result or error is what the caller gets, and the result and harness try say when the trial repository is still agreed to."
 - protect: PASS — 206 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 206 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/bugs/trial-cleanup-trust-lock/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 206 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/bugs/trial-cleanup-trust-lock/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 2 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 206 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 206 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/bugs/trial-cleanup-trust-lock/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 206 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/bugs/trial-cleanup-trust-lock/audit.md is complete.
 - trace:AC:bug>audit: PASS — All 2 AC item(s) from docs/bugs/trial-cleanup-trust-lock/bug.md are covered.
 - custom:tasks-done: PASS — All 4 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 206 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:bug-report: PASS — docs/bugs/trial-cleanup-trust-lock/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 206 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "report" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "reproduce" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "root-cause" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) When a trial's cleanup cannot forget the agreement, is that reported or passed over? → Passed over: the failure is caught and the cleanup goes on, with nothing added to the trial's result. — The plan asks only that the folder is removed and the caller's own error kept. What stays is an entry in trusted.json for a deleted folder, or with --keep for a folder whose definitions lilcaddie wrote, tied to their digest. Reporting it would add a field to TrialResult and a line to the CLI, which no criterion asks for; it can be added later without undoing this.
- (policy, two-way, applied) After gates on "fix" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:reproduce — Gates failed 2 times; returning to phase "reproduce". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "reproduce" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "root-cause" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) When a trial's cleanup cannot forget the agreement, is that reported or passed over? (asked again after review finding R-1) → Reported: the trial's result names the folder in stillAgreed, and harness try prints a line and carries it in --json. Where the trial throws, only the trial's own error is given. — Review R-1: passing it over left a kept folder agreed to with nothing said. This replaces the earlier decision d_mxb2ktlmf1224f. It adds one field to TrialResult and to the harness-trial JSON document, which is additive and can be taken out again.
- (policy, two-way, applied) After gates on "fix" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How is the Gitleaks false positive on the built diagram library dealt with? → A .gitleaksignore at the repository root with the two fingerprints and their reason. — The owner chose it on 2026-12-05 when asked. It is the tool's documented way, names two findings and nothing wider, and leaves the scanner's command as it is. Deleting the file undoes it.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- reproduce · reproduction: Two new tests in packages/harness/src/trial.test.ts fail: runTrial throws E_CONCURRENT from removeTrialRepository's forgetTrust when trusted.json.lock is held
- root-cause · investigation: forgetTrust at trial.ts:100 is outside the try that guards removal; guarding it for one run made all 21 trial tests pass
- run-tests · test-run: pnpm run test exit 0: 206 test files passed across 6 packages, none failed
- review · review: Read the diff of trial.ts and trial.test.ts against 89a936b and the run's documents: one Important finding (R-1, failure to forget is ignored and not reported), verdict changes
- reproduce · reproduction: Return visit for R-1: three tests added and one extended in trial.test.ts and cli_trial.test.ts; the four fail until the result reports stillAgreed
- root-cause · investigation: Return visit: no review finding concerns root-cause.md; nothing changed
- run-tests · test-run: pnpm run test exit 0 after the second fix: 206 test files, 3215 tests passed, none failed or skipped
- review · review: Second visit: read the whole diff of trial.ts (harness and cli) and both test files against 89a936b; R-1 closed, one Minor (R-2) left; verdict approve
- security · security-scan: semgrep exit 0 (265 rules, 1063 files, 0 findings); trivy exit 0 (none); gitleaks exit 1: 2 generic-api-key false positives in git-ignored build output (packages/viewer/web/diagrams.js:597 and its copy in apps/cli/dist), not in this change. Verdict not set: waits on the owner
- security · security-scan: After .gitleaksignore (owner's decision): semgrep exit 0, trivy exit 0, gitleaks exit 0 (no leaks found)
- accessibility · accessibility-check: No user interface
- verify · verification: AC-1, AC-2 and R-1 observed through their tests (23, 18 and 16 passed in the three files); a trial by hand was refused to an agent (E_HUMAN_ONLY) and is not done

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
