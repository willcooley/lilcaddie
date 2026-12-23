# clubhouse-sign-in-fixes — feature report

**Goal:** Clubhouse company sign-in, the fixes its audit asked for (docs/features/clubhouse-company-sign-in/audit.md): the page says a refused name, repository or address in the field's own terms and not the server's sentence; adding a person already in a project is refused with 409 and a plain sentence, as a repository already listed is; Remove asks first in a confirmation dialog; making a project is announced in a status line; focus goes to the page's heading when Try again succeeds; the 8-hour limit of a sign-in is observed on a running server; and the criterion on recording a refused sign-in is reworded to the first answer to a sign-in this server began, with the code left as it is. Out of scope: a limit of rate on beginning and returning a sign-in, and the Minor and Low findings.

**Run:** r_mxuh017v802c83 · **Status:** completed · **Risk:** medium

**Summary:** The fifth review's fix: the line that an item was not removed is cleared in one place, once the project loads again

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/idea.md is complete.
 - output:slug: PASS — slug = "clubhouse-sign-in-fixes"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/spec.md is complete.
 - output:has_ui: PASS — has_ui = true
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/plan.md is complete.
 - custom:units-isolated: PASS — 5 work unit(s) own 8 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 16 AC item(s) from docs/features/clubhouse-sign-in-fixes/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/clubhouse-sign-in-fixes/research.md are covered.
 - custom:units-isolated: PASS — 5 work unit(s) own 8 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 16 AC item(s) from docs/features/clubhouse-sign-in-fixes/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 78 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 16 AC item(s) from docs/features/clubhouse-sign-in-fixes/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 5 work unit(s) own 8 file(s), none shared.
 - custom:tasks-done: PASS — All 30 task(s) are done.
 - trace:R:review>plan: PASS — All 25 R item(s) from docs/features/clubhouse-sign-in-fixes/review.md are covered.
 - output:summary: PASS — summary = "The fifth review's fix: the line that an item was not removed is cleared in one place, once the project loads again"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/accessibility.md is complete.
 - custom:accessibility-check: PASS — No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.
 - custom:output-equals: PASS — accessibility_verdict is "pass".
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "pass"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — 57 real screenshot(s) in docs/features/clubhouse-sign-in-fixes/screenshots/. No command is set to take them, so that they show this work rests on the agent's word.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/clubhouse-sign-in-fixes/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 16 AC item(s) from docs/features/clubhouse-sign-in-fixes/spec.md are covered.
 - custom:tasks-done: PASS — All 30 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/clubhouse-sign-in-fixes/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 272 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: trace:AC:spec>plan.
- (policy, two-way, applied) After gates on "plan" (attempt 1) → advance — All exit gates passed.
- (agent, two-way, applied) How does the project page ask before it removes? → OPT-2: Angular Material's dialog, as an alert dialog with focus on Cancel — Already a dependency; does by default what the criteria ask; the browser's own dialog is the way out if the content security policy refuses the overlay
- (agent, two-way, applied) Where is a name, repository or address checked so the page can say its own line? → In the page before sending, with the forms marked novalidate; the server still checks everything — The server's 400 is also given for a full project, so its status cannot choose the line
- (agent, two-way, applied) What does adding a person already in a project answer? → 409 from the server, with a plain reason — The owner chose it in chat on 2026-12-19; it matches a repository already listed
- (agent, two-way, applied) How is the limit on an unused session shown? → A test on a running server with Spring's own property set short; no new setting — No criterion asks for a setting
- (agent, two-way, applied) Is the recording of refused sign-ins changed? → No: the criterion is reworded to what the code does — The owner chose it in chat on 2026-12-19; recording a return that names no sign-in lets one request add a row
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 2) → goto:plan — Gates failed 2 times; returning to phase "plan". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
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

