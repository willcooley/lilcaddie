# team-board-link — feature report

**Goal:** A piece of work records where it came from, local or a GitHub issue, and every place that shows a piece shows it.

**Run:** r_mxlzst3133a7e2 · **Status:** completed · **Risk:** high

**Summary:** A piece of work records its source (local, or the GitHub issue it names, kept in lower case) in three generated columns and its work.added event; one issue has one piece; a linked piece is always proposed; work list, work_list and the Work page show the issue; and a tenth conformance check holds every piece's source to its own event, a page of pieces at a time.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/team-board-link/idea.md is complete.
 - output:slug: PASS — slug = "team-board-link"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/team-board-link/spec.md is complete.
 - output:has_ui: PASS — has_ui = true
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/team-board-link/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/team-board-link/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/team-board-link/impact.md is complete.
 - output:risk: PASS — risk = "high"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/team-board-link/plan.md is complete.
 - custom:units-isolated: PASS — 6 work unit(s) own 21 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 24 AC item(s) from docs/features/team-board-link/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/team-board-link/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/team-board-link/research.md are covered.
 - custom:units-isolated: PASS — 6 work unit(s) own 21 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/team-board-link/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 24 AC item(s) from docs/features/team-board-link/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 45 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/team-board-link/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 24 AC item(s) from docs/features/team-board-link/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 6 work unit(s) own 26 file(s), none shared.
 - custom:tasks-done: PASS — All 55 task(s) are done.
 - trace:R:review>plan: PASS — All 21 R item(s) from docs/features/team-board-link/review.md are covered.
 - output:summary: PASS — summary = "A piece of work records its source (local, or the GitHub issue it names, kept in lower case) in three generated columns and its work.added event; one issue has one piece; a linked piece is always proposed; work list, work_list and the Work page show the issue; and a tenth conformance check holds every piece's source to its own event, a page of pieces at a time."
 - protect: PASS — 228 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 228 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/team-board-link/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 228 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/team-board-link/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 228 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — docs/features/team-board-link/accessibility.md is complete.
 - custom:accessibility-check: PASS — No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.
 - custom:output-equals: PASS — accessibility_verdict is "pass".
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "pass"
 - protect: PASS — 228 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/team-board-link/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — 9 real screenshot(s) in docs/features/team-board-link/screenshots/. No command is set to take them, so that they show this work rests on the agent's word.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 228 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/team-board-link/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 24 AC item(s) from docs/features/team-board-link/spec.md are covered.
 - custom:tasks-done: PASS — All 55 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 228 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/team-board-link/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 228 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How is "one issue is named by at most one piece" held in work_items? → OPT-2: a plain unique index on the nullable external column, plus a check in addWork that names the piece that has the issue — SQLite counts every NULL as different in a unique index, so local pieces are unaffected; the rule then holds for any writer and any race, and the check gives a refusal that says what to do.
