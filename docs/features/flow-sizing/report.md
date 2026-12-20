# flow-sizing — feature report

**Goal:** A first-time user meets the short flow: init and setup install quick, feature and onboard, a bare lilcaddie start begins quick, a first install leaves out scanners that are not installed and says so, change-size counts files since the run began, and a seven-phase middle flow between quick and feature ships, started by name

**Run:** r_mxtiustgf5f248 · **Status:** completed · **Risk:** medium

**Summary:** init and setup install quick, feature and onboard and leave out scanners that are not installed; start with no loop named begins quick; the size gate counts the whole run; and a seven-phase task flow for work of at most 25 files ships, started by name.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/flow-sizing/idea.md is complete.
 - output:slug: PASS — slug = "flow-sizing"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/flow-sizing/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/flow-sizing/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/flow-sizing/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/flow-sizing/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/flow-sizing/plan.md is complete.
 - custom:units-isolated: PASS — 5 work unit(s) own 28 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 40 AC item(s) from docs/features/flow-sizing/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/flow-sizing/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 5 OPT item(s) from docs/features/flow-sizing/research.md are covered.
 - custom:units-isolated: PASS — 5 work unit(s) own 28 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/flow-sizing/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 40 AC item(s) from docs/features/flow-sizing/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 69 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/flow-sizing/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 40 AC item(s) from docs/features/flow-sizing/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 6 work unit(s) own 30 file(s), none shared.
 - custom:tasks-done: PASS — All 54 task(s) are done.
 - trace:R:review>plan: PASS — All 18 R item(s) from docs/features/flow-sizing/review.md are covered.
 - output:summary: PASS — summary = "init and setup install quick, feature and onboard and leave out scanners that are not installed; start with no loop named begins quick; the size gate counts the whole run; and a seven-phase task flow for work of at most 25 files ships, started by name."
 - protect: PASS — 259 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 259 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/flow-sizing/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 259 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/flow-sizing/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 259 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 259 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/flow-sizing/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 259 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/flow-sizing/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 40 AC item(s) from docs/features/flow-sizing/spec.md are covered.
 - custom:tasks-done: PASS — All 54 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 259 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/flow-sizing/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 259 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How is the process sized to a change? → OPT-1: quick as the default, a middle flow task started by name, the size measured by a gate; no dependency. — Keeps every blocking check and asks no model how big a change is; the owner chose pieces 1 and 2 on 2026-12-18.
- (agent, two-way, applied) Where is a run's starting working tree recorded? → In the payload of run.started, as tree; read back by runEntryTree; absent means not recorded. — The event already marks the moment and is written in the run's first transaction; a payload field is not a table change.
- (agent, two-way, applied) How does a gate ask what changed since the run began? → A new GateContext method runChanges() beside changes(), which keeps its per-phase meaning. — slop-score, pr-synced and gates other repositories wrote rely on the per-phase meaning.
- (agent, two-way, applied) When does change-size count per run? → Only when the loop file sets since: run; under an engine without runChanges it falls back to the per-phase count and says so. — Installed loops and gates are each repository's own copies and are not updated together.
- (agent, two-way, applied) How is the task flow built? → With the shared emit and phase builders in lib.cjs; security, integration tests and the user-interface checks are one check phase with no document; three documents in all. — One source for the rules feature and task share; the owner's limit of three documents and choice to keep the separate reviewer.
- (agent, two-way, applied) Does loop_start get a default loop too? → No: only the command line's start falls back to quick. — An agent naming no loop should be routed or told; the criterion is about a person at a terminal.
- (agent, two-way, applied) Which installs leave out a scanner that is not on the machine? → init and setup, for every flow they install; flow install by hand is unchanged. — The owner's answer of 2026-12-18; one command should not say two things about one machine.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:doc-complete, trace:AC:spec>plan-audit.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 1) → advance — All exit gates passed.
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
- (agent, two-way, applied) Where does a task run go when its review does not approve (review finding R-4; AC-33 says its build phase)? → Back through the tests phase to build, the route every shipped flow with a code review shares — The shared route lets a finding about a missing or wrong test be answered where tests may be edited, since test files are protected from build on; this run itself needed that twice. The run does arrive at build, which a test proves. AC-33's wording names only build, so the audit should record the difference and the owner may reword the criterion or ask for a direct route.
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

- investigate · investigation: A bare start is a usage error today, and init installs example, feature and onboard
- research · research: Four tools' pages and one benchmark read on how process is sized to a change; all let the person pick, none measures
- tests · test-run: pnpm run test exits 1: 55 new or changed tests fail for want of the behaviour (core 5, harness 37 seen, viewer 3, cli 10); cli totals 10 failed, 729 passed
- tests · test-run: Return visit: three existing tests that list the shipped flows were stale and are corrected; they pass
- run-tests · test-run: pnpm verify exits 0: 4087 tests passed, 0 failed, 1 skipped (core 1775+1 skipped, harness 1446, cli 739, viewer 319, mcp 107, shared 101); lint 0 errors; format clean
- review · review: A fresh reviewer read the whole uncommitted diff, the generated task flow and the changed documents against spec, plan and architecture: 0 Critical, 9 Important, 5 Minor; verdict changes
- tests · test-run: Return visit after review: 16 tests added and one assertion corrected for R-1, R-2, R-3, R-5, R-6, R-7, R-8, R-11; 7 fail for want of the fixes, 10 pass
- run-tests · test-run: pnpm verify exits 0 on the reworked change: 4101 passed, 0 failed, 1 skipped; a run before it failed once on an unrelated hook-server timeout
- review · review: Second review by a fresh reviewer of the whole reworked diff: 12 of 14 earlier findings resolved; open: R-8 in part, new R-15 and R-16 (Important), R-17 and R-18 (Minor), R-14 pre-existing; verdict changes
- tests · test-run: Second return visit: whole-line assertions for the printed commands (R-16), a refusal test on the worktree path (R-8), review ids dropped from nine test names (R-17); setup.test.ts and cli_start_worktree.test.ts: 65 passed, 0 failed
- run-tests · test-run: pnpm verify exits 0 after the second rework: 4102 passed, 0 failed, 1 skipped; the run before it failed once on the unrelated hook-server timeout
- review · review: Third review by a fresh reviewer of the whole diff as it stands: 17 of 18 earlier findings resolved, R-14 left by decision (pre-existing, Minor), one new Minor finding R-19; no Critical or Important open; verdict approve
- security · security-scan: semgrep, trivy and gitleaks each exit 0 with no findings on the change as it stands; semgrep also run over the 19 untracked new files: 0 findings
- accessibility · accessibility-check: No user interface
- verify · verification: Every criterion AC-1 to AC-40 observed: init, setup, start and flow install task by hand with the built command line in throwaway repositories; gate behaviour through 53 engine-driven tests read by name; pnpm run test exits 0 with 4502 passed

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
