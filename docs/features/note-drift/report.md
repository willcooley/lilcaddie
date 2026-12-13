# note-drift — feature report

**Goal:** Truth drift in doctor: lilcaddie doctor checks the approved notes about the application and the memories kept for later sessions against the code map, and reports each one that names a file or a symbol that no longer exists, so a person can correct or retire it.

**Run:** r_mxlutiaw414d21 · **Status:** completed · **Risk:** low

**Summary:** lilcaddie doctor checks every note in force against the repository and the code map, and lists each one that names a file that is gone or a symbol the map does not define, with how to correct or retire it; nothing is stored.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/note-drift/idea.md is complete.
 - output:slug: PASS — slug = "note-drift"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/note-drift/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/note-drift/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/note-drift/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/note-drift/impact.md is complete.
 - output:risk: PASS — risk = "low"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/note-drift/plan.md is complete.
 - custom:units-isolated: PASS — 3 work unit(s) own 14 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 32 AC item(s) from docs/features/note-drift/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/note-drift/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/note-drift/research.md are covered.
 - custom:units-isolated: PASS — 3 work unit(s) own 14 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/note-drift/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 32 AC item(s) from docs/features/note-drift/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 57 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/note-drift/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 32 AC item(s) from docs/features/note-drift/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 3 work unit(s) own 15 file(s), none shared.
 - custom:tasks-done: PASS — All 34 task(s) are done.
 - trace:R:review>plan: PASS — All 9 R item(s) from docs/features/note-drift/review.md are covered.
 - output:summary: PASS — summary = "lilcaddie doctor checks every note in force against the repository and the code map, and lists each one that names a file that is gone or a symbol the map does not define, with how to correct or retire it; nothing is stored."
 - protect: PASS — 242 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 242 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/note-drift/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 242 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/note-drift/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 242 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 242 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/note-drift/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 242 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/note-drift/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 32 AC item(s) from docs/features/note-drift/spec.md are covered.
 - custom:tasks-done: PASS — All 34 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 242 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/note-drift/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 242 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How does the note-drift check find names in a note and decide which missing paths are ignored? → OPT-1: regular expressions for the names, the disk and the code map's tables for the lookups, and git check-ignore for ignored paths, with check-ignore added to the read-only questions the git helper may ask; no dependency — git already decides which files the code map holds, so asking git keeps one source for what is ignored; check-ignore is the only question that answers for a path that does not exist, and it reads only.
- (agent, two-way, applied) Which names in a note does the drift check treat as symbols and file names, where the specification's rules would report ordinary words? → Narrower than spec.md AC-5 to AC-7: product names like Node.js are not file names; a single backticked name is a symbol only with a capital after a lower-case letter, an underscore or () after it; a dotted name's last part is looked up only when the map defines its first part; the audit lists these as deviations — As written the rules report Node.js, `replaces` and `console.log`, which the idea rules out; a health-check line that is usually wrong gets ignored. Each narrowing is one predicate and easy to widen.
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

- investigate · investigation: Ran the health check and listed the memories of this repository: doctor has no check of notes, 33 memories are in force, one is marked stale, and their text names 4 checkable paths, 3 bare file names and 1 backticked name.
- research · research: Compared doing it by hand (regular expressions, the code map's tables, git check-ignore) with the ignore package and remark-validate-links; recommended by hand, no dependency.
- tests · test-run: The two new test files fail before any test runs: the modules they test do not exist yet.
- tests · test-run: Second visit: one wrong test corrected (it read the record with a command that itself writes an event). Before the correction it failed; after, both feature files pass against the built code.
- run-tests · test-run: pnpm verify exit 0 on the second run: 4,069 tests passed, 1 skipped, 27/27 tasks, formatting clean. The first run failed on one unrelated harness test that timed out.
- review · review: Author's review (no separate reviewer) of the note-drift change against spec, plan and architecture: verdict changes. R-1 Important (a dotted name such as `Finding.verdict` is reported though correct), R-2 Important (chunk helper written twice), seven Minor.
- tests · test-run: Return visit after the review's verdict "changes": four tests added for R-1, R-3 and R-4, none changed; all four fail against the code as reviewed.
- run-tests · test-run: After the review's fixes: pnpm verify exit 0 on the second run, 4,073 tests passed, 1 skipped, 27/27 tasks, formatting clean. The first run failed on two unrelated harness tests that timed out and pass alone.
- review · review: Second visit, author's review (no separate reviewer): drift.ts and note_drift.ts read again whole with the four new tests; R-1 to R-4 closed, R-5 to R-9 Minor; verdict approve.
- security · security-scan: Semgrep (tracked files, then the 14 new files by name), Gitleaks and Trivy: no finding. Trivy's first run ended on its own time limit with exit 1 and no finding; the second, alone and unchanged, exit 0.
- accessibility · accessibility-check: Not applicable: has_ui is false. The change adds lines of plain text to a terminal command and a passage to the written guide; no screen, control or page layout is added or changed.
- verify · verification: Hand trial through the built command in two throwaway git repositories and on this repository's record: the health check lists drifted notes as intended, leaves the narrowed cases alone, exits 0 and writes nothing. Feature tests 78 and 30 passed.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
