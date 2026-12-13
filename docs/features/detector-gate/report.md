# detector-gate — feature report

**Goal:** An outside UI detector as gate evidence: a gate can run a deterministic outside detector that reports its findings as SARIF (for example `npx impeccable detect --sarif`), the way the security-scan gate runs Semgrep; one SARIF reader turns its report into the gate's findings; the gate fails on findings, says so separately when the detector could not scan, and adds no dependency to lilcaddie.

**Run:** r_mxkydh74a7cef0 · **Status:** completed · **Risk:** low

**Summary:** Added the shared custom gate detector, which runs an outside detector the loop file names and judges the SARIF 2.1.0 report it writes (read by the new lib/sarif.mjs): it fails on counted findings and hands them over for waivers, and is not judged when the detector could not scan or its report lists no run; with the guide, architecture and README entries, and the six fixes the code review asked for.

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/detector-gate/idea.md is complete.
 - output:slug: PASS — slug = "detector-gate"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/detector-gate/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/detector-gate/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/detector-gate/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/detector-gate/impact.md is complete.
 - output:risk: PASS — risk = "low"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/detector-gate/plan.md is complete.
 - custom:units-isolated: PASS — 3 work unit(s) own 11 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 37 AC item(s) from docs/features/detector-gate/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/detector-gate/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 3 OPT item(s) from docs/features/detector-gate/research.md are covered.
 - custom:units-isolated: PASS — 3 work unit(s) own 11 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/detector-gate/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 37 AC item(s) from docs/features/detector-gate/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 51 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/detector-gate/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 37 AC item(s) from docs/features/detector-gate/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 3 work unit(s) own 11 file(s), none shared.
 - custom:tasks-done: PASS — All 32 task(s) are done.
 - trace:R:review>plan: PASS — All 12 R item(s) from docs/features/detector-gate/review.md are covered.
 - output:summary: PASS — summary = "Added the shared custom gate detector, which runs an outside detector the loop file names and judges the SARIF 2.1.0 report it writes (read by the new lib/sarif.mjs): it fails on counted findings and hands them over for waivers, and is not judged when the detector could not scan or its report lists no run; with the guide, architecture and README entries, and the six fixes the code review asked for."
 - protect: PASS — 235 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 235 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/detector-gate/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 235 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/detector-gate/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 235 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 235 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/detector-gate/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 235 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/detector-gate/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 37 AC item(s) from docs/features/detector-gate/spec.md are covered.
 - custom:tasks-done: PASS — All 32 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 235 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/detector-gate/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 235 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, output:risk.
