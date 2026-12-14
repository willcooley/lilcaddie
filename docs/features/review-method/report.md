# review-method — feature report

**Goal:** The review method on the record: a code review's evidence states how the review was made (by a separate session that did not write the code, or by the session that wrote it), a review made by the authoring session is marked as degraded wherever the review is shown, and the reviewer's own judgment is recorded before the deterministic findings (scanner and gate output) are shown to it.

**Run:** r_mxlb8jd48e0403 · **Status:** completed · **Risk:** medium

**Summary:** Evidence can state how it was made (separate or author); an author record carries a caveat, a gate can require the method and refuse the caveat, and a review that states its method is answered with what the run's checks let through.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/review-method/idea.md is complete.
 - output:slug: PASS — slug = "review-method"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/review-method/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/review-method/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/review-method/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/review-method/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/review-method/plan.md is complete.
 - custom:units-isolated: PASS — 6 work unit(s) own 45 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 28 AC item(s) from docs/features/review-method/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/review-method/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/review-method/research.md are covered.
 - custom:units-isolated: PASS — 6 work unit(s) own 45 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/review-method/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 28 AC item(s) from docs/features/review-method/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 54 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/review-method/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 28 AC item(s) from docs/features/review-method/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 6 work unit(s) own 48 file(s), none shared.
 - custom:tasks-done: PASS — All 34 task(s) are done.
 - trace:R:review>plan: PASS — All 8 R item(s) from docs/features/review-method/review.md are covered.
 - output:summary: PASS — summary = "Evidence can state how it was made (separate or author); an author record carries a caveat, a gate can require the method and refuse the caveat, and a review that states its method is answered with what the run's checks let through."
 - protect: PASS — 240 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 240 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/review-method/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 240 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/review-method/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 240 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 240 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/review-method/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 240 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/review-method/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 28 AC item(s) from docs/features/review-method/spec.md are covered.
 - custom:tasks-done: PASS — All 34 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 240 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/review-method/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 240 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How is a review's method recorded? → OPT-1: an optional method (separate or author) kept with the evidence record and its evidence.added event, with no dependency and no signed attestation — The record needed is two words and a caveat, the place for them exists, and neither package shows that a reviewer was separate.
- (agent, two-way, applied) How is a review by the session that wrote the work marked as weaker, and is a review without a method refused? → The weakness is the caveat evidence already has; a record without a method is still accepted, and the need for one is a gate option (needsMethod) set in the five shipped loops with a code review — Caveats are already stated by a passing gate and refusable with rejectWeak; refusing the record would break loops people wrote that record review evidence today.
- (agent, two-way, applied) Where do the checks' findings shown after a review come from, and how is the order recorded? → The residue (waivers that set a finding aside in the run, and caveats on the run's evidence) is returned in the answer to the review record; only its size is kept, in the same event; a later review record in the same visit is marked as made after it — The list is derived from records already kept, a new event kind would show as raw text in the viewer, and an earlier review record in the visit is the one ordering lilcaddie can state truthfully.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: custom:tests-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 2) → retry — Gates failed (attempt 2 of 3). Failing: custom:tests-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 3) → goto:implement — Gates failed 3 times; returning to phase "implement". Failing: custom:tests-run.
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

- investigate · investigation: Read how evidence is recorded, held to the ledger, counted by gates and shown in a report; ran the existing tests of recording evidence and of the reviewer's instructions: 3 passed.
- research · research: Compared keeping the review's method as a field by hand with in-toto attestations signed by sigstore or @actions/attest; recommends by hand (OPT-1): no dependency, and neither package shows that a reviewer was separate.
- tests · test-run: The new tests fail before the feature exists: core 12 failed in 3 files (gates_method, evidence_method cannot load ./residue.js, instructions), mcp 6 of 6 failed, cli 5 of 5 failed, harness 15 of 15 failed.
- tests · test-run: Second visit: the four wrong tests in evidence_method.test.ts are corrected and the file passes 27 of 27 against the engine as built; the 15 shipped-flow tests still fail, as that unit is not built yet.
- run-tests · test-run: pnpm verify exits 1: 23 existing tests in packages/harness/src/flows.test.ts fail because they record a review with no method, which the shipped flows now require; everything else passed. The tests are wrong for the new rule and are protected here.
- tests · test-run: Third visit: the eleven places in packages/harness/src/flows.test.ts that record a review now state a method; the file passes 161 of 161 against the flows as built.
- run-tests · test-run: pnpm verify exits 0 after the last edit: 27 of 27 tasks, 3,972 tests passed and 1 skipped, format check clean.
- review · review: Read the whole change against spec.md, plan.md and architecture.md; verdict changes, on R-1 (a waiver's reason printed with control characters kept) and R-2 (the report takes the method from a row not held to its event). Method: author, the session that wrote the code; no separate reviewer was used.
- tests · test-run: Fourth visit: four new tests for the review's R-1 and R-2 fail against the code as it is (control characters kept in the residue's lines; the report says "separate" for a row edited in the database); the new command test for R-8 passes.
- run-tests · test-run: pnpm verify exits 0 after the review's fixes: 3,977 tests passed and 1 skipped, format check clean. The run before it failed on one unrelated harness test (a temp folder that could not be removed) and passed on the rerun.
- review · review: Second visit: read residue.ts and run_artifacts.ts again whole with the six new tests; R-1 and R-2 are closed, eight Minor findings remain (R-3 to R-10); verdict approve. Method: author, the session that wrote the code; no separate reviewer was used.
- security · security-scan: Semgrep (whole tree and the 24 untracked files), Gitleaks and Trivy all exit 0 with no findings; Trivy's first run ended on its own time limit with no finding and its second run was clean.
- accessibility · accessibility-check: Not applicable: has_ui is false. The change adds a field to a tool and a command, a gate option and lines in a rendered report; no screen of the viewer is changed.
- verify · verification: Tried by hand through the built engine and command in two throwaway folders: a review with no method fails a gate that needs one, an author review passes with its caveat stated and is refused under rejectWeak, a separate one passes, the answer lists the checks' residue, the shipped report says how the review was made and whether each record came before or after the residue. A waiver in a residue was not tried by hand (a person's to record); tests cover it.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
