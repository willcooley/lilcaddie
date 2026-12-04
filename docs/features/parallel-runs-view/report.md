# parallel-runs-view — feature report

**Goal:** The viewer's Now page shows every run going now across this repository's checkouts and the applications on the person's list, not only this checkout's, so that work in several sessions is seen in one place; and it is clear how to have runs go in parallel.

**Run:** r_mx8bj8iv34aacd · **Status:** active · **Risk:** medium

**Summary:** The viewer's first page lists every run going now across this repository's checkouts and the applications on the list, kept current by a wider watcher, and lilcaddie start --worktree starts a run in a checkout of its own.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/idea.md is complete.
 - output:slug: PASS — slug = "parallel-runs-view"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/spec.md is complete.
 - output:has_ui: PASS — has_ui = true
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/plan.md is complete.
 - custom:units-isolated: PASS — 5 work unit(s) own 18 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 25 AC item(s) from docs/features/parallel-runs-view/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 4 OPT item(s) from docs/features/parallel-runs-view/research.md are covered.
 - custom:units-isolated: PASS — 5 work unit(s) own 18 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 25 AC item(s) from docs/features/parallel-runs-view/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 6 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 25 AC item(s) from docs/features/parallel-runs-view/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 5 work unit(s) own 18 file(s), none shared.
 - custom:tasks-done: PASS — All 45 task(s) are done.
 - trace:R:review>plan: PASS — All 8 R item(s) from docs/features/parallel-runs-view/review.md are covered.
 - output:summary: PASS — summary = "The viewer's first page lists every run going now across this repository's checkouts and the applications on the list, kept current by a wider watcher, and lilcaddie start --worktree starts a run in a checkout of its own."
 - protect: PASS — 163 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 163 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 163 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 163 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/accessibility.md is complete.
 - custom:accessibility-check: PASS — No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.
 - custom:output-equals: PASS — accessibility_verdict is "pass".
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "pass"
 - protect: PASS — 163 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/parallel-runs-view/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — 2 real screenshot(s) in docs/features/parallel-runs-view/screenshots/. No command is set to take them, so that they show this work rests on the agent's word.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 163 protected file(s) unchanged.
- [current] Final audit
- [pending] Shipping approval


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How does the dashboard learn of a change in another checkout? → D-1: OPT-1, widen the server's own watcher; no dependency. — It reads the record's newest entry, which is what says a run changed, and the viewer already trusts it. One function.
- (agent, two-way, applied) Where does the list of live runs come from? → D-2: from applicationsView, not a second walk. — One place decides what a checkout and its run are, so two pages cannot disagree.
- (agent, two-way, applied) How often are other checkouts read, and how many? → D-3: every 3 s, at most 50. — The criterion allows 10 s and the cost of reading many each second is not measured. Two constants.
- (agent, two-way, applied) What shape does starting a run in its own checkout take? → D-4: an option of start, --worktree <name>. — The same act with one more answer to where. Cheap to rename until people rely on it.
- (agent, two-way, applied) What branch and folder does that checkout get? → D-5: branch run/<name>, folder <repository>.<name> beside the repository. — work/ branches belong to the queue; work start already puts folders beside the repository.
- (agent, two-way, applied) How does the new checkout get its definitions? → D-6: copied from the repository's folder, tracked by git or not. — This repository ignores .lilcaddie in git, so a worktree has none.
- (agent, two-way, applied) Who may start a run this way? → D-7: a person only. — It makes a folder and a branch outside the repository's folder, as work start does.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) Build the units with subagents, as the build skill says to where the harness has them? → No: one session builds the units in the plan's order, each within its own files. — This session delegates only when the person asks, and they did not. The units' file lists are still kept to, and each unit's tests are run before its tasks are ticked.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: custom:tests-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: protect.
- (policy, two-way, applied) After gates on "security" (attempt 2) → goto:implement — Gates failed 2 times; returning to phase "implement". Failing: protect.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "accessibility" (attempt 2) → goto:implement — Gates failed 2 times; returning to phase "implement". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: evidence:test-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals, evidence:review.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 0) → advance — All exit gates passed.

