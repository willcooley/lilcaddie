# finding-waivers — feature report

**Goal:** Waivers as records: a finding a gate reports (a scanner's or a grep's) can be waived by a recorded waiver that names the narrowest scope that fits, a reason and who decided; an agent may record only the narrowest scopes and wider ones are a person's command; a gate does not fail on a waived finding, and a report lists waivers that no longer match any finding.

**Run:** r_mxkqgij68dc249 · **Status:** completed · **Risk:** high

**Summary:** A gate that reports its findings one by one sets aside the ones a recorded waiver covers; an agent may waive one finding or one file for its own run through waiver_record, a person records, confirms, refuses and revokes with lilcaddie waive and lilcaddie waiver, and lilcaddie waivers lists them with the unused marked.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/finding-waivers/idea.md is complete.
 - output:slug: PASS — slug = "finding-waivers"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/finding-waivers/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/finding-waivers/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/finding-waivers/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/finding-waivers/impact.md is complete.
 - output:risk: PASS — risk = "high"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/finding-waivers/plan.md is complete.
 - custom:units-isolated: PASS — 6 work unit(s) own 30 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 22 AC item(s) from docs/features/finding-waivers/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/finding-waivers/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/finding-waivers/research.md are covered.
 - custom:units-isolated: PASS — 6 work unit(s) own 30 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/finding-waivers/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 22 AC item(s) from docs/features/finding-waivers/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 48 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/finding-waivers/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 22 AC item(s) from docs/features/finding-waivers/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 8 work unit(s) own 37 file(s), none shared.
 - custom:tasks-done: PASS — All 65 task(s) are done.
 - trace:R:review>plan: PASS — All 7 R item(s) from docs/features/finding-waivers/review.md are covered.
 - output:summary: PASS — summary = "A gate that reports its findings one by one sets aside the ones a recorded waiver covers; an agent may waive one finding or one file for its own run through waiver_record, a person records, confirms, refuses and revokes with lilcaddie waive and lilcaddie waiver, and lilcaddie waivers lists them with the unused marked."
 - protect: PASS — 233 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 233 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/finding-waivers/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 233 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/finding-waivers/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 233 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 233 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/finding-waivers/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 233 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/finding-waivers/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 22 AC item(s) from docs/features/finding-waivers/spec.md are covered.
 - custom:tasks-done: PASS — All 66 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 233 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/finding-waivers/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 233 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, output:has_ui.
