# pr-evidence — feature report

**Goal:** A run's gate evidence is on its pull request: when asked to, `lilcaddie ci` posts one comment, updated in place on a later run, and sets one commit status that a branch rule can require, saying which gates ran at which commit, what passed and failed, what was waived and by whom, who approved, what was not checked and the ledger's head hash, with nothing secret in it and no new dependency.

**Run:** r_mxt7rwjrf5c0cf · **Status:** completed · **Risk:** high

**Summary:** lilcaddie pr evidence prints a run's gate evidence and, with --post, makes it lilcaddie's one comment on the branch's open pull request and records pr.commented; lilcaddie ci --status sets the commit status lilcaddie/gates; each judging records its commit and whether the tree was dirty; every review finding that needed code is put right, the last being T-81, and the third review's findings (R-27, R-28) needed tests only, so no code changed on this visit.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/pr-evidence/idea.md is complete.
 - output:slug: PASS — slug = "pr-evidence"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/pr-evidence/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/pr-evidence/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/pr-evidence/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/pr-evidence/impact.md is complete.
 - output:risk: PASS — risk = "high"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/pr-evidence/plan.md is complete.
 - custom:units-isolated: PASS — 5 work unit(s) own 23 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 30 AC item(s) from docs/features/pr-evidence/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/pr-evidence/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 4 OPT item(s) from docs/features/pr-evidence/research.md are covered.
 - custom:units-isolated: PASS — 5 work unit(s) own 21 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/pr-evidence/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 30 AC item(s) from docs/features/pr-evidence/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 69 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/pr-evidence/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 30 AC item(s) from docs/features/pr-evidence/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 5 work unit(s) own 23 file(s), none shared.
 - custom:tasks-done: PASS — All 81 task(s) are done.
 - trace:R:review>plan: PASS — All 22 R item(s) from docs/features/pr-evidence/review.md are covered.
 - output:summary: PASS — summary = "lilcaddie pr evidence prints a run's gate evidence and, with --post, makes it lilcaddie's one comment on the branch's open pull request and records pr.commented; lilcaddie ci --status sets the commit status lilcaddie/gates; each judging records its commit and whether the tree was dirty; every review finding that needed code is put right, the last being T-81, and the third review's findings (R-27, R-28) needed tests only, so no code changed on this visit."
 - protect: PASS — 258 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 258 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/pr-evidence/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe. Caveat: It was made by the session that wrote the work, not by a separate one.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 258 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/pr-evidence/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 258 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 258 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/pr-evidence/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 258 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/pr-evidence/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 30 AC item(s) from docs/features/pr-evidence/spec.md are covered.
 - custom:tasks-done: PASS — All 81 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 258 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/pr-evidence/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 258 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) D-1 By what means does lilcaddie write the comment and the commit status to GitHub? → OPT-1: the gh program through gh api, the request body as JSON on standard input (--input -), answers parsed with zod — Already required by the pull-request gates, signed in on the developer's machine where no token can be read, adds no package, and gh api lets lilcaddie find its own comment exactly. The same three REST calls sit behind one module, so moving to OPT-2 later changes that module only.
