# clubhouse-live-runs — feature report

**Goal:** A linked checkout sends the record of a run to its Clubhouse server while the run is under way, when it starts, enters a phase or comes to wait for a person, not only when it ends, and the Clubhouse board, Needs you and ticket pages keep themselves up to date and say when a run has not been heard from.

**Run:** r_my7w89b829f69c · **Status:** completed · **Risk:** high

**Summary:** A linked checkout sends a run's record each time the run changes, and the Clubhouse Board, Needs you and ticket pages keep themselves up to date and say when a run is not heard from.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/idea.md is complete.
 - output:slug: PASS — slug = "clubhouse-live-runs"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/spec.md is complete.
 - output:has_ui: PASS — has_ui = true
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/impact.md is complete.
 - output:risk: PASS — risk = "high"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/plan.md is complete.
 - custom:units-isolated: PASS — 4 work unit(s) own 31 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 38 AC item(s) from docs/features/clubhouse-live-runs/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 4 OPT item(s) from docs/features/clubhouse-live-runs/research.md are covered.
 - custom:units-isolated: PASS — 4 work unit(s) own 31 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 38 AC item(s) from docs/features/clubhouse-live-runs/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 114 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 38 AC item(s) from docs/features/clubhouse-live-runs/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 4 work unit(s) own 39 file(s), none shared.
 - custom:tasks-done: PASS — All 65 task(s) are done.
 - trace:R:review>plan: PASS — Does not apply to this run: review_verdict is "approve".
 - output:summary: PASS — summary = "A linked checkout sends a run's record each time the run changes, and the Clubhouse Board, Needs you and ticket pages keep themselves up to date and say when a run is not heard from."
 - protect: PASS — 410 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 410 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 410 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 410 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/accessibility.md is complete.
 - custom:accessibility-check: PASS — No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.
 - custom:output-equals: PASS — accessibility_verdict is "pass".
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "pass"
 - protect: PASS — 410 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — 19 real screenshot(s) in docs/features/clubhouse-live-runs/screenshots/. No command is set to take them, so that they show this work rests on the agent's word.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 410 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/clubhouse-live-runs/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 38 AC item(s) from docs/features/clubhouse-live-runs/spec.md are covered.
 - custom:tasks-done: PASS — All 65 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 410 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/clubhouse-live-runs/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 410 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How does an open page learn of a change? → OPT-1: ask again every 30 seconds with useAsked — No dependency and one place that asks; 30 seconds late is good enough.
- (agent, two-way, applied) What is queued when a run changes? → One waiting record per run and level, in the transaction of the change — A record is built when sent, so one row stands for every change since it was queued.
- (agent, two-way, applied) Who sends the record of a run that goes on, and for how long? → The process that made the change, after its commit, within 2 seconds — lilcaddie has no process that stays; a change never waits longer for a server.
- (agent, two-way, applied) Where is it worked out that a run is not heard from? → In the page, from the state and receivedAt — The server's answers stay as they are; minutes of clock difference do not matter against 4 hours.
- (agent, two-way, applied) Who sends after an approval from a phone? → lilcaddie device approve, once the phone has its answer — The page's server stays as it is and the person does not wait for Clubhouse.
- (agent, two-way, applied) What does the record of a run under way hold? → What one sent at its end holds, at the level chosen — The level goes on meaning one thing. Every run is sent today when it ends, so no field leaves that did not; a record once sent cannot be taken back, as today.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) Who sends after an approval from a phone, in a linked checkout? → lilcaddie device answer, which hands in the phone's code — Corrects the earlier decision: device approve serves only the sandbox's own record, which is not linked, so sending there would never happen.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) What does a page do where the session ended by the time it asks for itself? → It keeps what it shows and says it is not up to date; the sign-in page comes only when a person does something — The sign-in page takes the page's place, which would lose text a person had not saved (AC-32). Found while building; the test for it is still to be added in the tests phase.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) Does a checkout whose record is kept in the sandbox send at an approval there and at a driven start? → Yes, both send as everywhere else — Such a checkout can be linked, so the criteria hold for it. Corrects D-5, which said it is not linked (R-6).
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) When a page a device approves on ends while a run's record is on its way, what is said and when is it closed? → The approval, whatever ends the page; closing waits for the record to be sent or given up — The approval is in the ledger by then, so saying nothing was recorded was untrue; leaving early left the store open (R-14).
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
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:security-scan, custom:output-equals.
- (policy, two-way, applied) After gates on "security" (attempt 2) → goto:implement — Gates failed 2 times; returning to phase "implement". Failing: custom:security-scan, custom:output-equals.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: custom:tasks-done.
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

