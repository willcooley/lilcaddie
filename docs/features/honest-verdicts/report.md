# honest-verdicts — feature report

**Goal:** A passed gate says no more than was checked: an observed command is refused when the tree changed while it ran, the run report and the approval prompt list every waiver, break-glass, repin and self-reported or exit-code-only basis, the mutation-score gate names where its score came from, a loop can pin the files that give a gate command its meaning, one threat-model page states the trusted base and the known holes, and the policy and the ledger projections are tested against a plain model.

**Run:** r_mxtq02rf09efd8 · **Status:** completed · **Risk:** medium

**Summary:** Observed commands are refused before they run when the tree cannot be fingerprinted, every read of the files lilcaddie wrote is scoped to the run, wildcard meaning patterns are walked only as deep as they reach and refuse absolute brace expansions, the residue has one shape, the security-scan gate states its basis, the 'and N more' wording and the outside-the-repository rule live in the shared package, and the documents say what the code does.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/honest-verdicts/idea.md is complete.
 - output:slug: PASS — slug = "honest-verdicts"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/honest-verdicts/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/honest-verdicts/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/honest-verdicts/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/honest-verdicts/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/honest-verdicts/plan.md is complete.
 - custom:units-isolated: PASS — 10 work unit(s) own 54 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 44 AC item(s) from docs/features/honest-verdicts/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/honest-verdicts/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/honest-verdicts/research.md are covered.
 - custom:units-isolated: PASS — 10 work unit(s) own 54 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/honest-verdicts/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 44 AC item(s) from docs/features/honest-verdicts/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 69 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/honest-verdicts/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 45 AC item(s) from docs/features/honest-verdicts/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 12 work unit(s) own 80 file(s), none shared.
 - custom:tasks-done: PASS — All 262 task(s) are done.
 - trace:R:review>plan: PASS — Does not apply to this run: review_verdict is "approve".
 - output:summary: PASS — summary = "Observed commands are refused before they run when the tree cannot be fingerprinted, every read of the files lilcaddie wrote is scoped to the run, wildcard meaning patterns are walked only as deep as they reach and refuse absolute brace expansions, the residue has one shape, the security-scan gate states its basis, the 'and N more' wording and the outside-the-repository rule live in the shared package, and the documents say what the code does."
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/honest-verdicts/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/honest-verdicts/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/honest-verdicts/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/honest-verdicts/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 45 AC item(s) from docs/features/honest-verdicts/spec.md are covered.
 - custom:tasks-done: PASS — All 262 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 272 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/honest-verdicts/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 272 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) D-1: How are 1,000 generated cases made and reduced to the smallest failing one for the loop policy test? → OPT-2: fast-check as a development dependency of @lilcaddie/core, at the newest version past the seven-day release-age wait (4.11.0 on 2026-12-19); not added until the owner agrees — AC-40 needs shrinking, which is easy to get wrong by hand; fast-check is MIT, widely used, released this week, test-only, with one small transitive package and no install script.