- (agent, two-way, applied) D-4 How does lilcaddie know its own comment on a pull request? → A hidden first line, <!-- lilcaddie:gate-evidence -->, together with the author being the signed-in account; one comment for a pull request, not one for each run — A maintainer may edit anyone's comment, so a marker alone could overwrite another person's; AC-10 counts comments for a pull request. A later marker would have to look for this one too, which is the cost of changing it.
- (agent, two-way, applied) D-7 How is gh run with a request body? → github.ts makes its own spawnSync call: program found with resolveProgram, arguments as a list, no shell, the body as input, a timeout, bounded output — The code has no shared helper that runs a program (resolveProgram only finds one) and none passes standard input; a helper with one caller would be an interface with one use.
- (agent, two-way, applied) D-8 Where is the summary written? → In the command line: evidenceSummary in apps/cli/src/commands/pr.ts, from a RunEvidence value the engine reads from the record — ciSummary is already there with span and fenced, which make text safe in Markdown; the engine keeps facts and does not word them for GitHub. The gh module sits in the same folder because only two command files use it.
- (agent, two-way, applied) D-9 Where are secrets taken out of the summary? → Once, on the whole RunEvidence value, by valueWithoutSecrets as the first step of evidenceSummary — A gate's message is stored without redaction; one place is one thing to test and cannot be missed by a new field.
- (agent, two-way, applied) D-10 Which waivers and approvals does the summary state? → The waivers the last judging of each gate used; each approval by the name the record holds, called signed only where its event carries a signature — The specification's assumptions say so for waivers; a name passed with --by is checked by nothing, so the summary must not present it as verified.
- (agent, two-way, applied) D-11 Where is an agent's process refused? → Inside github.ts, at the start of every exported call that runs gh, by agentEnvMarker, with E_HUMAN_ONLY; ci --status is also refused earlier by judgeChange as today — The check cannot then be skipped by a new caller, and nothing is sent before it.
- (agent, two-way, applied) D-12 How does a test stand in for gh? → An optional gh member on CliIo, the runner a test supplies with recorded answers — resolveProgram finds only .exe and .com on Windows, so a script on the PATH cannot stand in there; CliIo already carries such members (inSandbox, secret, stdin).
- (agent, one-way, approved) D-2 Which command posts the comment, and how is the status asked for? → A new command, lilcaddie pr evidence [--run <run-id>] [--post], which prints the summary and posts it only with --post; and a new flag, --status, on lilcaddie ci — ci is handed no record and the summary is of a run in a record; the owner decided the comment and the status are asked for separately and that posting is off unless asked for each time. One-way because a command and a flag are a public interface that scripts and workflows will name.
- (agent, one-way, approved) D-3 Under what name, and on which commit, is the status set? → One name, lilcaddie/gates, for every loop and job, on the commit that is the checkout's HEAD when the CI job judges: success when every gate passed, failure when one failed, error when the definitions changed or a gate could not be judged; a judging that throws sets none — AC-11 asks for one name and a branch rule requires a name; an unreported status already blocks a merge that requires it. One-way because branch rules will name it and a status once set on a commit cannot be deleted.
- (agent, one-way, approved) D-5 Where is the judged commit kept? → Two fields, head and dirty, in the payload of each gates.evaluated event, written from the state judge already reads; no new event kind, no column — The judging's own event is where the fact belongs, no new call to git is made, and no table changes, as the owner required. One-way because events are never updated or deleted, so the fields stay in every record that writes them.
- (agent, one-way, approved) D-6 Where is it kept that evidence was posted? → A new event kind, pr.commented, for the run, with no table of its own: the pull request's number and address, the comment's id, whether it replaced one, the judged commit, the head commit, the ledger head the comment quoted — Nothing reads it back as state, so a table would have a writer and no reader; an activity record is left out of a run's bundle. It follows checkout.prepared. One-way because the kind and its payload stay in the ledger.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → escalate — Gates pass, but 4 decision(s) need human approval before the loop may continue.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) Where do the zod schemas that parse gh's answers live, given apps/cli does not declare zod and no dependency may change? → In @lilcaddie/core, in a new file packages/core/src/project/github.ts (schemas and their types only, it runs nothing), exported from the package entry; apps/cli/src/commands/github.ts imports them. The redacted copy of a run's evidence is read back with runEvidenceSchema, exported from run_evidence.ts, for the same reason. — The owner ruled out any dependency change; tests.md names this as the other way and the tests hold either way. The file is owned by no unit of the plan, which the review should know: it adds one export line to index.ts and one row to packages/core/src/project/README.md.
- (agent, two-way, applied) What do recordPrComment and putStatus return, and how does runEvidence find the run being worked on? → recordPrComment returns the ledger event it kept and putStatus the status GitHub answered with, not void; runEvidence reads the cursor with findCursor, not currentRun. — The protected tests call both inside arrow shorthands, which the lint rule no-confusing-void-expression refuses for a void function; and currentRun creates a missing cursor with an event, while the test of AC-21 requires that reading evidence where there is no run keeps nothing.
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
- (policy, two-way, applied) After gates on "run-tests" (attempt 2) → retry — Gates failed (attempt 2 of 3). Failing: custom:tests-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 3) → goto:implement — Gates failed 3 times; returning to phase "implement". Failing: custom:tests-run.
- (agent, two-way, applied) The test of 201 approvals in packages/core/src/engine/run_evidence.test.ts times out at 60 s in the whole suite, and test files are protected in run-tests and in the build phase: how does the test get fixed? → Walk the loop back: the test run failed its last attempt and returned the run to build; plan.md gains an honest unticked task T-81 that build may not do, so the build gate fails until the loop returns to the tests phase, where the test is made cheaper without weakening what it proves. — The owner chose this on 2026-12-18 through the main session's question. Nothing is bypassed or waived, and the record shows why the build gate failed.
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
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → escalate — Every other gate passes; this phase needs human approval before the loop may continue. Failing: approval.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- investigate · investigation: lilcaddie ci reads no run and refuses an agent; every gh call today is a read
- research · research: Four ways to write a comment and a status to GitHub compared from their own pages; gh api recommended, no dependency
- impact · impact-analysis: impact.md written from the code: 21 files or modules listed with what depends on each; 13 risks each with the test or check that catches it; no table changes; two additions to the ledger and the commit status marked one-way, so risk is high
- plan · plan: plan.md: five work units owning 23 files with none shared, 62 tasks, every AC-1 to AC-30 named by a task; the four input documents reviewed against each other with one settled conflict and one correction noted
- architecture · architecture: architecture.md: OPT-1 chosen (gh api, body on standard input), OPT-2 to OPT-4 rejected by id; three new files placed; twelve decisions recorded, four of them one-way and waiting for a person (the command and flag, the status name, the two additions to the ledger); plan.md U-3 and U-4 changed to put the gh module in the command line's folder
- tests · test-run: 136 new tests in 4 files, all failing because the feature is missing: apps/cli 15 failed of 742 run plus 2 files (82 tests) that cannot load ./commands/github.js and ./commands/pr.js; packages/core run_evidence.test.ts 39 failed of 39. pnpm run test exits 1.
- run-tests · test-run: Whole suite, uncached (pnpm run test --force): exit 1; 4551 passed, 1 failed, 1 skipped. The one failure is packages/harness/src/hook_server.test.ts 'sends the commands a stop hook runs to the caller's runner', which ran past its 5000 ms limit on a loaded shared machine (a file this change does not touch); run alone it passes 8 of 8, exit 0. Finding: that test fails only sometimes. pnpm run test again: exit 0, all 13 tasks replayed from turbo's cache.
- review · review: Read spec.md, plan.md, architecture.md, tests.md and every line of the working tree's difference from HEAD (20 changed files, 9 new), and tried the summary and the status against the built code. Verdict: changes. R-1 to R-4 Important, R-5 to R-12 Minor; no criterion unmet. Reviewed by a session that wrote none of the change.
- tests · test-run: Return visit after the code review (verdict changes). Added 7 tests, changed none: 5 in apps/cli/src/cli_pr.test.ts for R-1 and 2 in apps/cli/src/cli_github.test.ts for R-2; apps/cli/src/testing/gh.ts takes GhAnswer from commands/github.ts (R-3). Ran the two files: 89 tests, 86 passed, 3 failed. The 3 failures are the R-1 tests, failing because a cut leaves half of a two-unit character in the summary; the 2 R-2 tests pass now, the code they run being already right. plan.md answers R-1 to R-12.
- run-tests · test-run: Whole suite, uncached (pnpm run test --force): exit 1, and not every package finished, because turbo stopped the rest when the cli package failed. Failed by running past the 5000 ms limit on a loaded shared machine: apps/cli/src/cli_github.test.ts 'the runner that starts gh > gives the program each argument whole...' (a test added in this run for R-2: it copies Node and starts it, 3.3 to 6.0 s under load), packages/harness/src/hook_server.test.ts 'sends the commands a stop hook runs to the caller's runner', and packages/harness/src/flows_pr_sync.test.ts 'takes a pull request from its comments...' (74 s). Each of the three files passes run alone (42 of 42, 8 of 8, 6 of 6). Findings: these three tests fail only sometimes; the first is this change's own and needs a longer limit, which only the tests phase may give it. The last whole pass was pnpm verify before this phase: 4559 passed, 1 skipped, exit 0.
- review · review: Second review, by a session that wrote none of the change or its fixes: read the whole difference from HEAD (20 changed files, 9 new) against spec.md, plan.md, architecture.md and ENGINEERING.md; R-1 to R-8, R-10, R-11 found fixed, R-9 open; new findings R-13 to R-26, twelve of them Important. Verdict: changes.
- tests · test-run: Return visit after the second code review (findings R-13 to R-26): 33 tests added in four files, none renamed, weakened or deleted; testing/gh.ts no longer exports five unused names. pnpm run test exit 1. apps/cli: 4 failed, 853 passed of 857; the 4 are new and fail because the build has not been done (R-21 three, R-26 one). turbo then stopped the other packages: core's suite, where 4 more new tests fail when its file is run alone (42 passed, 4 failed of 46, R-21), did not finish, and harness had hook_server 'sends the commands a stop hook runs to the caller's runner' past its 5 s limit, a test of another feature that passes alone.
- run-tests · test-run: pnpm run test, run fresh in this phase: exit 1. Failed 2, both by time and not by what they check: core run_evidence.test.ts 'lists the 200 oldest approvals and says one was left out, where the run received 201 (AC-5)' ran 95 s against its 60 s limit (a test added on this return visit; alone it passes in 40 s, which is too near its limit: a finding for the review); harness hook_server.test.ts 'sends the commands a stop hook runs to the caller's runner' ran 5.3 s against 5 s (another feature's test; its file passes alone, 8 of 8). Passed: shared 101, mcp 107, apps/cli 857 of 857, core 1808 with 1 skipped; turbo stopped harness and did not start viewer. Another run's suites were using the machine.
- tests · test-run: Return visit from the build (T-81), not from a review: one test changed, none added, renamed, skipped or deleted. The test of 201 approvals in packages/core/src/engine/run_evidence.test.ts takes git off the PATH for itself and no longer judges the gates before each approval; its Act and assertions are unchanged. Run alone, the file passes: 46 of 46 tests, the changed test in about 7.5 s where it took about 40 s.
- run-tests · test-run: Whole suite, uncached (pnpm run test --force, 0 of 13 tasks cached): exit 1. 3,791 tests passed, 1 failed, 1 skipped. core 1,809 passed and 1 skipped; cli 857; viewer 316; mcp 107; shared 101; harness 1,401 passed and 1 failed. The one failure is src/hook_server.test.ts 'sends the commands a stop hook runs to the caller's runner', which timed out while another suite ran on this machine and passes run alone (the file's result is in the data): a test that fails only sometimes, reported as a finding. The test of 201 approvals passed in 28 s inside the whole suite, where it timed out at 60 s before.
- review · review: Third review: read the whole difference from HEAD (20 changed files, 9 new) line by line against spec.md, plan.md, architecture.md, tests.md and ENGINEERING.md; R-13 to R-26 are fixed; two new Important findings on behaviour with no test (R-27, R-28), two Minor (R-29, R-30), R-9 open. Verdict: changes.
- tests · test-run: Return visit from the third code review (R-27 to R-30): 9 tests added, none changed in what it checks; one test comment shortened (R-30). The two changed files run alone: run_evidence.test.ts 49 passed of 49, cli_pr.test.ts 60 passed of 60. The new tests pass because the code was already right; each but one was seen to fail with its guarded line removed, and the code was restored. The whole suite was not run by hand in this phase.
- run-tests · test-run: pnpm run test, run twice in this phase. Run 1: exit 1; viewer live_runs.test.ts 'lists exactly 50 runs when 50 are live, and leaves none out' ran past its 60 s (1 failed, 315 passed) and harness hook_server.test.ts 'sends the commands a stop hook runs to the caller's runner' took 5.6 s of its 5; core and harness were stopped before they finished. Neither file is touched by this change; each passed when run alone (18 of 18, 8 of 8). Another run's suites were using this machine. Run 2: exit 0; 4701 passed, 0 failed, 1 skipped (shared 101, mcp 107, cli 863, viewer 316, core 1812 and 1 skipped, harness 1402). Both tests fail only sometimes, under load, and are reported as such.
- review · review: Fourth review, by the session that made the third: it wrote none of the feature's code and read all of the difference from HEAD line by line against spec.md, plan.md, architecture.md, tests.md and ENGINEERING.md; but the nine tests added for R-27 and R-28 and the comment changed for R-30 are its own work, reviewed here by their author. No code changed since the third review. R-27, R-28 and R-30 are fixed; R-9 and R-29 are Minor and open. Verdict: approve.
- security · security-scan: semgrep (p/default): exit 0, 0 findings, 265 rules on 1,382 tracked files; it does not scan uncommitted files, so it was run again on the 8 new files and the run's documents: exit 0, 0 findings. trivy fs (vuln, secret, misconfig; HIGH, CRITICAL): exit 0, 0 vulnerabilities in pnpm-lock.yaml, nothing else reported. gitleaks dir: exit 0, no leaks found in about 45 MB. Three Low findings in security.md (SEC-1, SEC-2 accepted; SEC-3 a false positive suppressed on one line).
- accessibility · accessibility-check: No user interface
- verify · verification: The built command line printed the summary for this run and for a run in a throwaway repository (judged commit, gates, approvals, approval waited for, phases not passed, ledger head, uncommitted changes), refused an agent's process for --post and for ci --status, and said there is no run where there is none; the 16 criteria that need a comment or a status sent were observed only through the integration tests' stand-in for gh (146 and 93 tests passed). Nothing was sent to GitHub and the real gh was never started: its paging by -f, exit code 4, 'no pull requests found' wording and where the status lands in a pull_request job are unproven. pnpm run test: exit 0, 4701 passed, 1 skipped, from the cache.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
