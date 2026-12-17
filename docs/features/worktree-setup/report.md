# worktree-setup — feature report

**Goal:** A new worktree is ready to work in: lilcaddie runs the setup commands a repository names in its trusted .lilcaddie/config.json (and copies the ignored files it lists) right after it makes a run/ or work/ worktree, uses them for land when --prepare is not given, and when setup fails keeps the worktree, records the command and exit code but not the output, and tells the agent through loop_status to stop and report.

**Run:** r_mxqj2h9aa4ca04 · **Status:** completed · **Risk:** medium

**Summary:** A repository can state worktree preparation (setup commands, ignored files to copy, a time limit) in its trusted config; work start, start --worktree, loop_start with worktree and land run it, record the outcome in the new checkout without output or contents, keep a checkout whose preparation failed (exit 2, status says not ready), copy nothing reached through a link, and undo a work start that fails after its claim.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/worktree-setup/idea.md is complete.
 - output:slug: PASS — slug = "worktree-setup"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/worktree-setup/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/worktree-setup/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/worktree-setup/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/worktree-setup/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/worktree-setup/plan.md is complete.
 - custom:units-isolated: PASS — 11 work unit(s) own 15 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 39 AC item(s) from docs/features/worktree-setup/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/worktree-setup/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 4 OPT item(s) from docs/features/worktree-setup/research.md are covered.
 - custom:units-isolated: PASS — 11 work unit(s) own 16 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/worktree-setup/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 39 AC item(s) from docs/features/worktree-setup/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 66 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/worktree-setup/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 39 AC item(s) from docs/features/worktree-setup/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 11 work unit(s) own 19 file(s), none shared.
 - custom:tasks-done: PASS — All 59 task(s) are done.
 - trace:R:review>plan: PASS — All 22 R item(s) from docs/features/worktree-setup/review.md are covered.
 - output:summary: PASS — summary = "A repository can state worktree preparation (setup commands, ignored files to copy, a time limit) in its trusted config; work start, start --worktree, loop_start with worktree and land run it, record the outcome in the new checkout without output or contents, keep a checkout whose preparation failed (exit 2, status says not ready), copy nothing reached through a link, and undo a work start that fails after its claim."
 - protect: PASS — 254 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 254 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/worktree-setup/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 254 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/worktree-setup/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 254 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 254 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/worktree-setup/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe. Caveat: It was made by the session that wrote the work, not by a separate one.
 - protect: PASS — 254 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/worktree-setup/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 39 AC item(s) from docs/features/worktree-setup/spec.md are covered.
 - custom:tasks-done: PASS — All 59 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 254 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/worktree-setup/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 254 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How does a repository state worktree preparation, and which files are copied? → OPT-1: a `worktree` section in the trusted .lilcaddie/config.json with `setup` commands, an exact `copy` list and `minutes`; run with execCommandHere; ignored-ness checked with ignoredPaths. No dependency. — Only option where both the commands and the copied files are covered by lilcaddie trust; the config is already zod-parsed and in the trust digest. The owner chose the exact list over .worktreeinclude (OPT-2) on 2026-12-16; worktrunk (OPT-3) is an outside binary with its own approvals; a git hook (OPT-4) is not shared and lilcaddie makes worktrees with hooks off.
- (agent, two-way, applied) Where does work-checkout preparation live, given engine/ never imports project/? → A new project-level function startWorkCheckout in packages/core/src/project/work_checkout.ts: checks trust, calls engine.startWork, copies definitions, prepares. `lilcaddie work start` calls it; Engine.startWork is unchanged. — The project folder is the only one that knows where files live (its README), and beside.ts already does the same for runs; putting file copying and command running in engine.ts would make engine import project.
- (agent, two-way, applied) How is a preparation recorded, and how long does 'not ready' last? → One new event kind `checkout.prepared` appended to the new checkout's own store, payload {ready, commands:[{command, code, seconds}], copied, notCopied, failed?, timedOut?}, no output or contents. The status shows not ready while the last checkout.prepared is ready:false and no run.started follows it. A beside run whose preparation fails is not started; Beside gains `prepared` and a nullable runId. — A kind of its own says what happened and is easy to read back; it is a code list entry, not a table change. Each checkout has its own store (owner's answer), so the agent there reads it. Starting a run is the person's way to move on, since re-running preparation is out of scope. Not starting a failed beside run keeps the agent from working in an unready checkout.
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
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: custom:tests-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → escalate — Every other gate passes; this phase needs human approval before the loop may continue. Failing: approval.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- investigate · investigation: Ran the existing beside and landing tests: worktree making and landing's --prepare behave as read (41 tests pass)
- research · research: Read how Claude Code, Paseo, Conductor, worktrunk and git prepare new worktrees; four share .worktreeinclude, only worktrunk asks approval for project commands
- tests · test-run: New tests fail before the feature exists: 30 failed, 96 passed in 8 files; prepare.test.ts and work_checkout.test.ts fail on their missing modules
- tests · test-run: Return visit: four wrong tests corrected (landing fixture, output marker, timeout length, work status) plus a lint fix; the three files now pass, 56 of 56
- run-tests · test-run: Full suite: 4,374 passed, 1 skipped, 1 failed (harness hook_server 5 s timeout under load, unchanged package); that file passes alone, 8 of 8
- review · review: Read the whole diff (independent reviewer plus my checks of each finding): 8 Important, 10 Minor, verdict changes
- tests · test-run: Return visit after review: tests added for R-1..R-9, R-14, R-15; core 4 failed | 64 passed, CLI 4 failed | 1 passed, MCP 12 passed
- run-tests · test-run: Full suite after review fixes: 4,391 passed, 1 skipped, 1 failed (harness hook_server 5 s timeout under load, unchanged package; passed alone earlier this run)
- review · review: Second visit: re-read the current diff; R-1..R-18 answered; new R-19 Important (undoStart openProject outside try), R-20..R-22 Minor; verdict changes
- tests · test-run: Return visit after second review: undo test strengthened for R-22 (code and message); work_checkout.test.ts 7 passed; T-59 added for R-19
- run-tests · test-run: Full suite after R-19..R-22: 4,391 passed, 1 skipped, 1 failed (harness hook_server 5 s timeout under load); that test passes alone in 1.4 s, twice
- review · review: Third visit: R-19..R-22 fixed (checked in code and by the reviewer); two new Minor (R-23, R-24); verdict approve
- security · security-scan: semgrep 0 findings (exit 0); gitleaks no leaks (exit 0); trivy exit 0 in the gate's run (my first run timed out in config analysis); SEC-1 Low fixed
- accessibility · accessibility-check: No user interface
- verify · verification: AC-1..AC-39 all pass: live script plus the built CLI in a throwaway repository, with the rest through their named tests; the gate's pnpm run test passed; my shell's run had 3 core memory tests fail from the agent environment, in files this change does not touch

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
