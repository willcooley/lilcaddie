# clubhouse-run-documents — feature report

**Goal:** People read, on the Clubhouse server, the documents a run wrote: its idea, specification, plan, reviews and report. A repository sends them only where a person switched that on for it (lilcaddie clubhouse documents on), apart from the level of its records and off by default. A run's page lists its documents and shows each as text, to whoever may see the run.

**Run:** r_mybmcbfz1835a3 · **Status:** completed · **Risk:** high

**Summary:** A checkout can send the documents a run wrote, as text beside its record and only where a person switched that on, and Clubhouse keeps the latest set and shows each on a page of its own.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/idea.md is complete.
 - output:slug: PASS — slug = "clubhouse-run-documents"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/spec.md is complete.
 - output:has_ui: PASS — has_ui = true
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/impact.md is complete.
 - output:risk: PASS — risk = "high"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/plan.md is complete.
 - custom:units-isolated: PASS — 15 work unit(s) own 37 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 53 AC item(s) from docs/features/clubhouse-run-documents/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 4 OPT item(s) from docs/features/clubhouse-run-documents/research.md are covered.
 - custom:units-isolated: PASS — 15 work unit(s) own 37 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 53 AC item(s) from docs/features/clubhouse-run-documents/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 126 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 53 AC item(s) from docs/features/clubhouse-run-documents/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 15 work unit(s) own 37 file(s), none shared.
 - custom:tasks-done: PASS — All 86 task(s) are done.
 - trace:R:review>plan: PASS — Does not apply to this run: review_verdict is "approve".
 - output:summary: PASS — summary = "A checkout can send the documents a run wrote, as text beside its record and only where a person switched that on, and Clubhouse keeps the latest set and shows each on a page of its own."
 - protect: PASS — 419 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 419 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 419 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 419 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/accessibility.md is complete.
 - custom:accessibility-check: PASS — No accessibility command is set in the loop file, so that a tool was run, and what it found, rests on the agent's word.
 - custom:output-equals: PASS — accessibility_verdict is "pass".
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "pass"
 - protect: PASS — 419 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — 20 real screenshot(s) in docs/features/clubhouse-run-documents/screenshots/. No command is set to take them, so that they show this work rests on the agent's word.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 419 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/clubhouse-run-documents/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 53 AC item(s) from docs/features/clubhouse-run-documents/spec.md are covered.
 - custom:tasks-done: PASS — All 86 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 419 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/clubhouse-run-documents/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 419 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How do a run's documents reach the server? → OPT-1: in a request of their own, after the run's record — The record, its seal and its mark do not change, and off means the request is never made.
- (agent, two-way, applied) Where is the choice to send documents kept? → As a field of .lilcaddie/clubhouse.json, off unless a person switched it on — The owner chose a switch per repository apart from the level, and a person already has to trust that file.
- (agent, one-way, approved) May the text of a run's documents leave the machine? → Yes, where a person switched it on for the repository; recognised secrets are replaced first — It is what the owner asked for. What was sent cannot be called back, and nothing proves that a document holds no secret of an unknown shape.
- (agent, one-way, approved) Where does the server keep documents? → In two tables of its own database, by migration V9 — At most 16 MiB a run, counted against the checkout's quota. Going back to the version before then needs a backup, as with each migration before it.
- (agent, one-way, approved) Where does lilcaddie keep what became of the documents of a sending? → In three new columns of record_deliveries, by a generated migration — clubhouse sent has to say it, and that row holds the rest of the sending. The events table does not change.
- (agent, two-way, applied) Where is the rule for which files are a run's documents? → In core, moved from the viewer — Core may not import the viewer, and two copies of a rule that decides what leaves the machine would drift.
- (agent, two-way, applied) Who may read a run's documents on the server? → Whoever may see the run, the reader's key included — The choice of what leaves is made in the repository.
- (agent, two-way, applied) How many sets of a run are kept? → The latest — No history was asked for, and the quota then counts one set a run.
- (agent, two-way, applied) What becomes of a sending whose documents did not arrive? → It waits, and goes again with its record — One row and one retry for both; the server answers a record it holds as kept.
- (agent, two-way, applied) When are documents sent? → With every record, but not a set the server took already — A person asked to approve a run needs its documents then, and an agent waits for each sending.
- (agent, two-way, applied) How does the page read a run's documents? → With a request of its own — The run's own answer checks the whole record again and stays as it is.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → escalate — Gates pass, but 3 decision(s) need human approval before the loop may continue.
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
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: custom:doc-complete, evidence:verification.
- (policy, two-way, applied) After gates on "verify" (attempt 2) → retry — Gates failed (attempt 2 of 3). Failing: custom:doc-complete, evidence:verification.
- (policy, two-way, applied) After gates on "verify" (attempt 3) → goto:implement — Gates failed 3 times; returning to phase "implement". Failing: custom:doc-complete, evidence:verification.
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

