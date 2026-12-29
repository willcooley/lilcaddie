# clubhouse-ticket-hand-off — feature report

**Goal:** A run started for a Clubhouse ticket knows what the ticket asks for: in a linked checkout, lilcaddie reads the title and the description of the ticket the run names from the server, only where the ticket's project lists the checkout's repository, keeps them with the run and shows them to the agent as the words of the ticket and not as instructions, so that the command copied from a ticket needs no goal written by hand.

**Run:** r_my97xocrde23e8 · **Status:** completed · **Risk:** high

**Summary:** A linked checkout reads the ticket a run is started on, its title becomes the goal, and the agent is shown its words as quotations

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/idea.md is complete.
 - output:slug: PASS — slug = "clubhouse-ticket-hand-off"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/spec.md is complete.
 - output:has_ui: PASS — has_ui = true
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/impact.md is complete.
 - output:risk: PASS — risk = "high"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/plan.md is complete.
 - custom:units-isolated: PASS — 5 work unit(s) own 29 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 36 AC item(s) from docs/features/clubhouse-ticket-hand-off/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/clubhouse-ticket-hand-off/research.md are covered.
 - custom:units-isolated: PASS — 5 work unit(s) own 29 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 36 AC item(s) from docs/features/clubhouse-ticket-hand-off/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 120 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 36 AC item(s) from docs/features/clubhouse-ticket-hand-off/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 5 work unit(s) own 29 file(s), none shared.
 - custom:tasks-done: PASS — All 31 task(s) are done.
 - trace:R:review>plan: PASS — All 3 R item(s) from docs/features/clubhouse-ticket-hand-off/review.md are covered.
 - output:summary: PASS — summary = "A linked checkout reads the ticket a run is started on, its title becomes the goal, and the agent is shown its words as quotations"
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe. Caveat: It was made by the session that wrote the work, not by a separate one.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/accessibility.md is complete.
 - custom:accessibility-check: PASS — No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.
 - custom:output-equals: PASS — accessibility_verdict is "pass".
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "pass"
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — 6 real screenshot(s) in docs/features/clubhouse-ticket-hand-off/screenshots/. No command is set to take them, so that they show this work rests on the agent's word.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/clubhouse-ticket-hand-off/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 36 AC item(s) from docs/features/clubhouse-ticket-hand-off/spec.md are covered.
 - custom:tasks-done: PASS — All 31 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/clubhouse-ticket-hand-off/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 412 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How does a checkout prove itself when it asks for a ticket? → OPT-1: one more signed message of the form the repository has — Both sides hold the form, and a type of its own keeps it from passing as another.
- (agent, two-way, applied) When is the ticket read, and where are its words kept? → Before the run starts, in the payload of run.started — The goal is known then, the ledger holds what the agent was given, and a later session needs no server.
- (agent, two-way, applied) What happens where the ticket cannot be read? → Without a goal the start is refused; with one the run starts with a warning — A run with the goal of another run is worse than none, and a server that is gone must not stop work a person can describe.
- (agent, two-way, applied) What does a reading need? → What sending a record needs: a level that is not off, the linked server, and agreed files — One rule for what leaves this machine, which a person already knows.
- (agent, two-way, applied) How does an agent read a long description? → 1,000 characters in the status, all of it by an input of loop_status — The status has 6,000 characters for everything, and an input costs less than one more tool.
- (agent, two-way, applied) Are readings kept in the server's record of use? → No — It holds changes and not what anybody read, and a new kind would need a migration.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) Which code quotes a ticket's words in the status? → A small function of describe.ts in place of `quoted` of packages/shared — `quoted` trims each line, and an indent is part of what a person wrote. The characters it would show as codes are taken out when the ticket is read.
- (agent, two-way, applied) What gives way when a long ticket makes the status longer than 6,000 characters? → Nothing: a ticket's words have room of their own, at most about 2,600 characters — Measured in this repository's flows: words of one letter a line cut off the end of lilcaddie's own instructions in 12 phases. The longest status is then still under 9,000 characters.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: evidence:test-run.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → advance — All exit gates passed.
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

- investigate · investigation: A run names a ticket by its key only; with no goal it takes the goal of the run before
- research · research: One more signed message of the repository's own form; no package is needed
- tests · test-run: 109 new or changed tests fail because the feature is missing: core 47, cli 9, mcp 7, web 8, viewer docs 2, server 36; the older tests in the same files pass
- run-tests · test-run: pnpm verify exit 0: TypeScript suites pass (core 4869, harness 2153, cli 1164, web 1640, viewer 946, shared 212, mcp 182, ui 38; 27 skipped), server suite BUILD SUCCESSFUL in 14m 21s
- review · review: Read the whole diff and ran the built programs against a real server: 2 Important findings, 1 Minor; verdict changes
- tests · test-run: Return visit for R-1, R-2 and R-3: 3 tests added and 2 made exact; before the fix 2 of 46 in describe.test.ts and 2 of 28 in cli_start_ticket.test.ts fail, for the wording asked for
- run-tests · test-run: pnpm verify exit 0 after the fixes: core 4871, harness 2153, cli 1165, web 1640, viewer 946, shared 212, mcp 182, ui 38 pass, 27 skipped; server suite (897 tests) BUILD SUCCESSFUL in 13m 2s
- review · review: Second visit: read the changes for R-1, R-2 and R-3 and ran the built programs against a real server again; no finding is open; verdict approve
- security · security-scan: semgrep 0 findings in 2152 files and in 4 new ones, trivy none, gitleaks none; all exit 0
- accessibility · accessibility-check: axe-core, WCAG 2.2 AA: no violation in the dialog, light and dark; keyboard, names, contrast, 320, 768 and 200% checked; no screen reader
- verify · verification: All 36 criteria hold: 35 seen in the built server, command line, MCP server and page, AC-24 by tests alone; 6 pictures looked at

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