- investigate · investigation: Records are queued only by endRun; the existing tests on sending at a run's end pass.
- research · research: Four ways compared; asking again every 30 seconds with the existing hook is recommended.
- tests · test-run: Without the feature: 82 tests of the affected files fail (core 19, page 51, MCP 4, dashboard 1, command line 7) and 2 test files cannot load because their modules do not exist yet. A draft of the code was used to find which existing tests change, and was taken out before this run.
- run-tests · test-run: Every suite run afresh, exit 0: 11,033 TypeScript tests passed, 27 skipped, 0 failed; 835 Kotlin tests passed, 0 skipped, 0 failed. Gradle had reused its earlier result in the first run, so the Kotlin tests were run again with --rerun.
- review · review: A subagent that wrote none of the work read the whole diff and the four documents: changes, with 2 Critical, 9 Important and 1 Minor finding in review.md. The session that wrote the work records this for it.
- tests · test-run: Return visit after the review. 36 cases added for R-1 to R-10; 10 fail against the code as it is, each for its finding's fault; the rest pass and were each seen to fail with the line they guard taken out (23 of 23). No test was weakened or taken out, no code written. architecture.md D-5, investigation.md and the file lists of U-1 and U-2 were corrected for R-6 and R-12.
- tests · test-run: Correction of the record before this one: 32 cases were added, not 36: 22 of the page, 3 in core, 5 of the command line, 1 of the MCP server and 1 of the dashboard. 10 fail, 22 pass.
- run-tests · test-run: Every suite run afresh, none from the cache: TypeScript 11,065 passed, 27 skipped, 0 failed; Kotlin 835 passed, 0 skipped, 0 failed. Both exit 0.
- review · review: A fresh subagent that wrote none of the work read the whole diff and tried changes in a copy: R-1 to R-12 resolved; open: 1 Critical (R-13), 4 Important (R-14 to R-17), 1 Minor (R-18). Verdict: changes.
- tests · test-run: Second return visit: 21 tests added for R-13 to R-17, no code changed. 12 of them fail, each for the fault its finding names, and 9 pass. Each of 9 guarded behaviours was taken out in turn and a test noticed; the guard against a second answer (R-16) could not be judged yet, as its test already fails because closing the page leaves the store open.
- run-tests · test-run: Every suite run afresh, none from the cache: TypeScript and Kotlin (835 passed, 0 skipped, 0 failed) both exit 0; the counts of each TypeScript suite are in the output.
- review · review: A fresh subagent that wrote none of the work read the whole diff and tried changes in a copy: R-14 to R-18 resolved; open: R-13 in part (Critical), R-19 and R-20 (Important). Verdict: changes.
- tests · test-run: Third return visit: 7 tests added for R-13, R-19 and R-20, no code changed. 4 fail for the fault the findings name; 3 pass, and each behaviour they guard was taken out in turn and noticed.
- implement · test-run: Corrects evidence #34, which was written before its check was read. That check changed another line of asked.ts than R-20 names, and live_pages.test.ts did not notice. Done again against every page test: the line R-20 names (asked.ts:92) is noticed by 2 of the new tests, the other line by 1 test that was there before. The third guard was noticed as #34 says.
- run-tests · test-run: Fresh, none from the cache. TypeScript: exit 0, 11,093 passed, 27 skipped, 0 failed. Kotlin beside it and a reviewer: exit 1, 834 of 835 passed; ManyAtOnceTest 'opens four runs and takes four of the largest records at once at the image's heap of 1 GiB' met three answers of 500. Kotlin again with nothing beside it: exit 0, 835 of 835. The test fails only sometimes, under load; the server's code is not changed here, and branch fix/clubhouse-500-under-load, not merged, is about such answers.
- review · review: A fresh subagent that wrote none of the work read the whole diff and tried changes in a copy: R-13, R-19 and R-20 resolved; open: R-21 and R-22 (Critical), R-23 (Important). Verdict: changes.
- tests · test-run: Fourth return visit: 5 tests added for R-21, R-22 and R-23, no code changed. 4 fail for the fault the findings name; the one for R-23 passes, and failed once the line it guards was taken out.
- run-tests · test-run: Every suite run afresh, none from the cache: TypeScript 11,098 passed, 27 skipped, 0 failed; Kotlin, alone, 835 passed, 0 skipped, 0 failed. All exit 0.
- review · review: A fresh subagent that wrote none of the work read the whole diff, went through the ways a page refreshes one by one, and tried changes in a copy: R-21 to R-23 resolved; open: R-24, R-25, R-26 (Critical), R-27, R-28 (Important), R-29 (Minor). Verdict: changes.
- tests · test-run: Fifth return visit: 7 tests added for R-24 to R-28, no code changed. 6 fail for the fault the findings name; the one for R-28 passes, and failed once what it guards was taken out. R-29 is left, with the reason in plan.md.
- run-tests · test-run: Run afresh, none from the cache. First run: 1 core test failed (refresh_limits.test.ts, a long path in Python: 2178 ms, limit 2000) beside another lane and a reviewer, which stopped the harness and cli suites; no codemap file is changed here. Core, harness and cli run again without other suites: all pass, that test in 1824 ms, near its limit. In all TypeScript 11,105 passed, 27 skipped; Kotlin, alone, 835 passed.
- review · review: A fresh subagent that wrote none of the work read the whole diff, played the Board at random 1,900 times and took changed lines out in a copy: R-24 to R-28 resolved; open: R-30 (Critical), R-31 (Important), R-32 and R-29 (Minor). Verdict: changes.
- tests · test-run: Sixth return visit: 3 tests added for R-30 to R-32, no code changed. 2 fail for the fault the findings name; the one for R-31 passes, and failed once what it guards was taken out. R-29 is answered by a line of the README.
- run-tests · test-run: Every suite run afresh, none from the cache: TypeScript 11,108 passed, 27 skipped, 0 failed; Kotlin, alone, 835 passed, 0 skipped, 0 failed. All exit 0.
- review · review: A fresh subagent that wrote none of the work read the whole diff and played a ticket's page, Needs you and the Board with a ticket at its side at random, 600 times each: R-29 to R-32 resolved; open: R-33 (Critical). Verdict: changes.
- tests · test-run: Seventh return visit: 1 test added for R-33, no code changed. It fails for the fault the finding names.
- run-tests · test-run: Every suite run afresh, none from the cache: TypeScript 11,109 passed, 27 skipped, 0 failed; Kotlin, alone, 835 passed, 0 skipped, 0 failed. All exit 0.
- review · review: A fresh subagent that wrote none of the work read the whole diff, tried both cases of R-33, played the pages (1,700) and the sending (120) at random and took lines out in copies: no finding open. Verdict: approve.
- security · security-scan: semgrep exit 1: 1 finding, a false positive in packages/ui/src/text_sizes.test.ts, from develop and not from this change; trivy exit 0; gitleaks exit 0. The 8 files not in git yet, scanned as a copy: semgrep exit 0.
- tests · test-run: Return visit to tests: 8 tests fail, as they should before the code: 7 in clubhouse-web by the new names of two buttons (T-64), 1 in core by the wording of a refused record (T-65). packages/ui text_sizes: 6 of 6 pass with one written pattern, and fail where a size or a name in theme.css is changed.
- run-tests · test-run: Fresh, uncached, after the last edit: TypeScript 11,110 passed, 0 failed (27 skipped, for other platforms); Kotlin 835 run alone, see data. pnpm verify exit 0 before it.
- review · review: Ninth review, by a session that wrote none of the work: approve. R-34 to R-36, all Minor. R-35 and R-36 are wording in documents, put right after the review as it asks; R-34 is left and goes into security.md as SEC-3.
- security · security-scan: semgrep exit 0, 0 findings (291 rules, 2116 tracked files; the 8 new files as a copy: exit 0); trivy exit 0; gitleaks exit 0.
- accessibility · accessibility-check: axe-core 4.14.1 on 12 screens in light and dark: no violations. Keyboard and accessibility tree looked at on each: pass. A11Y-1 fixed before; A11Y-2 (Medium, older, shared button) left.
- verify · verification: 38 criteria observed: AC-1 to AC-19 by the engine's tests against a stand-in server, AC-20 to AC-38 against the built server in Chrome. Not tried: a checkout sending by itself to a running server, which needs a person's commands.
- verify · visual-review: Visual review of the Board, Needs you, a ticket and a run: 19 screenshots, 1 important finding, older than this change and in the shared button, 1 minor; does not pass

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
