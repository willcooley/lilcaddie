# pr-ready-gate — feature report

**Goal:** A shipped gate judges a pull request: it passes only when the branch's pull request has every check passing and no review asking for changes, and its message names what failed so the agent can go back to work.

**Run:** r_mx89mkpp5fa555 · **Status:** completed · **Risk:** low

**Summary:** lilcaddie ships a gate, pr-ready, that passes a phase only when the branch's pull request has every check passed, no reviewer asking for changes and no conflict; it asks GitHub's gh through two read-only commands and reports what it cannot read as not judged.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/idea.md is complete.
 - output:slug: PASS — slug = "pr-ready-gate"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/impact.md is complete.
 - output:risk: PASS — risk = "low"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/plan.md is complete.
 - custom:units-isolated: PASS — 4 work unit(s) own 10 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 21 AC item(s) from docs/features/pr-ready-gate/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/pr-ready-gate/research.md are covered.
 - custom:units-isolated: PASS — 4 work unit(s) own 10 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 21 AC item(s) from docs/features/pr-ready-gate/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 6 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 21 AC item(s) from docs/features/pr-ready-gate/spec.md are covered.
 - custom:tests-run: PASS — `pnpm run test` fails (exit 1), as it should before the work is done. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 4 work unit(s) own 10 file(s), none shared.
 - custom:tasks-done: PASS — All 18 task(s) are done.
 - trace:R:review>plan: PASS — review.md is not written yet, so there is nothing to trace.
 - output:summary: PASS — summary = "lilcaddie ships a gate, pr-ready, that passes a phase only when the branch's pull request has every check passed, no reviewer asking for changes and no conflict; it asks GitHub's gh through two read-only commands and reports what it cannot read as not judged."
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/pr-ready-gate/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 21 AC item(s) from docs/features/pr-ready-gate/spec.md are covered.
 - custom:tasks-done: PASS — All 18 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/pr-ready-gate/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 159 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How does the gate learn a pull request's state? → OPT-1: the code host's own tool, gh, through two read-only commands in the loop file. — A shipped gate may import nothing, credentials stay in the tool, and another host can stand in by changing two lines.
- (agent, two-way, applied) What does the gate do with an answer it cannot read? → Reports itself as not judged (evaluated: false), never as failed. — A gate that fails correct work costs more than one that misses a fault.
- (agent, two-way, applied) What does an unfinished check do? → Fails the gate as not yet ready unless the loop sets waitMinutes, up to 30, during which the gate asks again every 30 seconds. — An agent told 'not yet' tries again; a wait inside the gate saves attempts where a loop prefers it.
- (agent, two-way, applied) Does the gate ship inside a flow? → No: it is installed with every flow and used by none; a person adds the phase. — A pull request is not part of every project's way of working, and the gate does not open one.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → escalate — Every other gate passes; this phase needs human approval before the loop may continue. Failing: approval.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- investigate · investigation: The 16 existing gate tests pass; gh 2.106.0 was run against a public pull request to read the shape of its answers.
- research · research: The code host's own tool (gh) recommended over a client library or direct calls: a shipped gate may import nothing, and credentials stay out of lilcaddie.
- tests · test-run: 31 tests fail because the gate does not exist: 30 in gate_pr_ready.test.ts (the module cannot be imported) and the installed-gates list in flows.test.ts; 115 existing tests in those files pass. Lint and typecheck are clean on the new tests.
- run-tests · test-run: pnpm verify exits 0: every test passes; build, typecheck, lint and format clean.
- review · review: Read the whole diff against spec, architecture, plan and ENGINEERING.md; searched the shared gates for existing helpers before accepting the three new ones; pnpm verify exits 0 (2,472 tests). Verdict: approve, five Minor findings.
- security · security-scan: gitleaks 0, trivy 0, semgrep 0 (265 rules, 793 files, 0 findings) in the worktree, the new files included.
- accessibility · accessibility-check: Not applicable: has_ui is false. The change is a gate and its documents.
- verify · verification: The gate judged real pull requests of cli/cli through gh, read-only: a merged one passed; one with a failing check failed naming it and its address; an approved one with a conflict failed on the conflict; a number that does not exist was not judged. Fourteen criteria rest on tests with recorded answers; a ready pull request was not seen for real.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
