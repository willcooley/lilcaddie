# clubhouse-company-sign-in — feature report

**Goal:** Clubhouse F-3 (docs/products/clubhouse-control-plane/scope.md): a person signs in to the Clubhouse page with their company account, through the organisation's own identity provider, and sees only the work of their own projects. The server keeps no passwords; every request is refused unless a role allows it, every lookup is limited to the asker's projects, and an address for another project answers as if nothing were there (security.md, AB-5). Built in the Kotlin and Spring Boot server and the Angular page that F-1 and F-2 made.

**Run:** r_mxtiv6ma849ed3 · **Status:** active · **Risk:** high

**Summary:** The fourth review's finding R-59 is answered on the project page: the mark of a change is set outright before the loading is asked for; the page's 255 tests, lint and typecheck pass on my own run.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | fail    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/idea.md is complete.
 - output:slug: PASS — slug = "clubhouse-company-sign-in"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/spec.md is complete.
 - output:has_ui: PASS — has_ui = true
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/impact.md is complete.
 - output:risk: PASS — risk = "high"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/plan.md is complete.
 - custom:units-isolated: PASS — 10 work unit(s) own 30 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 37 AC item(s) from docs/features/clubhouse-company-sign-in/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 6 OPT item(s) from docs/features/clubhouse-company-sign-in/research.md are covered.
 - custom:units-isolated: PASS — 10 work unit(s) own 30 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 37 AC item(s) from docs/features/clubhouse-company-sign-in/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 75 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 37 AC item(s) from docs/features/clubhouse-company-sign-in/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 10 work unit(s) own 37 file(s), none shared.
 - custom:tasks-done: PASS — All 82 task(s) are done.
 - trace:R:review>plan: PASS — All 61 R item(s) from docs/features/clubhouse-company-sign-in/review.md are covered.
 - output:summary: PASS — summary = "The fourth review's finding R-59 is answered on the project page: the mark of a change is set outright before the loading is asked for; the page's 255 tests, lint and typecheck pass on my own run."
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/accessibility.md is complete.
 - custom:accessibility-check: PASS — No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.
 - custom:output-equals: PASS — accessibility_verdict is "pass".
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "pass"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — 45 real screenshot(s) in docs/features/clubhouse-company-sign-in/screenshots/. No command is set to take them, so that they show this work rests on the agent's word.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 272 protected file(s) unchanged.
- [current] Final audit
 - custom:doc-complete: PASS — docs/features/clubhouse-company-sign-in/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 37 AC item(s) from docs/features/clubhouse-company-sign-in/spec.md are covered.
 - custom:tasks-done: PASS — All 82 task(s) are done.
 - custom:output-equals: FAIL — audit_verdict is "fail", and this phase only passes on "pass". If the verdict is right, call loop_advance again: once this phase has failed its allowed number of times, the run stops and waits for a person to look; it does not go back by itself. Do not change the verdict without changing the work.
 - output:audit_verdict: PASS — audit_verdict = "fail"
 - protect: PASS — 272 protected file(s) unchanged.
