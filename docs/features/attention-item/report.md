# attention-item — feature report

**Goal:** A run that stops for a person presents one attention item: what it needs, why, what the agent recommends and the choices, and the person can answer with a choice of their own that the agent is then shown.

**Run:** r_mx88gl17e79499 · **Status:** completed · **Risk:** medium

**Summary:** A catch-up shows each thing that waits as one item with its reason, options and a command for each choice, and a person can approve a held decision with a choice of their own, by an option's number or in their own words.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/attention-item/idea.md is complete.
 - output:slug: PASS — slug = "attention-item"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/attention-item/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/attention-item/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/attention-item/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/attention-item/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/attention-item/plan.md is complete.
 - custom:units-isolated: PASS — 3 work unit(s) own 16 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 21 AC item(s) from docs/features/attention-item/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/attention-item/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/attention-item/research.md are covered.
 - custom:units-isolated: PASS — 3 work unit(s) own 16 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/attention-item/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 21 AC item(s) from docs/features/attention-item/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 6 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/attention-item/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 21 AC item(s) from docs/features/attention-item/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 3 work unit(s) own 16 file(s), none shared.
 - custom:tasks-done: PASS — All 30 task(s) are done.
 - trace:R:review>plan: PASS — All 6 R item(s) from docs/features/attention-item/review.md are covered.
 - output:summary: PASS — summary = "A catch-up shows each thing that waits as one item with its reason, options and a command for each choice, and a person can approve a held decision with a choice of their own, by an option's number or in their own words."
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/attention-item/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/attention-item/security.md is complete.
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
 - custom:doc-complete: PASS — docs/features/attention-item/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/attention-item/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 21 AC item(s) from docs/features/attention-item/spec.md are covered.
 - custom:tasks-done: PASS — All 30 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 159 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/attention-item/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 159 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete.
- (policy, two-way, applied) After gates on "research" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) What shape do the question to a person and the answer take? → OPT-1: enrich the held decision in a catch-up, and let its approval carry a choice. — The four parts of an item and the signed answer already exist; a second record would need its own table and signing.
- (agent, two-way, applied) May a command printed for a person contain an option's text? → No: an option is chosen by number, --option <n>; a person's own words go in --choose. — A catch-up's commands are copied into a shell and an option is an agent's words.
- (agent, two-way, applied) Where does the person's choice go in the record? → It replaces the recommendation in the decision's row; the recommendation is kept in the approval's signed payload and in the original event. — Everything that reads the row afterwards should see what was decided.
- (agent, two-way, applied) What may a choice answer? → One held decision an agent recorded: refused for a whole run, with a rejection, and for a lesson or a retirement. — One text cannot answer several questions; the others are yes-or-no.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done, output:summary.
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

- investigate · investigation: The catch-up tests pass (5 of 5); reading catchUp and resolveDecision shows a held decision is shown as one sentence with one command, and an approval carries only a note.
- research · research: Three shapes for a question to a person and its answer: enrich the decision and its approval, a separate attention record (Archon), free text. None is a package.
- tests · test-run: 26 new tests fail because the behaviour is missing: 17 in core (engine_records, catch_up), 9 in the CLI (cli_approve_choice 7 of 7... see data).
- tests · test-run: Back in the tests phase to repair a line of cli_approve_choice.test.ts that was saved broken (a line break inside a string). With it repaired, all 28 new tests fail because the behaviour is missing: 17 in core, 11 in the CLI; the existing tests in those files pass.
- tests · test-run: Return to the tests phase from the build: three arrow functions in engine_records.test.ts were given braces for the lint rule; nothing they test changed. Lint and typecheck are now clean across the workspace, and the file's tests pass with the code that exists.
- run-tests · test-run: pnpm verify exits 0: shared 85, core 1003, mcp 75, viewer 175, cli 485, harness 647 tests pass (2,470); build, typecheck, lint and format clean.
- review · review: Read the whole diff against spec, architecture, plan and ENGINEERING.md; pnpm verify exits 0. Found that the decision input schema now marks options readOnly in the decision_record tool's JSON Schema (printed and checked). Verdict: changes, one Critical, two Important, three Minor.
- tests · test-run: Return visit after review (verdict: changes): one test added for R-1; it fails on the code as reviewed (the schema marks options readOnly). Lint and typecheck clean.
- run-tests · test-run: pnpm verify exits 0 after the review fixes: shared 85, core 1004, mcp 75, viewer 175, cli 485, harness 647 tests pass (2,471); build, typecheck, lint and format clean.
- review · review: Second visit: read the whole diff again with the changes since; printed the decision tool's schema (options: array of strings, no readOnly). R-1 to R-3 closed; R-4 to R-6 Minor. pnpm verify exits 0 (2,471 tests). Verdict: approve.
- security · security-scan: gitleaks 0, trivy 0, semgrep 0 (265 rules, 0 findings) in the worktree.
- accessibility · accessibility-check: Not applicable: has_ui is false. The change is command-line text and one event's payload.
- verify · verification: The catch-up observed in a sandbox container: a held decision's item with numbered options and safe commands, the JSON form, a stopped run with its two failing checks, and an approval refused where nobody is at a terminal. Approving with a choice rests on the tests: it is a person's to do.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
