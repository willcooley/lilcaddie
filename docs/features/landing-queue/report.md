# landing-queue — feature report

**Goal:** Branches that finished work came back on can be landed together: lilcaddie builds one combined branch from them, judges it with the repository's gates, finds which branch breaks it when it fails, and leaves a branch of the ones that hold for a person to merge.

**Run:** r_mx8alpvm4c9d9e · **Status:** completed · **Risk:** medium

**Summary:** lilcaddie land combines finished branches on a base in a scratch worktree, judges them together with a loop's gates, bisects a failing combination, and leaves a landing branch of those that hold.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/landing-queue/idea.md is complete.
 - output:slug: PASS — slug = "landing-queue"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/landing-queue/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/landing-queue/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/landing-queue/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/landing-queue/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/landing-queue/plan.md is complete.
 - custom:units-isolated: PASS — 6 work unit(s) own 14 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 21 AC item(s) from docs/features/landing-queue/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/landing-queue/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/landing-queue/research.md are covered.
 - custom:units-isolated: PASS — 6 work unit(s) own 14 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/landing-queue/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 21 AC item(s) from docs/features/landing-queue/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 6 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/landing-queue/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 21 AC item(s) from docs/features/landing-queue/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 6 work unit(s) own 15 file(s), none shared.
 - custom:tasks-done: PASS — All 55 task(s) are done.
 - trace:R:review>plan: PASS — All 16 R item(s) from docs/features/landing-queue/review.md are covered.
 - output:summary: PASS — summary = "lilcaddie land combines finished branches on a base in a scratch worktree, judges them together with a loop's gates, bisects a failing combination, and leaves a landing branch of those that hold."
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/landing-queue/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/landing-queue/security.md is complete.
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
 - custom:doc-complete: PASS — docs/features/landing-queue/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/landing-queue/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 21 AC item(s) from docs/features/landing-queue/spec.md are covered.
 - custom:tasks-done: PASS — All 55 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 161 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/landing-queue/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 161 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How are several finished branches tested together before they land? → OPT-1: batch them, judge once, split a failing batch in halves — One judgement when all is well; nothing new is needed; the design Bors and Gas Town's Refinery use.
- (agent, two-way, applied) May lilcaddie merge at all? → Yes, in a scratch worktree only, writing one new branch landing/<time>; it never moves the base, a candidate or the person's checkout — A landing cannot be had without merging and the owner asked for the landing queue; the person fast-forwards to the branch themself. It is the first time lilcaddie makes merge commits. Undone by deleting the branch or removing the command.
- (agent, two-way, applied) Whose gates judge a combination? → The person's trusted checkout's, run in the scratch worktree, refused unless they are the base's — A scratch worktree need not hold .lilcaddie/, and gates from a candidate would let a branch pass its own judgement.
- (agent, two-way, applied) Where do the landing's files sit? → packages/core/src/project/, beside ci.ts — orchestrator/ calling project/ci.ts would close a circle between the two folders; project/ holds the other things done to a whole project.
- (agent, two-way, applied) Is a landing recorded in the store? → No — No criterion asks for it, and it would need a new event kind.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 2) → goto:plan — Gates failed 2 times; returning to phase "plan". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: protect.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: protect.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: protect.
- (policy, two-way, applied) After gates on "implement" (attempt 4) → goto:tests — Gates failed 4 times; returning to phase "tests". Failing: protect.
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
- (policy, two-way, applied) After gates on "accessibility" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: evidence:accessibility-check, output:accessibility_verdict.
- (policy, two-way, applied) After gates on "accessibility" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → escalate — Every other gate passes; this phase needs human approval before the loop may continue. Failing: approval.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- investigate · investigation: lilcaddie run --from-queue brings each piece back on sandbox/<work id> and marks it done; judgeChange judges one folder with the base's gates; lilcaddie has never merged.
- research · research: Batch-and-bisect (Bors, Gas Town's Refinery) recommended over one-at-a-time or a code host's merge queue; none is a package to add.
- tests · test-run: 36 new tests in 3 files, all failing because the feature is missing: 2 files cannot import the modules (30 tests), 6 command-line tests fail on an unknown command. Lint and typecheck of the tests were clean against throwaway stand-ins.
- tests · test-run: Return to the tests phase for formatting only: landing_plan.test.ts is kept as Prettier writes it; no assertion changed. With the feature built, all 38 new tests pass and pnpm verify exits 0.
- run-tests · test-run: The whole suite, run fresh after the build: 2,480 tests pass in 6 packages, none failing or skipped.
- review · review: Read the whole diff of the landing (core, cli, documents, tests) in ten passes; verdict changes: 8 Important findings (R-1 to R-8), 6 Minor.
- tests · test-run: Return visit after the code review (R-7): 11 tests added (3 in landing.test.ts, 8 in cli_land.test.ts). 10 pass already; 1 fails until the build changes the mark for a candidate that was not judged. Lint and typecheck of both packages are clean.
- run-tests · test-run: The whole suite, run fresh after the review's fixes: 2,491 tests pass in 6 packages, none failing or skipped.
- review · review: Second visit: read the whole diff again and the changes since; R-1 to R-8 fixed and checked in the code; verdict changes for one new Important finding, R-15 (the leftover line has no test).
- tests · test-run: Return visit after the second review (R-15): 3 tests added. With landingLines not yet exported, the 2 command-line ones fail (landingLines is not a function); the removal test passes. Against a temporary export all three passed and lint and typecheck were clean; the export was removed again.
- run-tests · test-run: The whole suite, run fresh after the second review's fix: 2,494 tests pass in 6 packages.
- review · review: Third visit: read the diff since the second (one export, three tests) and landing.ts and land.ts again; R-15 fixed; verdict approve, no Critical or Important finding open.
- security · security-scan: gitleaks: no leaks (exit 0). trivy fs: no HIGH or CRITICAL (exit 0). semgrep p/default: 0 findings, 265 rules on 796 files (exit 0). A throwaway test showed a candidate's git filter does not run during a landing.
- accessibility · accessibility-check: Not applicable: the landing is a command-line command; has_ui is false and no page of the viewer's application changes.
- verify · verification: The agent refusal was run by hand (refused, nothing made); every other criterion was observed by running the 62 tests that drive the real function and command on real git repositories. A landing typed by a person on this repository was not done: the command is human-only.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
