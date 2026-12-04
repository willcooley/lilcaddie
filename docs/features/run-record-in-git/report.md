# run-record-in-git — feature report

**Goal:** Carry a run's record with its commits: a commit trailer names the run, the run's signed bundle travels in git under its own refs, and lilcaddie ci can find and verify the record of the commits in a pull request.

**Run:** r_mx875ivu185301 · **Status:** completed · **Risk:** high

**Summary:** A commit's message names the live run (claim on/off/add), a completed run's record is kept in git under refs/lilcaddie/runs/<run-id> (bundle attach), and bundle check verifies the record of each commit in a range. After the review: one git runner shared with git_copy.ts, reasons free of control characters, two exports withdrawn, a kept hook put back if the write fails.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/run-record-in-git/idea.md is complete.
 - output:slug: PASS — slug = "run-record-in-git"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/run-record-in-git/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/run-record-in-git/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/run-record-in-git/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/run-record-in-git/impact.md is complete.
 - output:risk: PASS — risk = "high"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/run-record-in-git/plan.md is complete.
 - custom:units-isolated: PASS — 5 work unit(s) own 22 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 28 AC item(s) from docs/features/run-record-in-git/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/run-record-in-git/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/run-record-in-git/research.md are covered.
 - custom:units-isolated: PASS — 5 work unit(s) own 22 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/run-record-in-git/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 28 AC item(s) from docs/features/run-record-in-git/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 6 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/run-record-in-git/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 28 AC item(s) from docs/features/run-record-in-git/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 5 work unit(s) own 26 file(s), none shared.
 - custom:tasks-done: PASS — All 41 task(s) are done.
 - trace:R:review>plan: PASS — All 8 R item(s) from docs/features/run-record-in-git/review.md are covered.
 - output:summary: PASS — summary = "A commit's message names the live run (claim on/off/add), a completed run's record is kept in git under refs/lilcaddie/runs/<run-id> (bundle attach), and bundle check verifies the record of each commit in a range. After the review: one git runner shared with git_copy.ts, reasons free of control characters, two exports withdrawn, a kept hook put back if the write fails."
 - protect: PASS — 164 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 164 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/run-record-in-git/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 164 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/run-record-in-git/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 164 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 164 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/run-record-in-git/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 164 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/run-record-in-git/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 28 AC item(s) from docs/features/run-record-in-git/spec.md are covered.
 - custom:tasks-done: PASS — All 41 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 164 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/run-record-in-git/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 164 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, one-way, approved) Where is a run's record kept in git, and how does a commit point at it? → OPT-1: a line LilCaddie-Run: <run-id> in the commit message, and the bundle under refs/lilcaddie/runs/<run-id>. — One run, one record, many commits; the bundle and its verification are reused unchanged. One-way: commits pushed with the line keep it, and others may come to read the ref.
- (agent, two-way, applied) How does the line get into a commit's message? → A step in git's prepare-commit-msg hook, installed and removed only by a person, keeping a hook that was there. — It reaches every client and --no-verify does not skip it. It is the first time lilcaddie puts anything in .git/hooks, so the owner should see it; claim off undoes it.
- (agent, two-way, applied) May lilcaddie write to git to keep the record? → Yes: hash-object -w and update-ref, human-only, refused behind the sandbox's runner, the ref name built only from a parsed run id. — There is no other way to keep an object in the history; the limits copy the one git write that exists (work start).
- (agent, two-way, applied) What ties a claim to its record? → The record names the run's commits in a new ledger event, run.attached, appended at attach. — Without it a commit could claim any run that verifies. A new event kind does not change the events table.
- (agent, two-way, applied) What happens to a commit its record does not name? → It is unnamed, which fails the check only with --strict. — Rebases and squashes change commit ids; failing every rewritten commit by default would make the check unusable on most code hosts.
- (agent, two-way, applied) Does lilcaddie ci check records? → No: bundle check is its own command and lilcaddie ci is left as it is. — ci judges a change with gates and deliberately reads no record; a CI job calls both.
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

- investigate · investigation: The bundle tests pass in the worktree; reading bundle.ts and worktree.ts shows a run's record leaves the machine only as a file, and lilcaddie's git use is read-only but for one human-only write.
- research · research: Three places a run's record could live in git: a ref of its own with a line in the commit message (Entire), git notes (Git AI), a file on the branch. None is a package.
- tests · test-run: Six new test files run alone before the build: every test fails for want of the feature (3 files cannot find the new modules; attach.test.ts 7 of 7 fail; the two command-line files 28 of 28 fail)
- run-tests · test-run: pnpm run verify exit 0 in this phase's tree: 2,529 tests passed, 0 failed, 0 skipped (shared 85, core 1,025, mcp 75, harness 666, viewer 175, cli 503)
- review · review: Read the whole diff of the run record in git against spec, plan and architecture: 4 Important findings (R-1..R-4), 4 Minor; verdict changes
- tests · test-run: Return visit after the code review (verdict: changes). Four tests added for R-2, R-4 and R-7: 61 run, 60 pass, 1 fails as it should until R-2 is fixed (a reason carrying an escape sequence from a record).
- run-tests · test-run: pnpm run verify after the review's fixes: exit 0; 2,533 tests pass, none fail (shared 85, core 1,028, mcp 75, harness 667, viewer 175, cli 503); build, typecheck, lint and format check pass.
- review · review: Second visit: read git_record.ts, claims.ts, git_claim.ts and the changed lines of git_copy.ts and bundle.ts again, with the four added tests. R-1 to R-4 and R-6 are fixed; R-5, R-7, R-8 left; R-9 to R-11 new and Minor. Verdict: approve.
- security · security-scan: gitleaks, trivy and semgrep each exit 0 with no finding; semgrep run again by name on the 11 new untracked source files, exit 0.
- accessibility · accessibility-check: Not applicable: the change adds commands for a terminal and documents; it adds or changes no screen of the viewer.
- verify · verification: Functional: the tests make real repositories and commits (one real git commit through the installed step); bundle check run from the built command line (no claims, --json, a range git cannot resolve). pnpm run verify exit 0, 2,533 tests. Not done: a real remote, a code host, a CI job, macOS or Linux; the three human-only commands typed at a terminal.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