- (agent, one-way, approved) Does work_items gain source, external and seen_hash by a generated migration? → Yes: three columns and one unique index by one drizzle-kit migration, source not null with the default local — It is the team board's agreed design; the owner answered "use your best recommendation" on 2026-12-13 to a question that named the migration. A store the new build opens keeps the columns, so this cannot be undone for that store.
- (agent, two-way, applied) How does an issue name reach addWork without becoming reachable from `work add` or work_propose? → A new engine method, addLinkedWork, that always adds the piece as proposed; workInputSchema and Engine.addWork stay as they are — The input schema the command and the tool parse is strict, so leaving it alone is what keeps an agent from planting a linked piece; proposed is the owner's decision 1.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → escalate — Gates pass, but 1 decision(s) need human approval before the loop may continue.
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
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: custom:tests-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "audit" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "audit" (attempt 2) → escalate — Gates failed 2 times; a human needs to look. Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → escalate — Every other gate passes; this phase needs human approval before the loop may continue. Failing: approval.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- investigate · investigation: The queue's tests pass today (22), and work_items has no source, external or seen_hash column; conformance checks work_items against work.added only by event_seq.
- research · research: Three ways to hold one piece per issue in SQLite were compared from SQLite's and Drizzle's own pages; no package is involved.
- tests · test-run: 50 new tests written before the code, all failing because the feature is missing: 42 core, 4 CLI, 3 MCP, 1 viewer; `pnpm run test` exits 1.
- tests · test-run: Back in the tests phase from implement: four tests corrected (one new, three existing that counted nine conformance checks); with the code built, the whole suite passes, 27 of 27 tasks.
- run-tests · test-run: Whole suite, fresh and uncached: every test passes except one viewer test that timed out at 60 s under load and passes when its file is run alone (18 of 18); the cached full verify before it passed 27 of 27 tasks.
- review · review: Read the whole working-tree diff of run/team-board-link against spec, plan and architecture, in the same context that directed the build: verdict changes, for R-1 (a linked piece is said to be proposed by an agent), R-2 (the "from" format written twice) and R-3 (an unused exported type).
- tests · test-run: Return visit after the code review (R-1, R-2, R-3): two CLI tests corrected and two core tests added; the four fail because the fixes are not built, and the rest of both files pass.
- run-tests · test-run: Whole suite after the review's fixes: every package passes, 3,752 tests passed and 1 skipped (an existing skip in worktree_change.test.ts, not this work's).
- review · review: Second visit: the whole diff read by this session and by a separate reviewer given the diff and spec only; R-1 to R-3 closed, seven new Important findings (R-6 to R-12) confirmed in the code; verdict changes.
- tests · test-run: Second return from the code review (R-6 to R-16): 15 tests added in core and the viewer and one tightened in the MCP server; 13 fail because the fixes are not built, the two R-16 cases and the tightened one pass.
- run-tests · test-run: Whole suite after the second review's fixes: 3,767 tests passed, 1 skipped (existing); one earlier run of the same suite had an unrelated harness test time out at 5 s, which passed in the next run.
- run-tests · test-run: Whole suite passes, 3,767 tests and 1 existing skip, when the installed lilcaddie launcher is off the PATH; the gate's own run failed one doctor test that reads this machine's PATH, and a harness test timed out once under load.
- review · review: Third visit: the separate reviewer re-read the revised code finding by finding (no tests run); R-6 to R-15 closed; three new Important findings (R-17 a ceiling that fails a sound queue for good, R-18 the index's claim, R-20 a missing event blamed on a limit); verdict changes.
- tests · test-run: Third return from the code review (R-16, R-17, R-18, R-20): four core tests fail because the fixes are not built; 53 others in the file pass.
- run-tests · test-run: Whole suite after the third review's fixes: every package passes, 3,770 tests passed and 1 existing skip, with the installed launcher off the PATH.
- review · review: Fourth visit, single context: this session read what changed since the third visit, line by line, against R-16 to R-21; all closed but R-19 (Minor, left for the browser check); verdict approve.
- security · security-scan: semgrep exit 0 (0 findings, after suppressing 8 false positives in lines this change did not write), trivy exit 0, gitleaks exit 0.
- accessibility · accessibility-check: axe-core 4.14.1 on the Work page with linked pieces, four views (dark 1280, light 1280, light 320, dark 640): 0 violations each; keyboard and accessibility tree read; one Medium finding, a long issue name cut on narrow screens.
- verify · visual-review: Visual review of the Work page's queue with linked pieces: 9 screenshots, 1 important finding (a long issue name is cut at 320 and at 200%), does not pass
- verify · verification: All 24 criteria tried for real against this worktree's build and observed to hold; a store made by the installed 0.1.5 migrated and read both ways; pnpm run test exit 0; one visual finding (V-1) fails the 320 and 200% pictures.
- audit · visual-review: Visual review of the Work page after the badge fix: 9 screenshots retaken, no findings, passes; V-1 is closed
- audit · security-scan: Scanners rerun after the code-review fixes: semgrep exit 0 (265 rules, 1199 tracked files, 0 findings), trivy exit 0, gitleaks exit 0 (no leaks)

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
