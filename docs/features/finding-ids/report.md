# finding-ids — feature report

**Goal:** Review findings keep their ids: when a code review sends work back, each finding it made is kept on the record under its id, and the next review must answer every one of them by that id (closed with what closed it, or still open) before it can pass, so no finding is dropped or renumbered between attempts.

**Run:** r_mxlx0ag63c8b14 · **Status:** completed · **Risk:** medium

**Summary:** A review's findings are kept in the ledger with each judging, and a new gate holds every later review of the same work to answering each one by its id.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/finding-ids/idea.md is complete.
 - output:slug: PASS — slug = "finding-ids"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/finding-ids/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/finding-ids/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/finding-ids/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/finding-ids/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/finding-ids/plan.md is complete.
 - custom:units-isolated: PASS — 3 work unit(s) own 36 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 27 AC item(s) from docs/features/finding-ids/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/finding-ids/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/finding-ids/research.md are covered.
 - custom:units-isolated: PASS — 3 work unit(s) own 36 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/finding-ids/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 27 AC item(s) from docs/features/finding-ids/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 60 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/finding-ids/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 27 AC item(s) from docs/features/finding-ids/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 3 work unit(s) own 36 file(s), none shared.
 - custom:tasks-done: PASS — All 33 task(s) are done.
 - trace:R:review>plan: PASS — All 7 R item(s) from docs/features/finding-ids/review.md are covered.
 - output:summary: PASS — summary = "A review's findings are kept in the ledger with each judging, and a new gate holds every later review of the same work to answering each one by its id."
 - protect: PASS — 248 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 248 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/finding-ids/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe. Caveat: It was made by the session that wrote the work, not by a separate one.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 248 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/finding-ids/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 248 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 248 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/finding-ids/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 248 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/finding-ids/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 27 AC item(s) from docs/features/finding-ids/spec.md are covered.
 - custom:tasks-done: PASS — All 33 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 248 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/finding-ids/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 248 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete.
- (policy, two-way, applied) After gates on "investigate" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "architecture" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, trace:OPT:research>architecture, custom:units-isolated.
- (agent, two-way, applied) Where are a review's findings kept so that a later visit can be held to them, and who reads the review document? → OPT-1: a shipped gate script (findings-answered) reads the document and applies the rules; it hands back a kept review, which the engine writes into the payload of the judging's existing gates.evaluated event and reads back from events, by visit, for the gate, the status, the reviewer's instructions and the report. No table, no new event kind, no dependency. — Every document a gate reads today is read by a script with no parser, so the layout stays with the flows. A gate's evidence lives in an editable row cut at 16,000 characters, so only the event can hold findings a later visit is judged by. A new event kind would print as raw text in the viewer, and a table would need a migration; a field on an existing event's entry needs neither, and older events read as keeping nothing.
- (policy, two-way, applied) After gates on "architecture" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:doc-complete, trace:OPT:research>architecture, custom:units-isolated.
- (policy, two-way, applied) After gates on "architecture" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:units-isolated.
- (policy, two-way, applied) After gates on "architecture" (attempt 3) → advance — All exit gates passed.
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

- investigate · investigation: Read how a review phase is judged and recorded: no gate reads a finding; a judging's event holds three booleans per gate, and messages and evidence live in rows only; a custom gate cannot see an earlier judging.
- research · research: Four web searches, read as search summaries (pages not opened): GitHub and Gerrit both block a change on each unresolved review item; SARIF matches results across runs by fingerprint; remark-gfm about 5.3M weekly downloads. Recommended: no dependency, a gate script like spec-compliance.
- tests · test-run: The five new test files run before any code: 99 tests fail (24 core, 75 harness), 16 guard tests pass; the feature does not exist yet.
- tests · test-run: Return visit: one existing test corrected (the list of shipped gates in flows.test.ts now names findings-answered) and one test added (status prints 120 characters of a long problem). With the build already written: core review_findings 33 passed, flows.test 'all fifteen' passed, turbo lint and typecheck 19 of 19 tasks clean.
- run-tests · test-run: pnpm verify exit 0 after the last edit: 27 of 27 tasks; shared 101, core 1623 passed and 1 skipped, mcp 103, cli 718, viewer 310, harness 1352 passed; Prettier clean.
- review · review: Read the whole change against spec.md, plan.md and architecture.md; every criterion met; two Important findings (R-1 untested carry of a kept review through a full waiver, R-2 three unused exports), five Minor; verdict changes.
- tests · test-run: Return visit after review 1. Eight tests added: six in gates_kept_review.test.ts (pass now; they hold the untested line of R-1), one for R-3 and one for R-4, which fail as intended: core 'print an earlier problem without angle brackets' 1 failed of 40, harness 'takes the id a first cell starts with' 1 failed of 48. turbo lint and typecheck 19 of 19 clean.
- run-tests · test-run: pnpm verify exit 0 after the last edit: 27 of 27 tasks; shared 101, core 1630 passed and 1 skipped, mcp 103, cli 718, viewer 310, harness 1353 passed; Prettier clean. The run before it failed one test of another feature under load (drift.test.ts, 1,000 notes within 2 seconds took 3.6 s); alone that file passes 78 of 78.
- review · review: Second visit: read the four changed places and the new tests; R-1 to R-4 closed, R-5 to R-7 open and Minor; no new finding; verdict approve.
- security · security-scan: semgrep p/default exit 0 (265 rules, 1,297 tracked files, 0 findings); semgrep on the untracked files by name exit 0 (213 rules, 117 files, 0 findings); gitleaks dir exit 0 (184 MB, no leaks); trivy fs vuln,secret,misconfig HIGH,CRITICAL exit 0.
- accessibility · accessibility-check: Not applicable: has_ui is false. The change adds no screen; it prints lines in the status and the report.
- verify · verification: Called the shipped gate on this run's own second review with the seven findings of its first: passes as written (7 answered); fails naming R-2 when its line is removed; fails an approval with R-1 (Important) open; passes the same with verdict changes; fails a sending-back review with no row. Fresh init + flow install feature has the gate file and the gate in the review phase. Not tried: a whole trusted run by hand (trust is a person's).

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