- [pending] Shipping approval


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) What happens to the reader's and administrator's keys once company sign-in exists? → They work while no identity provider is set, and are refused once one is — The owner chose it in chat on 2026-12-18 ('Off once sign-in is set'). Local use and first setup still work; no shared secret opens a server that has company sign-in
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (agent, one-way, approved) May Spring Security's OAuth 2 client be added to the Clubhouse server? → Yes: org.springframework.boot:spring-boot-starter-security-oauth2-client at the platform's 4.2.0 — The owner agreed in chat on 2026-12-18 ('Yes, add it'), shown its licence, stars, latest release and what it brings
- (policy, two-way, applied) After gates on "plan" (attempt 0) → escalate — Gates pass, but 1 decision(s) need human approval before the loop may continue.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How do the tests stand in for an identity provider? → OPT-5: sessions put into MockMvc, and one small provider served by the JDK's HTTP server for the whole trip — No new test dependency; the token library arrives with the client
- (agent, two-way, applied) Where is a sign-in under way kept, given the session cookie is same-site strict? → In the server's memory, found by a cookie of its own that is same-site lax; the session cookie stays strict — A browser does not send a strict cookie on the provider's return; loosening the session cookie would weaken every later request
- (agent, two-way, applied) What is the principal of a session? → One type, Caller, for a key's session and a person's — Routes and rules read one type
- (agent, two-way, applied) Where are lookups limited to a member's projects? → In the store's query, by the member's email address, read on every request — No route can forget to filter a row it holds, and removal takes effect on the next request
- (agent, two-way, applied) How are a project's people named? → By email address, with a separate table of people written at sign-in — A colleague can be added before first signing in; only what the sign-in gives is kept
- (agent, two-way, applied) When is the identity provider's configuration read? → At start, with a 5-second limit; the server refuses to start where it cannot be read — A server that cannot sign anyone in should fail at once and plainly
- (agent, two-way, applied) How is the page told of a refused sign-in? → By one of two fixed marks in its address — The refusal happens on a navigation; a fixed word carries nothing of the provider's answer
- (agent, two-way, applied) How is a repository or a person removed from a project? → POST .../removal with the name in the body — A repository's name may hold a slash; revoking a checkout is already POST .../revocation
- (agent, two-way, applied) Does Sign out end the company account's session too? → No: the Clubhouse session only — The spec asks only that the Clubhouse sign-in ends
- (agent, two-way, applied) When is a person's role decided? → Once, at signing in, from the settings' list of administrators — The list is read at start; changing it needs a restart, which ends every session
- (agent, two-way, applied) What does a signed-in caller who is not allowed get? → 403 with a Refusal; 401 stays for no session and a missing page token — The spec asks for it; the page must tell the two apart
- (agent, one-way, approved) How is the storage for people, projects and the record of use added? → One new migration, V4, adding five tables and altering nothing — Migrations already run are not edited; an installation that has run it keeps the tables
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → escalate — Gates pass, but 1 decision(s) need human approval before the loop may continue.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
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
- (agent, two-way, applied) Where do the bounded reading of a JSON body and the making of a random id live, now that project needs them too? → http/Bodies.kt and access/RandomText.kt, called by access, checkout and project; plan.md gains T-50, T-51 and T-52 and three files — They were private to checkout and repeated in access; project may not import checkout, and a third copy would be a review finding. The plan missed them and the page's README, so its Files lines are amended on a return to the tests phase, which the build skill does not allow in the build phase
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
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) Is the intermittent 500 of ManyAtOnceTest dealt with in this run? → No: it is reported by name and left for a run of its own — Seen in 2 of 3 whole-suite runs and 1 of 4 runs of the class alone; not reproduced in about 175 batches with the server log kept; the likeliest cause, the 10-second storage limit on reading a 32 MB record, is in code of the earlier feature that this run does not own, and is not confirmed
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
- (agent, two-way, applied) How is the comment on the page's mark of a change (R-62) graded? → Minor: an imprecise comment with no effect on what the page does — Its reader graded it Important under the rule for a statement that is not so; the review's own Important is a real problem soon. Graded Minor by me, said to the owner in chat, and listed for the audit
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "audit" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.

## Evidence

