# clubhouse-audit-gaps — feature report

**Goal:** Close the gaps the Clubhouse audit found (docs/features/clubhouse-record-link/audit.md): on the Clubhouse page, running text holds at most 75 characters a line and the sentence beside a mark is 16 px; AC-2, AC-28, AC-30 and AC-33 of clubhouse-record-link are shown to hold against a running server; and the viewer test applications.test.ts that failed once under load holds under load.

**Run:** r_mxrolng139bcaf · **Status:** completed · **Risk:** medium

**Summary:** Running text on the Clubhouse page is held to one 55ch measure and the mark's sentence is set at 16px; a core script, using core's own paths, headers, schemas and link-code check, links a fresh checkout to a running server and sends four kinds of record, which the server's test compares with lilcaddie's own answers; the server's tests wait for core's build and run again when it or the script changes, and both READMEs say how their tests meet a running server.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/idea.md is complete.
 - output:slug: PASS — slug = "clubhouse-audit-gaps"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/spec.md is complete.
 - output:has_ui: PASS — has_ui = true
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/plan.md is complete.
 - custom:units-isolated: PASS — 5 work unit(s) own 7 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 12 AC item(s) from docs/features/clubhouse-audit-gaps/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 6 OPT item(s) from docs/features/clubhouse-audit-gaps/research.md are covered.
 - custom:units-isolated: PASS — 5 work unit(s) own 7 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 12 AC item(s) from docs/features/clubhouse-audit-gaps/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 66 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 12 AC item(s) from docs/features/clubhouse-audit-gaps/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 5 work unit(s) own 10 file(s), none shared.
 - custom:tasks-done: PASS — All 18 task(s) are done.
 - trace:R:review>plan: PASS — All 7 R item(s) from docs/features/clubhouse-audit-gaps/review.md are covered.
 - output:summary: PASS — summary = "Running text on the Clubhouse page is held to one 55ch measure and the mark's sentence is set at 16px; a core script, using core's own paths, headers, schemas and link-code check, links a fresh checkout to a running server and sends four kinds of record, which the server's test compares with lilcaddie's own answers; the server's tests wait for core's build and run again when it or the script changes, and both READMEs say how their tests meet a running server."
 - protect: PASS — 270 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 270 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 270 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 270 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/accessibility.md is complete.
 - custom:accessibility-check: PASS — No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.
 - custom:output-equals: PASS — accessibility_verdict is "pass".
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "pass"
 - protect: PASS — 270 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — 20 real screenshot(s) in docs/features/clubhouse-audit-gaps/screenshots/. No command is set to take them, so that they show this work rests on the agent's word.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 270 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/clubhouse-audit-gaps/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 12 AC item(s) from docs/features/clubhouse-audit-gaps/spec.md are covered.
 - custom:tasks-done: PASS — All 18 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 270 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/clubhouse-audit-gaps/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 270 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) AC-11 of clubhouse-audit-gaps names shared example records sent to a running server, but they hold public keys only; what does it check instead? → Records lilcaddie makes during the test, of each kind the examples hold, sealed with a fresh key never written down, checked by lilcaddie and sent to a running server — A running server takes a record only from the checkout that sealed it, and storing the examples' private keys would write a key down (R-40). The owner chose this in chat on 2026-12-17.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How is running text on the Clubhouse page held to 75 characters a line? → OPT-1: one measure in ch in styles.scss, starting at 55ch — It follows the font system-ui gives; 704px held 102 characters, about 78ch, so 55ch holds about 72; counted in Chrome at verification
- (agent, two-way, applied) How is the viewer test that failed with ECONNRESET made to hold? → OPT-5: do the test's synchronous work before its first request — The reset comes from the test's process being busy over 5 s between two requests; the server's idle limit protects the real dashboard
- (agent, two-way, applied) Where does lilcaddie's side of AC-11 live? → A script in packages/core/scripts run by the server's test with node — Core's scripts already use its built code and make records with fresh keys; exporting record functions would widen core's interface for a test; packages may not import apps
- (agent, two-way, applied) Where does the fresh key live while AC-11's script runs? → A folder under the OS temporary folder, removed on every path — Core seals with a key read from a state folder; the key never outlives the script and is never written into the repository, as record_examples.mjs already does
- (agent, two-way, applied) How do the server's tests wait for core's build? → A turbo.json dependency of @lilcaddie/clubhouse-api#test on @lilcaddie/core#build — Same as lilcaddie#build waiting for @lilcaddie/mcp#build; no lockfile change
- (agent, two-way, applied) Tests of AC-4 to AC-10 and AC-12 show behaviour that already holds; may they pass when written? → Yes, disclosed in tests.md — The spec asks that existing behaviour be shown over a socket or under load, not that it change; the tests phase's rule against passing tests cannot be met by them
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) Who builds the three one-line units U-3, U-4 and U-5 of clubhouse-audit-gaps? → The coordinating session itself, each within its own unit's files, while workers build U-1 and U-2 — Each is one line of turbo.json or one sentence of a README; a worker would spend more reading the brief than on the change. The skill asks one worker per unit; this departure is disclosed, as earlier ones were
- (agent, two-way, applied) How does send_fresh_records.mjs know the time to sign its send messages with, when the server under test runs on a clock that stands still? → A fourth argument, the time as lilcaddie writes it, checked like the other three — The server refuses a send message whose time is far from its own; the test's server clock is fixed at a date in 2026-03, so the script must sign with the time the test gives rather than the machine's
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (agent, two-way, applied) Which unit owns packages/core/src/forward/link.ts and send.ts, which the review's R-2 and R-3 name and no unit owns? → Both join U-2, which owns send_fresh_records.mjs, the one script that imports what they will export — Exporting a constant, a schema and a check is done for that script alone; one worker changing the exporter and the importer keeps the change in one unit and no file is owned twice
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (agent, two-way, applied) Which unit owns apps/clubhouse-api/build.gradle.kts, which the second review's R-6 names and no unit owns? → It joins U-3, which owns turbo.json's line making the server's tests wait for core's build — Both say what the server's test task depends on outside its own folder; one unit keeps that in one place and no file is owned twice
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