## Evidence

- investigate · investigation: The viewer's checkout tests pass as they stand: applicationsView and workView already give one run per checkout across applications; the Now page reads one checkout.
- research · research: OPT-1 (widen the existing head watcher) recommended over chokidar, fs.watch and page polling.
- tests · test-run: 4 new test files, 41 tests, all failing because the behaviour is missing: no live_runs module, no beside module, no liveSentence, no --worktree option.
- tests · test-run: Back from the build: one test corrected (beside.test.ts expected Unix line endings in a file git checks out with this machine's). The engine unit's 13 tests pass; the viewer and command tests still fail because their code is not written.
- tests · test-run: Correction to the evidence before this: the test was NOT corrected then (the edit did not apply). It is now: beside.test.ts compares the checked-out README with line endings made one kind. The engine unit's 13 tests pass; the viewer and command tests still fail because their code is not written.
- tests · test-run: Second return from the build: the AC-8 test's stream reader gave up reads and lost events with them; it now keeps one read waiting. live_runs.test.ts: 16 pass. overview.test.ts: 8 fail, the page's functions are not written yet.
- run-tests · test-run: Full suite, pnpm run test: exit 1. 8 of 13 tasks ran before it stopped; @lilcaddie/mcp failed with 3 of 75 tests timing out at 5 s, all in apps/mcp/src/harness_regressions.test.ts ('a misspelt event kind is refused...', 'a number sent for a string output...', 'records which harness started it'). That file is untouched by this work and passes alone (5 of 5). Finding: those three fail only sometimes, on a busy machine; the file does not ask for the long limit.
- review · review: Read the whole diff in ten passes: 4 Important findings (untested trusted path, clean-up can hide the cause, change announced twice, a second checkout lister) and 1 Minor; verdict changes
- tests · test-run: pnpm run test exits 1: beside_cleanup.test.ts 2 failed (clean-up failure hides the cause); run alone, live_runs.test.ts 'once, not twice' fails with 2 announcements where 1 is expected; the new trusted-path test passes, as the review said it would
- run-tests · test-run: pnpm run test exits 0: shared 85, mcp 75, cli 477, core 1002, harness 647, viewer 200 tests passed; 13 of 13 tasks
- review · review: Second review: R-1, R-2, R-3, R-5 closed and read again; R-4 Minor in part; one Important open (R-6: lint fails twice in beside_cleanup.test.ts); typecheck and format pass; verdict changes
- tests · test-run: Return visit for R-6: the two type imports in beside_cleanup.test.ts corrected; pnpm verify exits 0 (27 of 27 tasks; lint 0 errors in every package; 2486 tests pass; format check passes). No test was written to fail this time: R-6 was a lint error in a test file, not behaviour.
- run-tests · test-run: pnpm run test exits 0, run fresh: shared 85, core 1002, mcp 75, harness 647, viewer 200, cli 477 passed; 13 of 13 tasks
- review · review: Third review: R-6 closed (lint 0 errors everywhere, pnpm verify exits 0); R-1 to R-3 and R-5 closed; R-4 open as Minor; no Critical or Important open; verdict approve
- security · security-scan: semgrep exit 1: 12 findings, all in code as on develop, none in this change (1 new false positive in removeWorktree suppressed on its line); trivy exit 0, none; gitleaks exit 0, no leaks. Verdict not set: waits on a person's decision about the older findings
- security · security-scan: After the owner's decision to copy the older fixes here: semgrep exit 0, trivy exit 0, gitleaks exit 0; pnpm verify exits 0 (27 of 27). Two of the copied fixes are in test files (would_refuse.test.ts, theme.test.ts), which this phase protects
- run-tests · test-run: pnpm run test exits 0, run fresh after the older scanner fixes were copied in: shared 85, core 1002, mcp 75, harness 647, viewer 200, cli 477 passed; 13 of 13 tasks
- review · review: Fourth reading, after the older scanner fixes were copied in: comments and one test literal only, no behaviour changed; R-4 Minor still open; no Critical or Important; verdict approve
- security · security-scan: Run again in this phase: semgrep exit 0, trivy exit 0, gitleaks exit 0 on the worktree with the older fixes in
- accessibility · accessibility-check: axe-core 4.14.1 on the Now page with five live runs: dark at 1,025 px, 1 violation (label-content-name-mismatch, serious, the older Go to button, WCAG 2.5.3), 39 rules passed; light at 320 px, 0 violations, 35 rules passed. Nothing reported in the new section. Keyboard, accessibility tree and contrast pass.
- run-tests · test-run: pnpm run test, whole suite after axe-core was added: exit 0, 13 of 13 tasks; shared 85, core 1002, mcp 75, harness 647, viewer 200, cli 477 tests passed (2,486), none failed.
- review · code-review: Fourth review: R-7 (heading speaks of one checkout without saying so) and R-8 (button not named by what it shows, axe serious) are Important and open; verdict changes.
- review · review: Fourth review: R-7 (heading speaks of one checkout without saying so) and R-8 (button not named by what it shows, axe serious) are Important and open; verdict changes.
- tests · test-run: pnpm --filter @lilcaddie/viewer test after the tests for review R-7 were written: 5 failed, 201 passed of 206. The five are the new ones in overview.test.ts: waitingElsewhere is not a function (2), and homeSentence does not yet speak of other checkouts (3).
- run-tests · test-run: pnpm verify after the fixes for R-7 and R-8: exit 0, 27 of 27 tasks; shared 85, core 1002, mcp 75, harness 647, viewer 206, cli 477 tests passed (2,492), none failed; lint 0 errors in every package; format check clean.
- review · review: Fifth review: R-7 and R-8 closed and read in the code; six tests hold the heading's words; axe finds no violation on the page; pnpm verify exit 0 (2,492 tests). R-4 open as Minor. Verdict approve.
- security · security-scan: After axe-core 4.14.1 was added and R-7 and R-8 were fixed: semgrep scan --config p/default --error --metrics=off . exit 0 (265 rules, 799 files, 0 findings); trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 . exit 0; gitleaks dir . exit 0 (no leaks found).
- accessibility · accessibility-check: axe-core 4.14.1 on the Now page after the fixes, from a fresh build, five live runs listed: dark at 1,025 px, 0 violations, 39 rules passed, 1 left for a person (color-contrast on an aria-hidden separator); light at 320 px, 0 violations, 39 rules passed, no sideways scroll. Heading read: Nothing needs you in this checkout, and 1 run is working. 1 run waits on you in another checkout.
- verify · verification: AC-8 fails: of five runs started in checkouts made a moment before, with the page open, the rows appeared after 8.5, 6.4, 4.4, 10.8 and 8.4 s (middle 8.4, lowest 4.4, highest 10.8); the limit is 10 s. AC-1, AC-9, AC-10, AC-11 observed in a throwaway repository and pass. The rest not yet observed.
- audit · verification: After the fix for new checkouts (T-46), made in the audit phase at the owner's word: new checkouts appear in 4.5 to 6.7 s (five runs). AC-8 still fails for changes in known checkouts: 2 of 14 over 10 s (12.1 s close together; 10.4 s and one not shown until the next change, far apart); the server announces in 1 to 3 s and each refresh costs it about 4.8 s. AC-1 to 7, 9 to 11, 14 to 16, 21 observed and pass. AC-12, 13, 17 to 20, 22 to 25 not observed. pnpm verify exit 0, 2,494 tests.
- audit · verification: On the final build, after T-46, T-47 and T-48 (made in the audit phase at the owner's word): AC-8 passes, fifteen changes shown in 1.1 to 6.0 s (middle 2.5) with 23 to 27 checkouts. AC-1 to 11, 14 to 16 and 21 observed and pass. AC-12, 13, 17 to 20 and 22 to 25 not observed by me. pnpm verify exit 0 (2,498 tests); Semgrep, Trivy, Gitleaks exit 0.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
