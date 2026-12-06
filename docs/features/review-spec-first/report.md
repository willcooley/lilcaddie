# review-spec-first — feature report

**Goal:** Split the flows' code review into two passes: does the change meet the spec, and only then is the code good.

**Run:** r_mxb6ts11ba36c1 · **Status:** active · **Risk:** medium

**Summary:** The code review of the feature, bug, migration and debt flows is done in two stages, spec compliance for every criterion and then code quality, held by a new spec-compliance gate.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/review-spec-first/idea.md is complete.
 - output:slug: PASS — slug = "review-spec-first"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/review-spec-first/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/review-spec-first/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/review-spec-first/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/review-spec-first/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/review-spec-first/plan.md is complete.
 - custom:units-isolated: PASS — 3 work unit(s) own 18 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 18 AC item(s) from docs/features/review-spec-first/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/review-spec-first/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/review-spec-first/research.md are covered.
 - custom:units-isolated: PASS — 3 work unit(s) own 18 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/review-spec-first/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 18 AC item(s) from docs/features/review-spec-first/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 39 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/review-spec-first/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 18 AC item(s) from docs/features/review-spec-first/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 3 work unit(s) own 20 file(s), none shared.
 - custom:tasks-done: PASS — All 23 task(s) are done.
 - trace:R:review>plan: PASS — All 2 R item(s) from docs/features/review-spec-first/review.md are covered.
 - output:summary: PASS — summary = "The code review of the feature, bug, migration and debt flows is done in two stages, spec compliance for every criterion and then code quality, held by a new spec-compliance gate."
 - protect: PASS — 217 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 217 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/review-spec-first/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 217 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/review-spec-first/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 217 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 217 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/review-spec-first/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 217 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/review-spec-first/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 18 AC item(s) from docs/features/review-spec-first/spec.md are covered.
 - custom:tasks-done: PASS — All 23 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 217 protected file(s) unchanged.
- [current] Shipping approval


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How is the code review split into spec compliance first and code quality second? → OPT-1: one review phase whose review.md has "Spec compliance" (each criterion met or not met) before "Code quality", held by a new gate spec-compliance — A gate can hold the order (every criterion answered, none unmet, code quality not skipped once all are met) without adding a phase, a route and many counts to four flows; the same session would do both phases anyway. One gate file and one gate line in reviewLoop to undo. Two phases may earn their cost once each stage gets a fresh reviewer.
- (agent, two-way, applied) Where do the section names and the "Not reviewed" words live? → Once, in feature-specs.cjs as COMPLIANCE_SECTION, QUALITY_SECTION and NOT_REVIEWED, used by the skill template and passed to the gate as options by gatesFor in lib.cjs — The skill needs them and feature-specs.cjs cannot require lib.cjs (which requires it), as with CLARIFY_CATEGORIES; the gate file is copied into projects and takes them as options. One source for skill, doc-complete sections and gate.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 2) → goto:plan — Gates failed 2 times; returning to phase "plan". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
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

## Evidence

- investigate · investigation: Read reviewLoop, emit and reworkRoute in lib.cjs, SPECS.review in feature-specs.cjs, REVIEW_STEPS in practices.cjs, the bug/migration/debt replacements and review phases, criteria-verifiable.mjs and the flows.test.ts drives
- research · research: Searched how others split review into spec compliance then code quality: Superpowers' subagent-driven-development (two reviewers in order) and vendor review checklists (requirements first, send back if unmet). No package applies: gates import nothing.
- tests · test-run: New tests fail before the code: 37 failed, 166 passed in gate_spec_compliance, flows_trace, false_blocks and flows tests
- implement · wrong-test: flows.test.ts:2719 writes review.md in the old form (Scope, Findings, Verdict) on the bug flow's second review; it needs Spec compliance and Code quality. And security.cjs, owned by no unit, had to change to keep the security review single-stage.
- tests · test-run: Return visit: fixed the bug flow's second review (flows.test.ts:2719) to the new form and added a test holding the security review to one stage; it fails without the security.cjs change and passes with it. Four files: all pass.
- run-tests · test-run: Whole suite, fresh: 13 of 13 tasks pass, 3,431 tests, none failed. Run with ~/.lilcaddie/bin taken off the PATH, because one doctor test reads the real PATH (known on this machine).
- review · review: Read the whole diff against spec, plan and architecture: all 18 criteria met; two Important findings (R-1 test files fail prettier --check; R-2 GUIDE lacks the two-stage review). Verdict changes.
- tests · test-run: Return after review (R-1): formatted gate_spec_compliance.test.ts and flows_trace.test.ts with Prettier; both pass, 50 tests.
- run-tests · test-run: pnpm verify exits 0 after the review's fixes: 27 of 27 tasks, 3,431 tests passed, format clean. Run with ~/.lilcaddie/bin off the PATH (the doctor test reads the real PATH).
- review · review: Second visit: read the diff since the first review (test formatting, GUIDE paragraph, plan tasks); R-1 and R-2 fixed, all 18 criteria met, pnpm verify exits 0. Verdict approve.
- security · security-scan: Semgrep, Trivy and Gitleaks over the worktree: all exit 0, no findings.
- accessibility · accessibility-check: Not applicable: has_ui is false. The change is a gate file, flow scripts, generated skill and loop text, and documentation; no screen of the viewer or the web page changes.
- verify · verification: Installed the flows into a temp project from the built harness and ran the installed spec-compliance gate on four reviews per flow: in feature, bug, migration and tech-debt it refused the unanswered, not-met and skipped reviews with the right messages and passed the sound one; the security review has no new gate and an unchanged skill.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