- (agent, two-way, applied) D-2: Where does a gate result state its basis, and how is the word "reported" kept apart from the existing basis "report"? → A basis key in the gate result's evidence, as five shipped gate scripts already do; built-in gates use observed, reported, exit-code, files, approval; a report prints reported as "reported (the agent's word)" — No new field on GateResult, no change to stored rows, and gates people wrote keep working.
- (agent, two-way, applied) D-3: Which files may change during an observed command without it being refused? → Only the files lilcaddie itself wrote (writtenPaths); a command that writes a file git does not ignore is refused, with a hint to ignore that file — observe has no list of what the command wrote, and excusing unknown files would reopen the hole; the gate path already gives the same advice.
- (agent, two-way, applied) D-4: How is a refused observation reported and recorded? → It throws E_CONCURRENT, the code observe already uses when the run moved while the command ran, and records no event — It is the same kind of fault, a refused run is not evidence, and no criterion asks for a record of it.
- (agent, one-way, approved) D-5: How does a loop hold fixed the project files that give its gate commands their meaning? → A new optional top-level key of the loop file, meaning (at most 50 patterns), hashed into the run's pins so that a change is drift a person can accept with repin — protect is per phase, fails a retryable gate and cannot be accepted by a person; pins give drift, the file's name in the error and repin with no new mechanism. The loop file is a public format with a strict schema, so the key cannot be taken back once people write it.
- (agent, two-way, applied) D-6: Is the residue shown at approval the existing review-time residue widened, or a second list? → A second function, runResidue, in residue.ts; checksResidue and what a review is answered with do not change — The review-time list has a recorded meaning and a cap of 50 from an earlier run; widening it would change what reviewers are shown.
- (agent, two-way, applied) D-7: Through what does a person see the residue? → The approve command prints it before approving, and a new residue command prints it alone, both in approval.ts; no MCP tool is added — Approval is a person's act at a terminal, and an agent already sees the same records in the report.
- (agent, two-way, applied) D-8: What does the rebuild comparison do for a table whose events do not carry one of its columns? → It reports the table as not comparable, naming the field; it never adds a field to an event — Changing what events carry is the most expensive change in this repository and is not this feature's to make.
- (agent, two-way, applied) D-9: Where does the plain model of the loop policy live? → A source file beside policy.ts, packages/core/src/loop/policy_model.ts, not exported from the package — The test phase may not touch source, and a model written inside the test file by the test's author invites copying the code under test.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → escalate — Gates pass, but 1 decision(s) need human approval before the loop may continue.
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
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (agent, one-way, approved) R-5: May a phase's onFail send the run forward, to a later phase? → No. A loop file whose onFail.then is a goto to a later phase is refused when the loop is read, naming the phase and its target; a goto to the same or an earlier phase is accepted as today. No shipped flow or local loop uses a forward goto (all 45 go back). — The owner chose to refuse it (2026-12-19). A forward goto lets a run complete with a phase whose gates last failed, and conformance does not see it; refusing it makes the threat model's first guarantee true.
- (agent, two-way, applied) R-16: Where is a run's residue shown when a person approves it? → Everywhere a person can approve a run: lilcaddie approve (as built), the viewer's Approve action and device approval each show the residue before the approval is recorded. — The owner chose this (2026-12-19) over documenting the gap: an approval made without seeing what the run rested on is the hole this feature exists to close. It overrides the spec's non-goal of no change to the viewer's screens.
- (agent, two-way, applied) R-15: How is the plain model of the loop policy written? → From the documented policy in docs/GUIDE.md, not from policy.ts: each rule of the table cites the passage it comes from; where the guide is silent the model says so and the gap is listed; the generator is widened so the token budget is reached. — The owner chose the rewrite (2026-12-19). A model transcribed from the code agrees with the code's mistakes, which is what D-9 meant to avoid.
- (agent, two-way, applied) D-12: How is a gate result shown whose basis is a word outside the five, or whose gate could not judge? → A stated word outside the five is kept and shown as stated, and its pass is listed in the residue; a result whose gate threw, was not registered or answered malformed states not-judged. — lilcaddie cannot vouch for a word it does not know, and showing such results as files claimed a reading that never happened (review R-2, R-18).
- (policy, two-way, applied) After gates on "tests" (attempt 0) → escalate — Gates pass, but 1 decision(s) need human approval before the loop may continue.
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
- (agent, two-way, applied) When a run's residue cannot be read, what happens where a person approves the run? → Every approval path refuses and says why: the command line, the viewer's dialog and the device page; nothing is approved until the record is repaired — The owner chose it: AC-16 says the residue is shown before an approval is recorded, so a residue that cannot be shown cannot be approved on; one behaviour in three places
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
- (agent, two-way, applied) When part of a run's residue cannot be read, what does a report that lists the residue do? → It lists what it can read, plus a line naming the record that could not be read and what to do; rendering goes on, so judging goes on and the invariant gate's own refusal stops the run, while every approval path still refuses (D-13) — The owner chose it on 2026-12-19 (review finding R-99): refusing in the report froze every judging of the run, which hid the invariant gate's designed refusal; a report states what it could not read, and approval, which acts on the residue, keeps refusing.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How far does the review after the fifth round's fixes reach? → The sixth review checks only the fixes for R-121 to R-131 and the code they touch; anything else it notices is written into the plan as a follow-up and does not reopen the round — The owner chose it on 2026-12-19: the fourth and fifth reviews each found eleven Important findings, so whole-change reviews had stopped converging; half of the fifth's came from the previous fixes.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) For R-123, which reads of the files lilcaddie wrote become scoped to one run? → All of them: the tree's fingerprint, the tree an approval stores (records.ts) and the files left out of a reviewer's diff (instructions.ts) read only this run's written files; records.ts and instructions.ts join unit U-1 — The owner chose it on 2026-12-19: reading every run's files let a new run be refused for an old run's files, and the approval's fingerprint must match the check in advance.ts; another run's reports then show in a reviewer's diff, as any other change to the tree would.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: custom:tests-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: protect.
- (policy, two-way, applied) After gates on "security" (attempt 2) → goto:implement — Gates failed 2 times; returning to phase "implement". Failing: protect.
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

