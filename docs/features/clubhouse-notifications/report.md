# clubhouse-notifications — feature report

**Goal:** A Clubhouse server tells people outside its page that a run waits for a person: whoever installs the server gives it the address of one incoming webhook of a chat or another tool, and the server posts a short message there, with a link to the run, once each time a run comes to wait for a person, without slowing or failing the record that says so when that address is slow or gone.

**Run:** r_my9cnctidca92d · **Status:** completed · **Risk:** medium

**Summary:** A Clubhouse server that is given the address of a webhook posts one message there each time a run comes to wait for a person

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | pass     |
| Code review | approve   |
| Security    | pass |
| Final audit | pass    |

## Phases

- [passed] Idea
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/idea.md is complete.
 - output:slug: PASS — slug = "clubhouse-notifications"
- [passed] Specification
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/spec.md is complete.
 - output:has_ui: PASS — has_ui = false
- [passed] Investigation
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/investigation.md is complete.
 - evidence:investigation: PASS — 1 "investigation" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Research
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/research.md is complete.
 - evidence:research: PASS — 1 "research" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Impact analysis
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/impact.md is complete.
 - output:risk: PASS — risk = "medium"
- [passed] Plan
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/plan.md is complete.
 - custom:units-isolated: PASS — 3 work unit(s) own 15 file(s), none shared.
 - trace:AC:spec>plan: PASS — All 26 AC item(s) from docs/features/clubhouse-notifications/spec.md are covered.
- [passed] Architecture
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/architecture.md is complete.
 - trace:OPT:research>architecture: PASS — All 4 OPT item(s) from docs/features/clubhouse-notifications/research.md are covered.
 - custom:units-isolated: PASS — 3 work unit(s) own 15 file(s), none shared.
- [passed] Audit the plan
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/plan-audit.md is complete.
 - trace:AC:spec>plan-audit: PASS — All 26 AC item(s) from docs/features/clubhouse-notifications/spec.md are covered.
 - custom:output-equals: PASS — plan_verdict is "pass".
 - output:plan_verdict: PASS — plan_verdict = "pass"
 - protect: PASS — 123 protected file(s) unchanged.
- [passed] Write the tests
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/tests.md is complete.
 - trace:AC:spec>tests: PASS — All 26 AC item(s) from docs/features/clubhouse-notifications/spec.md are covered.
 - custom:tests-run: PASS — Does not apply on a return visit: review_verdict is already set, so the work has been further on and came back.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
- [passed] Build
 - custom:units-isolated: PASS — 3 work unit(s) own 15 file(s), none shared.
 - custom:tasks-done: PASS — All 23 task(s) are done.
 - trace:R:review>plan: PASS — All 5 R item(s) from docs/features/clubhouse-notifications/review.md are covered.
 - output:summary: PASS — summary = "A Clubhouse server that is given the address of a webhook posts one message there each time a run comes to wait for a person"
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Run the tests
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - evidence:test-run: PASS — 1 "test-run" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Code review
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/review.md is complete.
 - custom:output-equals: PASS — review_verdict is "approve".
 - findings-numbered: PASS — Does not apply to this run: review_verdict is "approve".
 - evidence:review: PASS — 1 "review" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe. Caveat: It was made by the session that wrote the work, not by a separate one.
 - output:review_verdict: PASS — review_verdict = "approve"
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Security review
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/security.md is complete.
 - custom:security-scan: PASS — semgrep, trivy, gitleaks found nothing that blocks.
 - custom:output-equals: PASS — security_verdict is "pass".
 - evidence:security-scan: PASS — 1 "security-scan" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:security_verdict: PASS — security_verdict = "pass"
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Accessibility check
 - custom:doc-complete: PASS — Does not apply to this run: has_ui is false.
 - custom:accessibility-check: PASS — No user interface, so there is nothing to check.
 - custom:output-equals: PASS — Does not apply to this run: has_ui is false.
 - evidence:accessibility-check: PASS — 1 "accessibility-check" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - output:accessibility_verdict: PASS — accessibility_verdict = "not-applicable"
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Visual and functional verification
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/verification.md is complete.
 - custom:tests-run: PASS — `pnpm run test` passes. Judged by exit code only: no report is set, so lilcaddie cannot see which tests ran.
 - custom:visual-check: PASS — No user interface, so no screenshots needed.
 - evidence:verification: PASS — 1 "verification" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Final audit
 - custom:doc-complete: PASS — docs/features/clubhouse-notifications/audit.md is complete.
 - trace:AC:spec>audit: PASS — All 26 AC item(s) from docs/features/clubhouse-notifications/spec.md are covered.
 - custom:tasks-done: PASS — All 23 task(s) are done.
 - custom:output-equals: PASS — audit_verdict is "pass".
 - output:audit_verdict: PASS — audit_verdict = "pass"
 - protect: PASS — 412 protected file(s) unchanged.