- investigate · investigation: The local viewer alone knows a run's documents; its 6 tests of them pass today; secrets are looked for in the first 200,000 characters of a text only
- research · research: Other tools keep the files work made apart from the record of the work; React writes text as text; a set sent in a request of its own is recommended
- tests · test-run: The new tests fail because the feature is missing: 47 in core, 12 on the command line, 48 of the server, 21 of the page
- tests · test-run: Return to the tests phase to correct two wrong tests and add three: store.test.ts compared names where the newest migration adds columns only, cli_clubhouse.test.ts expected another number of decimals; added a set sent again after an unanswered one, a NUL in a document's name, and a recorded name ending in a slash, which fails as the code does not do it yet (1 failed, 8 passed in run_documents.test.ts)
- run-tests · test-run: pnpm run test exited 0, one package at a time: 977 server tests and 11,289 others passed, 27 skipped, 0 failed. Found earlier: ManyAtOnceTest 'opens two runs of the largest records of the most events at once' failed once with 500 while other suites ran beside it, and passed alone and here; it is a storage time limit under load, in code this change leaves alone
- review · review: Read every line of the change against spec, plan and architecture, as its author; six Minor findings, none that needs code: approve
- security · security-scan: semgrep 0 findings (2,208 tracked files, and 38 new ones apart), trivy 0 HIGH or CRITICAL, gitleaks no leaks; all exit 0
- accessibility · accessibility-check: axe-core 4.14.1 on the running pages, WCAG 2.2 AA: no violation and nothing undecided on 6 states, light and dark, 1280 and 320; keyboard and accessibility tree read by hand: pass
- verify · verification-failure: AC-53 fails: a file the run rendered under a recorded name longer than 400 characters is not listed as left out, it is dropped without a word; in the run's folder such a name is listed
- tests · test-run: document_set.test.ts: 1 failed, 10 passed; the one that fails is the new test for AC-53, a rendered file whose name is longer than 400 characters. viewer documents.test.ts: 7 passed
- run-tests · test-run: pnpm run test: exit 0, 20 of 20 tasks (9 cached). Server 977, core 4919, cli 1177, harness 2153, clubhouse-web 1663, viewer 947, shared 212, mcp 182, ui 38 passed; 0 failed
- review · review: Reviewed again after the fix for AC-53: R-7 fixed, six Minor findings noted, verdict approve
- security · security-scan: After the fix: semgrep 0 findings in 2,210 files and 0 in the new ones, trivy 0 HIGH or CRITICAL, gitleaks no leaks; all exit 0
- accessibility · accessibility-check: Checked again after the fix: axe-core 4.14.1 on the running pages, WCAG 2.2 AA: no violation and nothing undecided on 6 states, light and dark, 1280 and 320; lowest contrast 5.56; Tab reaches every document and leaves the page
- verify · verification: 53 criteria: 48 seen on a running server, 5 by tests run in this phase; all hold, AC-53 after its fix. Full suite exit 0, none failed
- verify · visual-review: Visual review of a run's documents and a document's page: 20 screenshots, 3 minor findings, passes

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