- (policy, two-way, applied) After gates on "spec" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:doc-complete, output:has_ui.
- (policy, two-way, applied) After gates on "spec" (attempt 2) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, evidence:investigation.
- (policy, two-way, applied) After gates on "investigate" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:doc-complete, evidence:investigation.
- (policy, two-way, applied) After gates on "investigate" (attempt 2) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, evidence:research.
- (policy, two-way, applied) After gates on "research" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:doc-complete, evidence:research.
- (policy, two-way, applied) After gates on "research" (attempt 2) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, output:risk.
- (policy, two-way, applied) After gates on "impact" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:doc-complete, output:risk.
- (policy, two-way, applied) After gates on "impact" (attempt 2) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, custom:units-isolated, trace:AC:spec>plan.
- (policy, two-way, applied) After gates on "plan" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "architecture" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, trace:OPT:research>architecture, custom:units-isolated.
- (agent, one-way, approved) Where are waivers kept? → A new table, waivers, with four new ledger event kinds (waiver.recorded, waiver.confirmed, waiver.refused, waiver.revoked) and a generated migration; the events table itself does not change — The store is the only place an agent cannot write except through a tool that checks what it may do, and it records who acted. A file in the repository could be edited by the agent. One-way because a database opened by this build keeps the table and ledgers keep the event kinds.
- (agent, two-way, applied) Which gates can have a finding waived? → Only a gate that returns its findings one by one; today that is a grep gate with absent: true. The scanner gate, which reads exit codes, is not waivable. — A waiver that cannot be matched to a finding would be a switch that turns a gate off. Custom gates can return findings later without changing this.
- (agent, two-way, applied) How does an agent's unconfirmed waiver hold a run? → By a policy rule of its own (waivers.unconfirmed) that escalates only when the final phase passes; not as a pending decision — A pending decision escalates at every phase and is settled by approving the whole run, which would confirm waivers a person had not looked at one by one.
- (agent, two-way, applied) How are waivers that no longer match anything found? → Worked out when listed, from the latest recorded result of the waiver's gate; nothing is stored about use — No second fact to keep in step with gate results. Quick checks and lilcaddie ci do not apply waivers in this change, and the grep gate collects up to 2,000 matches and sets nothing aside past that.
- (policy, two-way, applied) After gates on "architecture" (attempt 1) → escalate — Gates pass, but 1 decision(s) need human approval before the loop may continue.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, trace:AC:spec>tests, custom:tests-run, evidence:test-run.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: evidence:test-run.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) When does an agent's unconfirmed waiver hold its run? → At the first phase whose gates pass while the waiver is unconfirmed, by the policy rule waivers.unconfirmed; not only at the run's end — Review finding R-1: held only at the end, a refusal came after the gate that passed on the finding and changed nothing. Held at the phase, a refusal makes that gate fail again. It replaces the earlier decision to hold only at the end.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: custom:tests-run, evidence:test-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals, evidence:review.
- (policy, two-way, applied) After gates on "review" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → escalate — Every other gate passes; this phase needs human approval before the loop may continue. Failing: approval.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- investigate · investigation: Read gates.ts (GateOutcome, evaluateGates, grepGate with its 50-hit cap), the security-scan gate script (exit codes only), schema.ts (gate_results, decisions, would_be_refusals), ledger.ts (EVENT_KINDS, pendingDecisionsIn), would_refuse.ts, records.ts and advance.ts (approval, completion), the CLI's humanOnly guard and the MCP tool list.
- research · research: Compared keeping waivers in the ledger (no dependency), a suppression file as ESLint and Trivy keep, and a SARIF baseline with Microsoft's multitool; read each tool's page and registry numbers on 2026-12-12; recommendation OPT-1.
- tests · test-run: New waiver tests fail because the feature is missing: core 36 failed of 64 in 4 files (2 files cannot import ./waivers.js), mcp 7 failed of 7, cli 16 failed of 16.
- tests · test-run: Second visit: four new quick-check tests fail because a quick check does not yet leave out a waived finding (core 2 failed of 14, harness 2 failed of 18); the corrected MCP tool-surface and CLI JSON tests pass (54 and 16).
- run-tests · test-run: pnpm run test --force exit 0: 3823 passed, 0 failed, 1 skipped, in 233 test files of six packages, nothing from cache.
- review · review: First visit, by the session that wrote the code: read every source file the change adds or alters and its tests against spec, plan and architecture; verdict changes, for R-1 (a waiver refused at the end of a run changes nothing, the gate that passed on it is not judged again).
- tests · test-run: Third visit, for review findings R-1 and R-2: five tests fail because the behaviour is missing (core 5 failed, 64 passed of 69 in policy.test.ts and engine/waivers.test.ts).
- run-tests · test-run: pnpm run test --force exit 0: 3828 passed, 0 failed, 1 skipped, in 233 test files of six packages, nothing from cache. Two runs before it each failed on one timeout under load (harness hook_server.test.ts:168, viewer applications.test.ts:188); each file passes alone.
- review · review: Second visit, by the session that wrote the code (no isolated reader): read again the lines changed since the first visit in policy.ts, loop/waivers.ts, gates.ts, engine/waivers.ts, server.ts, their five tests and the changed guide passages; R-1 to R-4 closed, R-5 to R-9 Minor; verdict approve.
- security · security-scan: semgrep exit 0 (0 findings, 265 rules on 1215 files); trivy exit 0 (no HIGH or CRITICAL); gitleaks exit 0 (no leaks). Run from the repository root on 2026-12-12 after the last code edit.
- accessibility · accessibility-check: No user interface
- verify · verification: Tried through the built engine in a throwaway project: AC-1 to AC-8, AC-13 to AC-15, AC-17, AC-18 and AC-22 seen to hold; what only a person can do (AC-9 to AC-12) was refused to the agent as designed and rests on tests; whole suite exit 0 (3828 passed, 1 skipped).

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