- investigate · investigation: The 18 existing observe tests pass; observe fingerprints the tree only after its command ran, and no threat-model file exists under docs/.
- research · research: Compared a hand-written generator with fast-check and its Vitest wrapper; fast-check 5.0.1 is two days old and the repository waits seven.
- tests · test-run: Tests written first, before the feature: pnpm run test exits 1. Of 209 new tests in 12 files, 200 fail because the behaviour is missing and 9 pass because they hold behaviour that must stay; one changed existing test fails.
- tests · test-run: Second visit: three existing assertions changed to what the feature now gives; the suite exits 1 with the CLI's command-reference test failing for the missing residue row, and one harness timeout that passes when run alone.
- run-tests · test-run: Fresh run, no cache: exit 1. 4,236 tests passed, 1 failed, 1 skipped across 6 packages. The one failure is a 60000ms timeout of harness flows.test.ts 'takes a feature from idea to shipping approval', which fails only sometimes: it passed in the preceding verify (47s) and passes alone (21s); develop's own harness suite times out in two other tests on this machine.
- review · review: Three reviewers who did not write the code read every changed line of the 72 files, in engine, gates/harness/CLI and documents slices, against spec, plan and architecture, running code where they could; 34 findings (5 Critical, 18 Important, 11 Minor); verdict changes.
- tests · test-run: Return visit after review: 84 tests added or corrected for R-1..R-34 and AC-45 (tests.md, Third visit); pnpm run test --continue --force exit 1: shared 5 failed/101 passed, cli 1 failed/738, core 35 failed/1890/1 skipped, harness 45 failed/1514, viewer 5 failed/315 (4 new + applications.test.ts 'fetch failed', load-sensitive, seen before), mcp 107 passed; every new failure is the missing behaviour
- tests · test-run: Return visit (fourth): corrected waivers.test.ts (cut evidence carries basis, T-143) and the flows.test.ts routing loop (AC-45). pnpm run test --continue --force exit 1 before the routing fix: shared 106, mcp 107, cli 739, core 1925+1 skipped all pass; viewer 1 failed/319 (live_runs 60 s timeout; 18/18 alone); harness 3 failed/1556 (routing test refused by AC-45, fixed: 7/7; feature-flow 60 s and hook_server 5 s timeouts, load-sensitive, hook_server 8/8 alone).
- run-tests · test-run: pnpm run test --force exited 1: shared 106, mcp 107, cli 739 passed; viewer 1 failed/319 passed: applications.test.ts 'reads a run in a repository on the list, and in no other' (fetch failed, ECONNRESET; a known load-sensitive test that passes alone). Turbo stopped at that failure, so core and harness did not report totals in this run.
- review · review: Second review, in three slices by reviewers who did not write the code, of every changed line over 229e2d0 (78 changed, 17 new files): 0 Critical, 18 Important (R-35..R-52), 19 Minor (R-53..R-71); verdict changes.
- tests · test-run: Return visit (fifth), after the second review: tests added or corrected for R-35..R-70 and D-13 (tests.md, Fifth visit). pnpm run test --continue --force exit 1: shared 106 and mcp 107 pass; cli 1 failed/739; viewer 9 failed/321; core 23 failed/1945 (1 skipped); harness 36 failed/1538. Every failure in a new or corrected test is the missing behaviour. Four others are load timeouts or a dropped connection, and pass alone: harness flows_pr_sync, hook_server and the feature-flow run (14 + 1 passed alone), and viewer applications.test (ECONNRESET).
- tests · test-run: Return visit (sixth): corrected two expectations the build could not pass (cli_residue.test.ts: status before approving is escalated; flows.test.ts: the new return-visit message). Both pass now: cli_residue 12/12, flows 'a review that asks for changes' 1/1.
- run-tests · test-run: pnpm run test --continue --force exit 1: shared 106, mcp 107, cli 740 passed; core 1 failed/1967 (1 skipped): review_findings 'reads 200 findings from each of nine visits within 500 ms' over its time under load, passes alone 3 of 3; viewer 1 failed/329: applications.test ECONNRESET, the known load-sensitive test; harness 2 failed/1572: the feature-flow run and hook_server timeouts, hook_server 8/8 alone. Findings: these four fail only sometimes, under the load of the whole suite.
- review · review: Third review, in three slices by reviewers who did not write the code, of every changed line over 229e2d0: 0 Critical, 9 Important (R-72..R-80, two confirmed by running the built package), 18 Minor (R-81..R-98); verdict changes.
- tests · test-run: Return visit after the third review (R-72..R-98): tests added or corrected in observe_tree, meaning_files, rebuild, glob_safety, gates_basis (core and harness), run_residue, policy_model, actions, client, page, cli_residue, server; none weakened, renamed or deleted. pnpm run test --continue --force exit 1: shared 5 failed/106, mcp 107 passed, cli 1 failed/741, viewer 8 failed/329, core 10 failed/1970 (1 skipped), harness 5 failed/1577. The new failures are the missing behaviour (R-72, R-73, R-77, R-78, R-79, R-80, R-81, R-82, R-83, R-84, R-85, R-86, R-89, R-90); viewer applications.test, harness feature-flow run and core run_races (timeout; 19/19 alone) fail only under the load of the whole suite.
- run-tests · test-run: pnpm run test --continue --force exit 1: shared 111, mcp 107, cli 742, viewer 337 passed; core 1 failed/1979 (1 skipped): worktree_change 'leaves the text out, and keeps the files, past the most it is to hold' failed in afterEach with EPERM removing its temp folder (Windows), passes alone 34/34, file untouched by this work; harness 1 failed/1581: the feature-flow run timed out at 60000 ms under load, passes alone in 12 s. Findings: both fail only sometimes, under the whole suite.
- review · review: Fourth review, in three slices by reviewers who did not write the code, of every changed line over 229e2d0: 0 Critical, 11 Important (R-99..R-109, R-99 confirmed by running the built package), 11 Minor (R-110..R-120); verdict changes.
- tests · test-run: Return visit after the fourth review (R-99..R-120): tests added or corrected in run_residue, meaning_files, meaning_unreadable, meaning_walk (new), observe_tree, rebuild, work_source, loop/meaning, device page and server, viewer server, actions and client, harness gates_basis; none weakened, renamed or deleted. pnpm run test --continue --force exit 1: shared 111, mcp 107, cli 742 passed; core 24 failed/1974 (1 skipped); viewer 6 failed/333; harness 2 failed/1590. The new failures are the missing behaviour (R-99, R-100, R-101, R-102, R-106, R-110, R-111, R-113, R-114); core worktree_change, the harness feature-flow run and hook_server fail only under the load of the whole suite, in files this visit did not touch. R-104, R-107 and R-109's tests pass now: they pin behaviour no test covered.
- run-tests · test-run: pnpm run test --continue --force, run alone, exit 1: shared 111, mcp 107, cli 742 passed; core 2 failed/1996 (1 skipped): run_races 'refuses an observation whose command ran while the run left its phase and came back' timed out at 5000 ms (19/19 alone) and worktree_change failed removing its temp folder (EPERM, Windows); viewer 1 failed/338: applications.test ECONNRESET (7/7 alone); harness 1 failed/1591: the feature-flow run timed out at 60000 ms. An earlier run overlapped the stop hook's own suite run and failed 22 tests under that double load (mcp 2, core 5, viewer 2, harness 13). Findings: these four tests fail only sometimes, under load; none is in a file this visit changed.
- review · review: Fifth review, in three slices by reviewers who did not write the code, of every changed line over 229e2d0: 0 Critical, 11 Important (R-121..R-131), 11 Minor (R-132..R-142); verdict changes.
- tests · test-run: Return visit after the fifth review: tests added for R-121 to R-125, R-127 to R-131 and R-138, tests of residueForApproval moved to residueSent (R-124), one expectation corrected for R-122 and one for R-130. pnpm run test --continue --force exit 1: shared 111, mcp 107, cli 742 passed; core 9 failed/2005, harness 3 failed/1593, viewer 1 failed/338. The 11 failures for behaviour not built yet: meaning_walk 3 (R-121), observe_tree 3 (R-101 corrected, R-122, R-123), meaning 2 (R-129), gates_basis 3 (R-128). Also failed, under load only, as on earlier visits: core run_races (5000 ms timeout) and viewer applications (ECONNRESET).
- run-tests · test-run: pnpm run test --continue --force, exit 1: shared 111, mcp 107, cli 742 passed; core 1 failed/2013 (1 skipped), viewer 1 failed/338, harness 1 failed/1595. Every test added for the fifth review passes. The three failures fail only under load, as on earlier visits, and pass alone: core run_races 'refuses an observation whose command ran while the run left its phase' (5000 ms timeout), viewer applications.test (ECONNRESET), harness feature-flow run (60000 ms timeout); none is in a file this visit changed.
- review · review: Sixth review, narrowed to the fifth review's fixes by decision d_mxv0uqn69e25bd, in two slices by reviewers who did not write the code: 0 Critical, 5 Important (R-143..R-147: four new branches with no test, one cut value with no mark), 7 Minor (R-148..R-154), follow-ups listed apart; verdict changes.
- tests · test-run: Return visit after the sixth review: tests added for R-143 to R-147. pnpm run test --continue --force exit 1: mcp 107, cli 742 passed; shared 1 failed/113, core 1 failed/2016, harness 3 failed/1594, viewer 1 failed/338. The 3 failures for behaviour not built yet: text.test namedFew empty list (R-145), observe_tree hint after the command (R-146), gates_basis cut mark (R-147). R-143 and R-144 pin existing branches and pass. Also failed, under load only: harness feature-flow and pr-sync flow runs (60000 ms timeouts), viewer applications (ECONNRESET).
- run-tests · test-run: pnpm run test --continue --force, exit 1: shared 114, mcp 107, cli 742, core 2017 (1 skipped) passed; viewer 1 failed/338, harness 2 failed/1595. Every test of the sixth review passes. The failures fail only under load, as on earlier visits: viewer applications.test (ECONNRESET), harness feature-flow run (60000 ms timeout) and hook_server 'sends the commands a stop hook runs to the caller's runner' (5000 ms timeout, then EPERM removing its temp folder on Windows); none is in a file this visit changed.
- review · review: Seventh review, narrowed to the fixes for R-143..R-147, by a reviewer who did not write the code, reading every changed line and running their tests (core 84, shared 8, harness 82 passed): all five fixed, each test fails under a named small change; 0 Critical, 0 Important, 4 Minor (R-155..R-158); verdict approve.
- security · security-scan: semgrep exit 0 (0 findings after SEC-11's helper rewrite; 1 before), trivy exit 0 (no HIGH or CRITICAL), gitleaks exit 0 (no leaks after .gitleaks.toml passes over .claude/worktrees; 13 there before, none in this change). Manual review: 0 Critical, 0 High, 1 Medium, 8 Low (SEC-1..SEC-11).
- run-tests · test-run: After the security phase's rewrite of a test helper in rebuild.test.ts (SEC-11): pnpm run test --continue --force exit 1: shared 114, mcp 107, cli 742 passed; core 2 failed/2015 (1 skipped), viewer 1 failed/338, harness 1 failed/1596; rebuild.test.ts passes. The failures fail only under load, as on earlier visits: core run_races (5000 ms timeouts), viewer applications.test (ECONNRESET), harness hook_server (5000 ms timeout).
- review · review: Eighth review, by a separate reviewer, of the two changes since the seventh: rebuild.test.ts's word helper (each of 17 assertions as strong as before; 14 tests pass) and .gitleaks.toml (valid for 8.30.1, keeps the default rules, passes over only .claude/worktrees; gitleaks dir . exit 0). R-159, R-160 Minor. Verdict approve.
- security · security-scan: Second visit to security, after the eighth review approved: semgrep exit 0, trivy exit 0, gitleaks exit 0. Manual review unchanged: 0 Critical, 0 High, 1 Medium, 10 Low (SEC-1..SEC-11).
- accessibility · accessibility-check: No user interface by the run's has_ui output (false, set in the spec phase). Two screens do change: the viewer's approval dialog and the device approval page show the run's residue (AC-16, D-11); spec.md's Assumptions send them to the verify phase's screenshots, and that check is to be done there.
- verify · verification: All 45 criteria observed to behave as the spec says in throwaway repositories (AC-16 through its tests and screenshots); 10 screenshots of the viewer's approval dialog and the device page, 1 Medium and 3 Low visual findings; full suite: only the two tests that fail under load failed, and both pass alone.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
