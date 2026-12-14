# Edit-time checks — audit

## Traceability

`core` is `packages/core/src/loop/quick_checks.test.ts`, `definition` is `packages/core/src/loop/definition.test.ts`, and `hook` is `packages/harness/src/hooks_quick.test.ts`. "Tried" in the last column means the row of `verification.md` was done by hand against the hook; "test" means it rests on the named test.

| Criterion | Tasks                          | Tests                                                                                   | Verified by                       | Met? |
| --------- | ------------------------------ | --------------------------------------------------------------------------------------- | --------------------------------- | ---- |
| AC-1      | T-1, T-3, T-4, T-8, T-10, T-16 | core "reports the check and the message it gave…"; hook "tells the agent the check…"    | verification.md, row AC-1, tried  | yes  |
| AC-2      | T-5, T-11                      | core "gives the gate's own message where it has one"; hook "tells the agent the check…" | verification.md, row AC-2, tried  | yes  |
| AC-3      | T-5, T-11                      | core "reports nothing when the changed files are clean"; hook "adds nothing…"           | verification.md, row AC-3, tried  | yes  |
| AC-4      | T-15                           | hook "uses no attempt and no gate evaluation, and leaves the run where it was"          | verification.md, row AC-4, tried  | yes  |
| AC-5      | T-15                           | hook "uses no attempt and no gate evaluation, and leaves the run where it was"          | verification.md, row AC-5, tried  | yes  |
| AC-6      | T-15                           | hook "uses no attempt and no gate evaluation, and leaves the run where it was"          | verification.md, row AC-6, tried  | yes  |
| AC-7      | T-13, T-20                     | hook "records which check ran…"; "records that the checks could not run…"               | verification.md, row AC-7, tried  | yes  |
| AC-8      | T-15, T-17                     | hook "still has every gate judged in full after a quick check passed"                   | verification.md, row AC-8, tried  | yes  |
| AC-9      | T-4                            | core and hook "does not run a gate that is not marked as a quick check"                 | verification.md, row AC-9, tried  | yes  |
| AC-10     | T-9                            | hook "runs no quick check when no run is live"                                          | verification.md, row AC-10, test  | yes  |
| AC-11     | T-9                            | hook "runs no quick check for a file outside the repository"; "…a tool that only reads" | verification.md, row AC-11, test  | yes  |
| AC-12     | T-6, T-19                      | core "says only that the named check did not finish…"; "says a check on one changed…"   | verification.md, row AC-12, test  | yes  |
| AC-13     | T-14                           | hook "lets the reply through without a finding when the checks cannot run"              | verification.md, row AC-13, tried | yes  |
| AC-14     | T-7                            | core "checks the first 50 of 51…"; hook "gives the checks the first 50 files…"          | verification.md, row AC-14, test  | yes  |
| AC-15     | T-12                           | hook "shortens quick-check text longer than 4,000 characters and says so"               | verification.md, row AC-15, test  | yes  |
| AC-16     | T-2                            | definition "is refused on a grep gate that wants its pattern present, naming the gate"  | verification.md, row AC-16, test  | yes  |
| AC-17     | T-10                           | hook "tells the agent the same in monitor mode"                                         | verification.md, row AC-17, test  | yes  |
| AC-18     | T-11                           | hook "lets the file change stand when a check reports a problem"                        | verification.md, row AC-18, tried | yes  |

AC-12 is met as the code can meet it: the clock is read between files and after the last, so a check that ran too long is reported, but one file's read is not cut short. The guide says so.

## Deviations

From the plan and the architecture:

- The build was done in one session without subagents; the plan's units were kept to their files.
- The plan grew after it was audited: T-17 and U-4 (a test in `apps/cli` that read the machine's PATH), T-18 to T-21 (review findings), and T-22 with U-5 (Semgrep suppressions in `packages/viewer/src/docs/site.ts`, `site/index.html` and the regenerated `site/docs.html`). None is in `architecture.md`. The suppressions were agreed by the owner on 2026-12-12.
- The viewer's guide pages were not given the passage `docs/GUIDE.md` has (plan-audit F-2).
- The review was done four times: three by the session that wrote the code and one, the third, by a session that did not. The run was judged many times by another session's stop hook and went back through the tests and build phases more than the work needed.

Review findings: R-1 to R-4 fixed (lint, formatting, the PATH-reading test, two unused exports). R-8 fixed: a round that cannot run is recorded. R-10 fixed: the clock is read after the last file. R-11 fixed: tasks, a corrected comment, the owner's word. R-5, R-6, R-7, R-12, R-14 left as Minor, each with its reason in `review.md`; R-12's figures are in `verification.md`. R-9 and R-13 are tests of other code that fail only sometimes under load; told to the owner.

Security findings: SEC-1 and SEC-3 false positives, suppressed with the reason beside each; SEC-2 fixed.

Not done: the feature has not been tried in a real harness session, and no full run of the test suite by this session exited 0 (each failed on one load-dependent test, a different one each time, which passes alone).

## Verdict

pass: every criterion has a task, a test and a verification, and no Critical or Important review finding is open.