- investigate · investigation: Read the code for each criterion; a person already named returns null, answered 204
- research · research: Compared an inline question, Angular Material's dialog and the browser's dialog element; npm's page refused, the library's own page came back empty
- tests · test-run: New tests fail as they should: server ProjectsTest 4 failed of 44 run (expected 409 but was 204); page 53 failed of 300 (no line, no status, no dialog, focus on BODY); the 72-second session test passes already, 4 of 4 runs
- tests · test-run: Second visit, to correct a wrong test: two AC-4 tests in ProjectsTest counted use_record after a sign-in of their own (shown(id) signs in), failing 'expected 0 but was 1' with the 409 built; the count now comes before it. ProjectsTest: 31 tests, 0 failed. The project page's tests still fail, its unit being unbuilt
- run-tests · test-run: pnpm run test, fresh and alone: exit 0, 17 of 17 tasks in 13m20s; server 425 passed, 0 failed, 0 skipped; page 300; core 1938 passed and 5 skipped; harness 1441; cli 757; viewer 311; shared 114; mcp 103; no failures
- review · review: Independent review of the seven changed source files and six test files against spec, plan, architecture and ENGINEERING.md: 4 Important (README rounding wrong, focus leaves the open dialog when reloading fails, two weak tests), 7 Minor; verdict changes
- tests · test-run: Return visit after review (changes): R-3 and R-5 tests made exact (pass, code is right), R-4 uses REQUESTS_WHILE_WAITING; two tests added for R-2, one fails as it should (focus on the h1 behind the open dialog), one passes; plan gains T-20..T-25 for R-1, R-2, R-7..R-10; R-6 and R-11 left with reasons. project_page.test.ts: 82 tests, 1 failed
- run-tests · test-run: Fresh full run after the review's fixes: exit 1, 16 of 17 tasks; every package passed (page 302, cli 757, harness 1441, core 1938 + 5 skipped, viewer 311, shared 114, mcp 103) but the server had 425 tests with 1 failed: ManyAtOnceTest 'opens four runs of the largest records ... at the image heap of 1 GiB, three at once' got three 500s (intermittent, known before this run, code untouched by this change; two scratch servers and a browser were running). Alone, twice: 11 of 11 passed each time (4m25s, 4m28s)
- review · review: Second visit, fresh reviewer, code as it is now: R-1..R-5, R-7..R-10 resolved (R-10 untested); new Important R-12 (confirming Remove after a failed reload sends it from the error view, dropping its status and hiding a refusal), R-13 (AC-6 dialog text checked by contains), R-14 (ariaDescribedBy untested); Minor R-15, R-16; lint 0, typecheck 0, project_page 82/82; verdict changes
- tests · test-run: Return visit after the second review: AC-6 dialog test made exact and checks aria-describedby (R-13, R-14); added R-12 and R-16 tests; T-26 (R-12) and T-27 (R-15) added to the plan. Page suite: 304 tests, 1 failed, the new R-12 test (removal still sent, status cleared), as expected before T-26
- run-tests · test-run: Fresh full run after the second review's fixes: exit 1, 16 of 17 tasks in 16m17s; every JS package passed (page 304, cli 757, harness 1441, core 1938 + 5 skipped, viewer 311, shared 114, mcp 103); server 425 tests, 1 failed: ReadingBackTest 'checks again the largest record that is nearly all text at the smallest heap, with its mark' (QueryTimeoutException, statement cancelled by its time limit under load; a scratch server was running). Alone: 4 of 4 passed in 42s. Second load-sensitive server test seen this run, beside ManyAtOnceTest; both need a run of their own
- review · review: Third visit, fresh reviewer, code as it is now: R-1..R-16 resolved or left with reasons; new Important R-17 (a failed reload while the dialog asks is announced behind the dialog, never read), R-18 (four not-the-heading focus checks are not exact); Minor R-19..R-21; lint 0, typecheck 0, page 304/304; verdict changes
- tests · test-run: Return visit after the third review: four not-the-heading focus checks made exact (R-18, they pass); added the R-17 test; T-28 added. Page suite: 305 tests, 1 failed, the new R-17 test (the alert is not drawn again: expected true to be false), as expected before T-28
- run-tests · test-run: Fresh full run after the third review's fix, alone on the machine: exit 0, 17 of 17 tasks in 11m10s; server 425 passed; page 305, cli 757, harness 1441, core 1938 + 5 skipped, viewer 311, shared 114, mcp 103
- review · review: Fourth visit, fresh reviewer, code as it is now: R-1..R-21 resolved or left with reasons (R-17 partly, continued as R-22); new Important R-22 (a removal confirmed after a failed reload is dropped without saying so); Minor R-23; lint 0, typecheck 0, page 305/305; verdict changes
- tests · test-run: Return visit after the fourth review: the confirm-after-failed-reload test now also holds the exact line saying the item was not removed (R-22); T-29 added. Page suite: 305 tests, 1 failed, that test (status line missing), as expected before T-29
- run-tests · test-run: Fresh full run after the fourth review's fix, alone: exit 0, 17 of 17 tasks; server 425 passed, page 305, cli 757, harness 1441, core 1938 + 5 skipped, viewer 311, shared 114, mcp 103
- review · review: Fifth visit, fresh reviewer, code as it is now: R-1..R-23 resolved or left with reasons; new Important R-24 (Cancel after a failed reload: no test that nothing is said of a removal), R-25 (the not-removed line is cleared in two places, neither tested); lint 0, typecheck 0, page 305/305; verdict changes
- tests · test-run: Return visit after the fifth review: the Cancel-after-failure test now holds the status lines exactly (R-24); added the test that the not-removed line is gone from a later failure (R-25); T-30 added. Page suite 306 passed: both already hold with the code as it is, as a return visit allows
- run-tests · test-run: Fresh full run after the fifth review's fix, alone: exit 0, 17 of 17 tasks; server 425 passed, page 306, cli 757, harness 1441, core 1938 + 5 skipped, viewer 311, shared 114, mcp 103
- review · review: Sixth visit, fresh reviewer, code as it is now: R-1..R-25 resolved or left with reasons, each checked against code and test (deleting the clear fails test 1511; deleting the confirm guard fails the Cancel test); new finding R-26 Minor only; lint 0, typecheck 0, page 306/306; verdict approve
- security · security-scan: semgrep exit 0 (291 rules, 1566 files, 0 findings); trivy exit 0 (no HIGH/CRITICAL vuln, secret or misconfig); gitleaks exit 0 (no leaks); OWASP A01-A10 reviewed, no new finding; SEC-1 (no rate limit on sign-in) left out of scope
- accessibility · accessibility-check: axe-core 4.11 in headless Chrome, WCAG 2.2 AA tags, dark and light: 14 states (sign-in 2, projects 5, project 7 incl. the Remove dialog), 0 violations, exit 0; keyboard: dialog traps Tab and Shift+Tab, Escape returns focus to Remove, Try again focuses h1 on both pages; status lines live; A11Y-1 Medium (refused field not marked invalid or described by its line), A11Y-2 false positive
- verify · verification: On a running server in headless Chrome by keyboard: AC-1..AC-11 and AC-13..AC-15 pass as observed; AC-12 on a server with a 1-minute idle limit: 5 of 5 trials 200 after 45 s unused, 401 after 70 s; 57 screenshots, visual review passes with V-1 Minor; pnpm run test exit 0, 17/17 tasks

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