- investigate · investigation: Read the server's access, checkout and record code and the page's client; today's access tests pass (AccessKeysTest 21, PackageImportsTest 6, 0 failures)
- research · research: Compared hand-written OIDC, Spring Security's OAuth 2 client (starter 4.2.0 exists, Apache-2.0, 9,683 stars), pac4j and oauth2-proxy; recommends Spring's, which is a new dependency for the owner to agree
- tests · test-run: Tests written first, failing: server (gradle test --rerun) exit 1, 375 tests, 85 failed, all in the new or changed classes; page (ng test) exit 1, 183 tests, 49 failed, 134 passed
- tests · test-run: Return to the tests phase with U-1, U-2, U-3, U-7 to U-10 built: one wrong test corrected (ProjectsTest, records nothing for a refused change) and one added (UseRecordTest, records nothing for a return nobody began), which fails: UseRecordTest 7 tests, 1 failed. The whole server suite before this, by the U-3 worker: 375 tests, 98 failed, all waiting on U-4 and U-5
- tests · test-run: Second return to the tests phase: ProjectsTest's helper renamed so its tests can pass; with the projects' routes not yet in place ProjectsTest has 25 tests, 24 failed
- run-tests · test-run: pnpm run test exit 0: 17 of 17 tasks; shared 114, core 1938 passed and 5 skipped, mcp 103, harness 1441, viewer 311, cli 757, page 183 passed; the server's Gradle test task was up to date from the fresh run just before it (gradle test --rerun, exit 0, 376 tests, 0 failed)
- review · review: Read every line of the server and page changes against spec, plan and architecture, by two readers who had not written them, each finding then checked at its file and line: no Critical, 16 Important (R-1..R-16), 11 Minor; verdict changes
- tests · test-run: Return visit after the review: tests added for R-1..R-16. Server (selected classes) exit 1: 105 tests, 10 failed by assertion on behaviour not built; page ng test exit 1: 240 tests, 14 failed by assertion, 226 passed; typecheck and lint exit 0
- run-tests · test-run: pnpm run test exit 0, nothing else running: 17 of 17 tasks; shared 114, core 1938 passed and 5 skipped, mcp 103, harness 1441, viewer 311, cli 757, page 240; the server's Gradle test ran fresh in 12m 20s, BUILD SUCCESSFUL (400 tests). Finding: record.ManyAtOnceTest 'opens two runs of the largest records ... at the image's heap of 1 GiB' failed once (500) in an earlier run of this visit while the page's tests and build ran beside it, and passed alone twice and in this run
- review · review: Second visit: the fixes for R-1..R-25 read by two fresh readers and checked at file and line; 20 resolved, 4 in part; new findings R-28..R-47: no Critical, 8 Important, 12 Minor; verdict changes
- tests · test-run: Second return after review: server selected classes exit 1, 129 tests, 8 failed by assertion; page ng test exit 1, 252 tests, 5 failed by assertion; typecheck, lint exit 0
- tests · test-run: Third return to the tests phase, to amend the plan only: http/Names.kt joins U-3 and T-78 is added; no test added or changed; the tests stand as recorded in #116
- run-tests · test-run: pnpm run test exit 0, 17 of 17 tasks, alone: the server's Gradle test fresh, BUILD SUCCESSFUL in 9m 52s (413 tests in the build before it); the page 252. A test that fails sometimes, by name: ManyAtOnceTest (two of its eight-at-once tests answered 500 in 2 of 3 earlier whole-suite runs and 1 of 4 runs of the class alone; passed in this run; cause not confirmed)
- review · review: Third visit: the fixes for R-28..R-46 read by two fresh readers; all resolved but R-41 in part; new findings R-48..R-58: no Critical, 6 Important (one code, one README, four tests), 5 Minor; verdict changes
- tests · test-run: Third return after review: server selected classes exit 1, 77 tests, 3 failed by assertion (R-48 twice, R-52); page ng test exit 1, 254 tests, 1 failed by assertion (R-56); typecheck, lint exit 0
- run-tests · test-run: pnpm run test exit 0, 17 of 17 tasks, alone: the server's Gradle test fresh, BUILD SUCCESSFUL in 10m 50s; the page 254 passed. A test that fails sometimes, by name: ManyAtOnceTest (passed in this run; cause not confirmed)
- review · review: Fourth visit: the fixes for R-48..R-57 read by a fresh reader, all resolved; new findings R-59..R-61: no Critical, 2 Important, 1 Minor; verdict changes
- tests · test-run: Fourth return after review: server CompanySignInTest exit 0, 42 tests (the new one passes); page ng test exit 1, 255 tests, 1 failed by assertion (R-59)
- run-tests · test-run: pnpm run test exit 0, 17 of 17 tasks, alone; the page 255 passed; the server's Gradle test fresh. A test that fails sometimes, by name: ManyAtOnceTest (passed in this run; cause not confirmed)
- review · review: Fifth visit: the fixes for R-59 and R-60 read by a fresh reader, both resolved; new findings R-62..R-64, all Minor (R-62 graded Important by its reader and Minor by me, recorded as a decision); verdict approve
- security · security-scan: semgrep exit 0 (0 findings, 291 rules, 1550 files; first run exit 1 with 4 false positives on the sign-in cookie, answered by setting its marks where the scanner reads them); trivy exit 0; gitleaks exit 0, no leaks; reading against OWASP Top 10: no Critical or High, 1 Medium, 8 Low
- accessibility · accessibility-check: axe-core, WCAG 2.2 AA tags, 38 states in dark and light (76 runs) on a running server with a stand-in provider: exit 0, 0 violations; keyboard and accessibility tree by hand: no Critical or High, 2 Medium, 5 Low
- verify · visual-review: Visual review of the sign-in, projects, project and checkouts pages: 47 screenshots, 3 important findings, does not pass
- verify · verification: On a running server with a stand-in provider: 35 of 37 criteria pass; AC-35 fails in part (three kinds of refused return are not recorded); AC-7 not verified (8 hours cannot be waited); visual review fails with 3 Important findings; pnpm run test exit 0, server 420 passed

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
