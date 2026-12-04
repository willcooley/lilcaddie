# harness-trial — feature report

**Goal:** A person can try a harness against lilcaddie for real: one command runs a short scripted session of that harness in a throwaway repository and reports, check by check, which of lilcaddie's hooks and tools the harness actually honoured.

**Run:** r_mx8ahbovbab418 · **Status:** completed · **Risk:** medium

**Summary:** lilcaddie harness try <harness>: a human-only command that makes a throwaway repository, starts the harness in it once on a fixed instruction with no skip-every-check flag, and reports seven checks from lilcaddie's own record; trust in the throwaway repository is taken back whatever happens. Tested with stand-ins only; no trial has been run with a real harness.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/harness-trial/idea.md is complete.
 - output:slug: PASS — slug = "harness-trial"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/harness-trial/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/harness-trial/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/harness-trial/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/harness-trial/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/harness-trial/plan.md is complete.
 - custom:units-isolated: PASS — 6 work unit(s) own 16 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 23 AC item(s) from docs/features/harness-trial/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/harness-trial/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/harness-trial/research.md are covered.
 - custom:units-isolated: PASS — 6 work unit(s) own 16 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/harness-trial/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 23 AC item(s) from docs/features/harness-trial/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 6 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/harness-trial/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 23 AC item(s) from docs/features/harness-trial/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 6 work unit(s) own 21 file(s), none shared.
 - custom:tasks-done: PASS — All 30 task(s) are done.
 - trace:R:review>plan: PASS — All 7 R item(s) from docs/features/harness-trial/review.md are covered.
 - output:summary: PASS — summary = "lilcaddie harness try <harness>: a human-only command that makes a throwaway repository, starts the harness in it once on a fixed instruction with no skip-every-check flag, and reports seven checks from lilcaddie's own record; trust in the throwaway repository is taken back whatever happens. Tested with stand-ins only; no trial has been run with a real harness."
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/harness-trial/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/harness-trial/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/harness-trial/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/harness-trial/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 23 AC item(s) from docs/features/harness-trial/spec.md are covered.
 - custom:tasks-done: PASS — All 30 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/harness-trial/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 161 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How is a harness tried against lilcaddie? → OPT-1: a live trial of the real harness on a fixed script in a throwaway repository, with 'not tried' its own outcome. — The thing in doubt is what a harness really does; only a real session shows it.
- (agent, two-way, approved) Where does a trial's harness run: on the machine itself or inside the sandbox? → On the machine itself, in the trial repository, in a mode that lets it edit files there and run lilcaddie's commands, never one that skips the harness's own permission checks. — It tries the setup people use. But it would be the first lilcaddie command to start a harness acting by itself outside the sandbox, and whether three of the four harnesses have such a mode is not established. The sandbox is the alternative that keeps the existing rule whole. A safety call, and the owner's.
- (agent, two-way, applied) Does the trial trust the definitions of the repository it made? → Yes: it records them as trusted for that folder. — A person started the command that wrote them and they are fixed text in lilcaddie; the folder is deleted afterwards.
- (agent, two-way, applied) Does a trial's result change the verified marks in lilcaddie's source? → No. — A mark in the source is the project's claim about a version it tried; one trial on one machine is evidence for the person who ran it.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → escalate — Gates pass, but 1 decision(s) need human approval before the loop may continue.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 2) → goto:plan — Gates failed 2 times; returning to phase "plan". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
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
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- investigate · investigation: lilcaddie hooks config says of Claude Code 'has been run in that harness' and of Codex and Gemini CLI 'has not been run': the mark is a constant; nothing tries a harness.
- research · research: A live trial (Symphony's real integration profile) recommended over recorded payloads alone or a shared schema; none is a package.
- tests · test-run: The new tests fail for want of the feature: forgetTrust is not a function (4 in core); trialCommand is not a function and neighbours (8 in driver.test.ts); trial.test.ts, trial_checks.test.ts and cli_trial.test.ts cannot find their modules.
- run-tests · test-run: pnpm run verify (build, typecheck, lint, test, format check) exit 0 in this phase: 2,514 tests passed, 0 failed, 0 skipped (shared 85, core 990, mcp 75, harness 700, viewer 175, cli 489)
- review · review: Read the whole diff of the harness trial against spec, plan and architecture: 4 Important findings (R-1..R-4), 3 Minor; verdict changes
- tests · test-run: Return visit after the code review: 5 tests added or tightened for R-1 and R-2; run alone, 5 fail for want of the changes (trial.test.ts 2 of 19, cli_trial.test.ts 3 of 17) and the rest pass
- run-tests · test-run: pnpm run verify exit 0 after the review's changes: 2,518 tests passed, 0 failed, 0 skipped (shared 85, core 990, mcp 75, harness 702, viewer 175, cli 491)
- review · review: Second visit: read the changed trial.ts files again and the suite's result; R-1..R-4 fixed and tested, R-8 and R-9 Minor and left; verdict approve
- security · security-scan: semgrep exit 0 (265 rules, 800 tracked files, 0 findings; the 6 new untracked files scanned by name, 0 findings); trivy exit 0; gitleaks exit 0 (no leaks found)
- accessibility · accessibility-check: Not applicable: the change is a command-line command and library code; has_ui is false and no screen is added or changed
- verify · verification: Verified by tests only (92 tests in six files pass; the help lists the command). The command itself was not run: it is for a person, and no trial has been run with any harness

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