- [passed] Shipping approval
 - artifact:feature-report: PASS — docs/features/clubhouse-notifications/report.md matches its recorded hash.
 - approval: PASS — Approved by Chris Cooley.
 - protect: PASS — 412 protected file(s) unchanged.


## Decisions

- (policy, two-way, applied) After gates on "idea" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "spec" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "investigate" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "research" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "impact" (attempt 0) → advance — All exit gates passed.
- (policy, two-way, applied) After gates on "plan" (attempt 0) → advance — All exit gates passed.
- (agent, two-way, applied) How is a message about a waiting run delivered later and more than once? → OPT-1: a table, a thread and the JDK's HTTP client — The row has to be written in the record's transaction, and there is one kind of work.
- (agent, one-way, approved) Where are the waits that are to be told kept? → In a table of their own, by migration V8 — A message has to outlive a stop of the server. Going back to the version before then needs a backup, as with each migration before it.
- (agent, two-way, applied) What is one wait? → The event that began it, by its number in the ledger — Two waits with no record between them are two, and a record sent again or at the other level begins none.
- (agent, two-way, applied) How many rows does a run have among the waits to be told? → One, which a later wait takes over — The message of an earlier wait is of no use by then.
- (agent, two-way, applied) What form does the message have? → One JSON field, text, with names in letters, digits, spaces and . _ / - alone — Slack, Mattermost and Google Chat take it, and no chat gives those characters a meaning. Teams needs something between.
- (agent, two-way, applied) How is the webhook's address read and shown? → As a secret; only its host is ever shown — Whoever holds the address can post to the chat, and the reader of ordinary settings shows what was written.
- (agent, two-way, applied) Which addresses may the server post to? → https anywhere, http on this machine alone — The address is a secret and would cross the network in the clear. The identity provider's address has the same rule.
- (agent, two-way, applied) What makes the thread post? → It looks every two seconds — The same look finds what is due again later and after a start.
- (policy, two-way, applied) After gates on "architecture" (attempt 0) → escalate — Gates pass, but 1 decision(s) need human approval before the loop may continue.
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
- (policy, two-way, applied) After gates on "ship" (attempt 0) → escalate — Every other gate passes; this phase needs human approval before the loop may continue. Failing: approval.
- (policy, two-way, applied) After gates on "ship" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- investigate · investigation: How a record is kept and a waiting run is known, traced in the code; the tests of the most similar feature pass
- research · research: Four ways to deliver compared, and the form five chats take
- tests · test-run: 30 new tests fail for want of the feature: 13 of what is told, 10 of what is not taken, 2 across starts, 3 of the setting, 1 of the storage, 1 of imports
- run-tests · test-run: pnpm run test exits 0: 927 server tests pass, none fails; the other 18 of 20 tasks from Turbo's cache, unchanged since they passed. A run the evening before was cut off by a restart of the computer
- review · review: Read the whole diff against the spec, plan and architecture: one Critical (R-1), two Important (R-2, R-3), two Minor; verdict changes
- tests · test-run: Return visit after the review. Added one test (R-1: an answer that cannot be read), made two exact (R-2, R-3), and mended the helper awaitAllThatIsDue, whose message tied with others on a standing clock. MessagesNotTakenTest and ToldWaitsTest run twice: 24 tests, 1 failure each time, the new one, for want of the fix
- run-tests · test-run: pnpm verify exits 0 after the review's fixes: build, typecheck, lint, every test and the format check; 928 server tests pass, none fails
- review · review: Second visit: the whole diff read again; R-1 to R-5 resolved, R-6 Minor and left; verdict approve
- security · security-scan: Semgrep, Trivy and Gitleaks exit 0 with no findings; the files not yet in git scanned apart, none
- accessibility · accessibility-check: No user interface
- verify · verification: All 26 criteria seen on the built server with a stand-in for a chat, and a real run of the built command line told of in 2.6 seconds; no real chat was tried

This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