- (policy, two-way, applied) After gates on "impact" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, custom:units-isolated, trace:AC:spec>plan.
- (policy, two-way, applied) After gates on "plan" (attempt 1) → advance — All exit gates passed.
- (agent, two-way, applied) How does the detector gate read a SARIF report? → OPT-1: by hand in one library file, flows/shared/gates/lib/sarif.mjs, with no dependency — A gate file is copied into a repository's .lilcaddie/gates/ and can import only Node's own modules and ./lib/; node-sarif-builder writes SARIF and @types/sarif is types only.
- (agent, two-way, applied) Is the detector a new gate or an option of an existing one? → A new shared custom gate named detector; security-scan, visual-check and every shipped loop are left as they are — A gate that hands over findings must fail for no other reason, and the existing gates' loops ship today; a separate gate changes nothing existing. No shipped loop names it because lilcaddie ships no detector.
- (agent, two-way, applied) Where does the detector gate take its findings and its could-not-scan verdict from? → Findings from a SARIF file the command writes at the report path; the exit code only marks could-not-scan (non-zero with no counted finding, or a code listed in failedExit); printed output is never parsed — Printed output is cut at 64,000 characters and mixes two streams, and detectors disagree on exit codes (Semgrep 0 or 1, impeccable 2 for findings and 1 for failure).
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan-audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:doc-complete, trace:AC:spec>tests, evidence:test-run.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → retry — Gates failed (attempt 3 of 4). Failing: custom:tasks-done, output:summary.
- (policy, two-way, applied) After gates on "implement" (attempt 3) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: custom:tests-run, evidence:test-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 1) → retry — Gates failed (attempt 1 of 2). Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "review" (attempt 2) → goto:tests — Gates failed 2 times; returning to phase "tests". Failing: custom:output-equals.
- (policy, two-way, applied) After gates on "tests" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: evidence:test-run.
- (policy, two-way, applied) After gates on "tests" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: evidence:test-run.
- (policy, two-way, applied) After gates on "tests" (attempt 2) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: custom:tasks-done.
- (policy, two-way, applied) After gates on "implement" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: custom:tests-run, evidence:test-run.
- (policy, two-way, applied) After gates on "run-tests" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "review" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "security" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "accessibility" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "verify" (attempt 1) → retry — Gates failed (attempt 1 of 3). Failing: custom:doc-complete, evidence:verification.
- (policy, two-way, applied) After gates on "verify" (attempt 1) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "audit" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → escalate — Every other gate passes; this phase needs human approval before the loop may continue. Failing: approval.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- investigate · investigation: Today's security-scan gate, given a detector that exits 2 with two findings, fails on the exit code and returns no findings list: nothing can be named or waived, and exit 1 (could not scan) would read the same.
- research · research: Reading SARIF by hand (no dependency) is recommended: the two npm packages found build SARIF or are types only, and a gate file cannot import a package; the 2.1.0 specification's rules for level, kind, suppressions and executionSuccessful were read from the OASIS text.
- tests · test-run: New tests fail without the feature: 69 failed, 177 passed in the four files touched (gate_detector 59, gate_detector_engine 7, false_blocks 2, flows 1); 66 fail because flows/shared/gates/detector.mjs does not exist, 3 on assertions about it.
- run-tests · test-run: Whole suite, fresh: 3,895 passed, 0 failed, 1 skipped across six packages; pnpm verify exits 0. One earlier full run failed on the known load-sensitive timeout in harness hook_server.test.ts, which passed on the rerun.
- review · review: Read detector.mjs, lib/sarif.mjs, both new test files, the false-blocks case and the document changes in ten passes, in the session that wrote them (no separate reviewer): 12 findings, 6 Important (untested hardening, an empty report passing, an invisible character in a pattern, an unused export); verdict changes.
- tests · test-run: Return visit from the code review: 7 tests added for R-1, R-2, R-4, R-5 and R-7; in the two detector test files 72 pass and 1 fails (the R-4 test, which needs T-32). No existing test was weakened, renamed or removed.
- run-tests · test-run: Second visit, whole suite: 3,902 passed, 0 failed, 1 skipped; pnpm verify exits 0. Five full runs before it failed, each only on timeouts in tests this change does not touch, while a game and another session's test suite loaded the machine.
- review · review: Second visit: read detector.mjs, lib/sarif.mjs and both test files again whole, in the session that wrote them (no separate reviewer), and checked each first-visit finding against the code: R-1 to R-7 closed, R-8 to R-12 Minor and left, one new Minor (R-13); verdict approve.
- security · security-scan: semgrep exit 0 (0 findings, 265 rules on 1,234 tracked files; and 0 findings, 210 rules, on the 4 new untracked files scanned by name); trivy exit 0 (0 HIGH or CRITICAL); gitleaks exit 0 (no leaks).
- accessibility · accessibility-check: Not applicable: has_ui is false. The change adds a gate file, a reader and paragraphs in the guide; it adds or changes no screen, control or styling. The guide's new section is headings, paragraphs, one code block and one table, as its other sections are.
- verify · verification: Tried by hand on Windows with Semgrep 1.187.0 as the detector, through the built engine in throwaway projects: 3 findings failed the phase (outcome retry), a clean project advanced, and a missing program, a missing rules file, a listed exit code, a 1 ms limit, a non-report file and a report path outside the repository were each not judged or refused; an agent's waiver was refused. pnpm verify exits 0: 3,902 passed, 1 skipped, after one run that failed on an unrelated timeout.

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
