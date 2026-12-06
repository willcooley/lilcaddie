# spec-criteria-quality — feature report

**Goal:** Gate the feature spec on the quality of its acceptance criteria, not only its headings: refuse criteria that are subjective, that state a technical claim nothing proves, or that name a verification nobody can run.

**Run:** r_mxb5ce9e764cf9 · **Status:** completed · **Risk:** low

**Summary:** A new shared gate, criteria-verifiable, holds every acceptance criterion of a feature specification to a 'Verified by' line and three word lists, and the spec skill shows the agent the same rules.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/idea.md is complete.
 - output:slug: PASS — slug = "spec-criteria-quality"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/impact.md is complete.
 - output:risk: PASS — risk = "low"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/plan.md is complete.
 - custom:units-isolated: PASS — 3 work unit(s) own 11 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 15 AC item(s) from docs/features/spec-criteria-quality/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 4 OPT item(s) from docs/features/spec-criteria-quality/research.md are covered.
 - custom:units-isolated: PASS — 3 work unit(s) own 11 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 15 AC item(s) from docs/features/spec-criteria-quality/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 30 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 15 AC item(s) from docs/features/spec-criteria-quality/spec.md are covered.
 - custom:tests-run: PASS — `pnpm run test` fails (exit 1), as it should before the work is done. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 3 work unit(s) own 11 file(s), none shared.
 - custom:tasks-done: PASS — All 20 task(s) are done.
 - trace:R:review>plan: PASS — review.md is not written yet, so there is nothing to trace.
 - output:summary: PASS — summary = "A new shared gate, criteria-verifiable, holds every acceptance criterion of a feature specification to a 'Verified by' line and three word lists, and the spec skill shows the agent the same rules."
 - protect: PASS — 207 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 207 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 207 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 207 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 207 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 207 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/spec-criteria-quality/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 15 AC item(s) from docs/features/spec-criteria-quality/spec.md are covered.
 - custom:tasks-done: PASS — All 20 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 207 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/spec-criteria-quality/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 207 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How is the quality of an acceptance criterion judged: by a mechanical rule or by a language model? → A mechanical rule: each criterion carries a 'Verified by' line of kind test, command or by hand; word lists catch words of taste, unproven technical claims and empty verifications — Every other gate here is a rule that gives the same answer twice and that a person can read. Word lists will miss some weak criteria and flag some sound ones; quoting a word exempts it. One gate file, one loop line and a skill section to undo.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) Which research option decides that an acceptance criterion is weak? → OPT-1: word lists and a required verification line, written by hand, no dependency — A gate can import only its own lib/, both packages are unmaintained and about prose style, and a checklist refuses nothing. One gate file and one loop entry to undo.
- (agent, two-way, applied) Is the criteria check a new gate or new options on doc-complete? → A new shared gate, criteria-verifiable, named in the feature loop's spec phase alone — doc-complete holds whole documents of every flow to their headings; judging what one section says changes for different reasons. The name follows the other gates, which say what is true when they pass.
- (agent, two-way, applied) Where do the word lists of the criteria gate live? → Once, as constants in scripts/flows/feature-specs.cjs, shown in the spec skill and passed to the gate as options in the generated loop file — The skill and the gate must use the same words; the gate is copied into projects and cannot import the scripts; lib.cjs requires feature-specs.cjs and not the reverse.
- (agent, two-way, applied) Which marks exempt a listed word in a criterion? → Double quotation marks, straight or curly, and code marks; not single quotation marks — A single quotation mark is also an apostrophe, so two possessives would hide the words between them.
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

- investigate · investigation: Today's spec gate (doc-complete) passes a specification whose criteria are subjective and unproven
- research · research: Four options compared for judging criteria; both prose-lint packages are unmaintained and cannot be imported by a copied gate
- tests · test-run: 28 new tests fail before the gate exists: 20 of the gate, 3 false-block, 2 trace, 3 in the feature flow
- run-tests · test-run: pnpm run test passes: 13/13 tasks; 3,233 tests in 207 files, none failed
- review · review: Read the full diff (gate, scripts, generated loop and skill, tests, fixtures, ARCHITECTURE.md) and ran the gate over 198 existing criteria; five Minor findings; approve
- security · security-scan: semgrep 0 findings (exit 0); trivy clean (exit 0); gitleaks 2 false positives in ignored build output (exit 1), then exit 0 with develop's .gitleaksignore
- accessibility · accessibility-check: No user interface
- verify · verification: Installed the feature flow from the built package into a fresh folder and ran the installed gate on one specification per criterion: all 15 criteria behaved as written; pnpm verify 27/27 tasks, all tests pass

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