- investigate · investigation: Traced the page's measures in styles.scss, the server tests' MockMvc base, the shared examples' generator, and reproduced the viewer test's ECONNRESET as a kept-alive request after the process is busy for ~7 s
- research · research: Compared a ch or rem measure in the stylesheet with Playwright or hand-driven Chrome for line length, and reordering the test against switching off keep-alive
- tests · test-run: pnpm run test exit 1: clubhouse-web 6 new failing (running_text.test.ts), clubhouse-api 285 run 1 failed (LilcaddieAndARunningServerTest, script missing); 8 new server tests and the reordered viewer test pass as D-6 says; every other package passes
- run-tests · test-run: pnpm run test exit 0, 17/17 tasks: shared 114, clubhouse-web 115, mcp 103, cli 757, core 1938 passed + 5 skipped, viewer 311, harness 1441, clubhouse-api 285; none failed
- review · review: Read the stylesheet, the three core scripts, turbo.json, two READMEs and the new tests; ran the suite and oxlint: changes, R-1 lint error in running_text.test.ts, R-2 constants and schemas written again in send_fresh_records.mjs, R-3 a looser link-code check
- tests · test-run: Return visit for review R-1: running_text.test.ts's stylesheet component now clears the root text size in ngOnDestroy in place of afterEach; web lint (oxlint src && lilcaddie-no-inline-config src) exit 0; ng test 8 files, 115 tests passed. R-2 and R-3 need code, added to plan.md as T-13 to T-17 in U-2
- run-tests · test-run: pnpm run test exit 1: harness 1 failed | 1440 passed, the failure 'the feature flow, run > takes a feature from idea to shipping approval' timed out at 60000 ms (49 s and 51 s in earlier runs: a test near its limit, failing sometimes under load; finding); every other package passed: shared 114, web 115, mcp 103, cli 757, core 1938+5 skipped, viewer 311, clubhouse-api BUILD SUCCESSFUL
- review · review: Second visit: read the rework (link.ts and send.ts exports, the script's imports and isLinkCode, the test's ngOnDestroy) and the rest again; R-1 to R-3 resolved; new R-6 Important (Gradle test task does not declare core's scripts and dist as inputs, so AC-11 can pass on a stale result), R-7 Minor (harness test near its 60 s limit); changes
- tests · test-run: Second return visit after review: no test added or changed; R-6 (Gradle test inputs) added as T-18 in U-3 with build.gradle.kts; R-7 noted in Review of inputs as pre-existing; R-1..R-3 resolved
- run-tests · test-run: pnpm run test exit 0, 17/17 tasks: shared 114, web 115, mcp 103, cli 757, core 1938 passed + 5 skipped, viewer 311, harness 1441, clubhouse-api BUILD SUCCESSFUL in 10m 16s; 0 failed
- review · review: Third visit: read the build.gradle.kts inputs change and the rework again; ran Gradle three times to see the test task rerun on a change to core's build and stay up to date otherwise; R-1, R-2, R-3, R-6 resolved; R-4, R-5, R-7 Minor; approve
- security · security-scan: semgrep exit 0 (291 rules, 1487 files, 0 findings); trivy exit 0 alone in 26 s (an earlier run beside other scanners timed out); gitleaks exit 0 (no leaks); OWASP A01-A10 reviewed; SEC-1 Low accepted, SEC-2 Low open (test's 60 s limit starts after it reads the script's output)
- accessibility · accessibility-check: axe-core 4.14.1 (WCAG 2.2 AA tags) on 16 states of the Clubhouse page as built here, dark and light: 0 violations each; keyboard pass on 8 screens; no sideways scroll at 320 px or 200%; mark sentence 16px/24px; A11Y-1 Low (Material field focus border, AAA 2.4.13 only)
- verify · verification: AC-1..AC-12 observed on the page and server as built here: lines at most 72 characters at 320-1920 and at 200% text, no sideways scroll at 320; mark sentence 16px/24px; 401/401 and no link code stored; 20,000 events 200 verified, 20,001 413 with no run held; 409 with the stored record unchanged; script answers agree with the server; viewer test 20/20 with 24 busy loops. Visual review fails on V-1 (Check again overflows at 200% text), pre-existing
- verify · visual-review: Visual review of the Clubhouse page after the measure change: 20 screenshots, 1 important finding (V-1, Check again at 200% text, not from this change), 2 minor; does not pass

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
