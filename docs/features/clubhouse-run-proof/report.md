# clubhouse-run-proof — feature report

**Goal:** The page of a run in Clubhouse shows what its record already proves about people's part in it: each approval, waiver and break-glass, with when it happened and the phase or check it was about, and it tells a check that must pass from one that only advises, so that a failing advisory check no longer makes its phase look failed there or in the bars of phases elsewhere.

**Run:** r_my8y9iwo2b000d · **Status:** completed · **Risk:** medium

**Summary:** The page of a run shows its approvals, waivers and break-glasses, and an advisory check that fails no longer fails its phase.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/idea.md is complete.
 - output:slug: PASS — slug = "clubhouse-run-proof"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/spec.md is complete.
 - output:has_ui: PASS — has_ui = true
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/plan.md is complete.
 - custom:units-isolated: PASS — 2 work unit(s) own 10 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 29 AC item(s) from docs/features/clubhouse-run-proof/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 2 OPT item(s) from docs/features/clubhouse-run-proof/research.md are covered.
 - custom:units-isolated: PASS — 2 work unit(s) own 10 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 29 AC item(s) from docs/features/clubhouse-run-proof/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 117 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 29 AC item(s) from docs/features/clubhouse-run-proof/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 2 work unit(s) own 10 file(s), none shared.
 - custom:tasks-done: PASS — All 25 task(s) are done.
 - trace:R:review>plan: PASS — All 3 R item(s) from docs/features/clubhouse-run-proof/review.md are covered.
 - output:summary: PASS — summary = "The page of a run shows its approvals, waivers and break-glasses, and an advisory check that fails no longer fails its phase."
 - protect: PASS — 411 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 411 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 411 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 411 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/accessibility.md is complete.
 - custom:accessibility-check: PASS — No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.
 - custom:output-equals: PASS — accessibility_verdict is "pass".
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "pass"
 - protect: PASS — 411 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — 13 real screenshot(s) in docs/features/clubhouse-run-proof/screenshots/. No command is set to take them, so that they show this work rests on the agent's word.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 411 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/clubhouse-run-proof/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 29 AC item(s) from docs/features/clubhouse-run-proof/spec.md are covered.
 - custom:tasks-done: PASS — All 25 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 411 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/clubhouse-run-proof/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 411 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How is the list of acts drawn? → OPT-1: an ordered list made with the kit the page has — A run has a handful of acts, and the phases of the same page are such a list already.
- (agent, two-way, applied) How do the acts reach the page? → In the answer for one run — The record is loaded and read for that answer anyway; the page and the server ship together.
- (agent, two-way, applied) Who decides how a phase stands? → The page, in standingOf, from a required flag the server gives — The page decides it today in one function that the bars share.
- (agent, two-way, applied) When is a check advisory? → Only where the record says enforced: false — Taking a real failure for advice is the worse mistake.
- (agent, two-way, applied) What does the page say of standing waivers? → Always, that they are not in a run's record — Without it a run that used one looks like a run that used none.
- (agent, two-way, applied) Which name is shown for who acted? → The one in the record, unchanged — Clubhouse cannot match it to a person, and a prettier name claims more than is known.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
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

- investigate · investigation: Read how a record, the server and the page treat acts and advisory checks; ran the page's 66 tests of it
- research · research: Compared a list made with the kit to a timeline package, and read how GitLab shows a job that is allowed to fail
- tests · test-run: New tests fail because the server gives no acts and the page shows none: Kotlin 27 of 52 fail, the page 26 of 93
- tests · test-run: One wrong test corrected; with the code in place the 52 server tests of these four classes and all 1638 page tests pass
- run-tests · test-run: All suites run fresh: 11,137 TypeScript tests passed, 27 skipped, 0 failed; 861 Kotlin tests passed, 0 failed
- review · review: Read the whole diff line by line and looked at the page in a browser; verdict changes, for R-1 to R-3
- tests · test-run: After the review: two sentences changed in the tests fail until the page says them; two new tests of existing behaviour pass
- run-tests · test-run: pnpm run test exits 0. Only the page's package changed since the last fresh run of all: its 1,640 tests ran anew and pass; the other suites' results are that run's, by Turborepo's cache
- review · test-run: Correction to #8: the Kotlin suite ran anew too, and passed; 11,139 TypeScript tests pass in all
- review · review: Second visit: R-1 to R-3 closed, no new finding; verdict approve
- security · security-scan: semgrep, trivy and gitleaks exit 0 with no findings; the four files not yet in git were scanned apart with semgrep: none
- accessibility · accessibility-check: axe-core, WCAG 2.2 AA: no violation in five states of the run's page, light and dark; keyboard, tree, contrast, 320 wide and 200% zoom pass
- verify · verification: All 29 criteria observed on the built server in Chrome, one real run among the records; pnpm verify exits 0
- verify · visual-review: Visual review of the page of a run: 13 screenshots, 1 minor finding, passes

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
