# decision-memory-decay — feature report

**Goal:** A run's decisions stop crowding later runs: a decision recorded in one run is shown to later runs only while it is recent or has proved useful, and stays findable by search after that.

**Run:** r_mx88bcua0cab28 · **Status:** completed · **Risk:** medium

**Summary:** A decision memory from a run is shown to that run and to three later runs of its loop, then left out of a status and a prompt's briefing; the status says how many were left out; memory.decisionRuns sets the number.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/idea.md is complete.
 - output:slug: PASS — slug = "decision-memory-decay"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/plan.md is complete.
 - custom:units-isolated: PASS — 5 work unit(s) own 17 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 16 AC item(s) from docs/features/decision-memory-decay/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/decision-memory-decay/research.md are covered.
 - custom:units-isolated: PASS — 5 work unit(s) own 17 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 16 AC item(s) from docs/features/decision-memory-decay/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 6 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 16 AC item(s) from docs/features/decision-memory-decay/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 5 work unit(s) own 17 file(s), none shared.
 - custom:tasks-done: PASS — All 27 task(s) are done.
 - trace:R:review>plan: PASS — All 4 R item(s) from docs/features/decision-memory-decay/review.md are covered.
 - output:summary: PASS — summary = "A decision memory from a run is shown to that run and to three later runs of its loop, then left out of a status and a prompt's briefing; the status says how many were left out; memory.decisionRuns sets the number."
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/decision-memory-decay/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 16 AC item(s) from docs/features/decision-memory-decay/spec.md are covered.
 - custom:tasks-done: PASS — All 27 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/decision-memory-decay/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 161 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How do a run's decisions stop being shown to later runs? → OPT-1: by later runs of the loop; the number is a setting, memory.decisionRuns. — It removes the crowding that was measured and writes nothing; a memory already carries its run and its time.
- (agent, two-way, approved) Is the decay on by default, and at what number? → On by default, at three later runs; "always" restores today's behaviour. — The measurement says the present default crowds a status by the fourth run. But this changes what agents are shown in every repository unasked, and the roadmap says whether decisions stay shown is the owner's to decide. The number rests on one trial of four runs.
- (agent, two-way, applied) Is the window counted in runs or in days? → Runs of the loop. — The crowding was observed per run; a quiet month should not cost a repository its decisions.
- (agent, two-way, applied) Is there a command to keep a decision for good? → No: a person writes it as a fact or a lesson with the commands that exist. — A new mark on a memory would need a column or an event; tune report already lists candidates.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → escalate — Gates pass, but 1 decision(s) need human approval before the loop may continue.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 2) → goto:plan — Gates failed 2 times; returning to phase "plan". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How does the number of decisions left out reach the status? → shownMemories returns it beside the memories and the callers pass it to describeStatus; relevantMemories keeps its signature. — The exposure record and many tests call relevantMemories for the list alone; a separate count would run the query twice.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done, output:summary.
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
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- investigate · investigation: The memory and briefing tests pass; reading relevantMemories and promptBriefing shows memories are chosen with no regard to kind or to the run they came from.
- research · research: Three rules for fading memories: by later runs, by summary (Beads' compaction), by scoping to the run. None is a package.
- tests · test-run: The new tests fail because the feature is missing: 22 of core's (and decay.test.ts cannot find ./decay.js), 3 of the command line's, 1 of the MCP server's, 2 of the hooks'. pnpm run test exits 1.
- tests · test-run: Second visit: one expected line corrected in cli_decay.test.ts. With T-16 unbuilt, 2 of its 6 tests fail for want of it (the line in the status text); the rest of the suite passes.
- run-tests · test-run: pnpm run verify exits 0 after the last edit: 2,494 tests pass (shared 85, core 1028, harness 650, cli 480, mcp 76, viewer 175); lint, typecheck and format clean.
- review · review: Read the whole diff against spec, plan and architecture: verdict changes, three Important findings (R-1 to R-3) and one Minor (R-4).
- tests · test-run: Return visit after the code review: no finding concerns a test and no test was changed; tasks T-25 to T-27 added to the plan for R-1 to R-3, and R-4 answered under Review of inputs.
- run-tests · test-run: After the review's fixes, pnpm run verify exits 0: 2,494 tests pass (shared 85, core 1028, harness 650, cli 480, mcp 76, viewer 175).
- review · review: Second visit: read the whole diff again after the fixes; R-1 to R-3 closed, R-4 (Minor) left for verification. Verdict approve.
- security · security-scan: gitleaks exit 0 (no leaks); trivy exit 0 (no HIGH or CRITICAL); semgrep exit 0 (265 rules on 798 files, 0 findings).
- accessibility · accessibility-check: Not applicable: has_ui is false. The change adds a line of text to a status and a setting; no screen is added or changed.
- verify · verification: Built command line on a throwaway repository: a decision is shown in its own run, status --json says decisionsNotShown 0, recall and list return it. Later runs could not be started there (needs a person's trust), so the faded state was seen through the command line's tests only; pnpm run test exits 0.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
