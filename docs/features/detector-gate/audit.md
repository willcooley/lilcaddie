# Outside detector as gate evidence — audit

## Traceability

In the Tests column `gate` is `packages/harness/src/gate_detector.test.ts`, `engine` is `packages/harness/src/gate_detector_engine.test.ts`, `false-blocks` is `packages/harness/src/false_blocks.test.ts` with its fixture `detector--suppressed-and-passing-results.json`, and `flows` is `packages/harness/src/flows.test.ts`. In the "Verified by" column, "tried" means the row of that criterion in verification.md was done by hand with Semgrep as the detector; "test only" means that row names tests because a real detector could not be made to reach the case.

| Criterion | Tasks                      | Tests                                                                                                                         | Verified by                      | Met? |
| --------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ---- |
| AC-1      | T-18, T-21                 | gate "passes when the detector exits 0 and its report lists nothing, naming the detector"                                     | verification.md AC-1, tried      | yes  |
| AC-2      | T-19, T-21                 | gate "fails on a finding, naming its rule, file and line"; "fails on findings even when the detector exits 0"                 | verification.md AC-2, tried      | yes  |
| AC-3      | T-19, T-21                 | gate "fails on a finding, naming its rule, file and line"                                                                     | verification.md AC-3, tried      | yes  |
| AC-4      | T-19, T-21                 | gate "names the first 50 of 120 findings and says there are 120"                                                              | verification.md AC-4, test only  | yes  |
| AC-5      | T-19, T-23                 | gate "hands over exactly 2,000 findings"; engine "sets aside the one finding a waiver covers and names the two that are left" | verification.md AC-5, tried      | yes  |
| AC-6      | T-23                       | engine "passes when every finding is covered by a waiver in force"; "passes with exactly 2,000 findings, all covered"         | verification.md AC-6, test only  | yes  |
| AC-7      | T-19, T-21                 | gate "fails on 2,001 findings and hands none over"; engine "fails with 2,001 findings whatever waiver is in force"            | verification.md AC-7, test only  | yes  |
| AC-8      | T-13, T-21                 | gate "with level undefined counts …"; "with level warning counts …"                                                           | verification.md AC-8, tried      | yes  |
| AC-9      | T-13, T-21                 | gate "with level error counts …"; "refuses a level that is not text, for a person to fix, and runs nothing"                   | verification.md AC-9, tried      | yes  |
| AC-10     | T-13, T-21                 | gate "with level note counts …"                                                                                               | verification.md AC-10, tried     | yes  |
| AC-11     | T-4, T-21                  | gate "gives a result with no level its rule’s default, found by index or by id"; "takes the first of two rules with one id"   | verification.md AC-11, test only | yes  |
| AC-12     | T-5, T-21, T-24            | gate "does not count a suppressed result"; false-blocks                                                                       | verification.md AC-12, test only | yes  |
| AC-13     | T-3, T-21                  | gate "counts the results of every run in the report"                                                                          | verification.md AC-13, test only | yes  |
| AC-14     | T-8, T-21                  | gate "reports a file: address inside the repository as a path from its root"                                                  | verification.md AC-14, tried     | yes  |
| AC-15     | T-8, T-21                  | gate "reports the detector’s name as the file of a result that names none"                                                    | verification.md AC-15, test only | yes  |
| AC-16     | T-7, T-21                  | gate "hands every finding over with its rule, file, line and text"                                                            | verification.md AC-16, tried     | yes  |
| AC-17     | T-7, T-21                  | gate "cuts a rule id, a file and a message to 500 characters, and puts the message on one line"                               | verification.md AC-17, test only | yes  |
| AC-18     | T-15, T-22                 | gate "is not judged when the command cannot be started, saying the detector is not installed"                                 | verification.md AC-18, tried     | yes  |
| AC-19     | T-14, T-22                 | gate "fails when the detector does not finish within the time limit"                                                          | verification.md AC-19, tried     | yes  |
| AC-20     | T-17, T-22                 | gate "is not judged when the detector writes no report, giving its exit code"                                                 | verification.md AC-20, test only | yes  |
| AC-21     | T-1, T-3, T-17, T-22, T-32 | gate "is not judged when the report is …" (eight cases); "is not judged when the report holds no run at all"                  | verification.md AC-21, tried     | yes  |
| AC-22     | T-2, T-17, T-22            | gate "is not judged when the report is larger than 20 MB"                                                                     | verification.md AC-22, test only | yes  |
| AC-23     | T-18, T-22                 | gate "is not judged when the detector exits non-zero and the report lists nothing that counts"                                | verification.md AC-23, tried     | yes  |
| AC-24     | T-16, T-22                 | gate "is not judged on an exit code the loop file lists as could-not-scan, whatever the report lists"                         | verification.md AC-24, tried     | yes  |
| AC-25     | T-9, T-17, T-22            | gate "is not judged when the report says a run did not succeed"                                                               | verification.md AC-25, test only | yes  |
| AC-26     | T-12, T-22                 | gate "removes a report left by an earlier run before starting the detector"                                                   | verification.md AC-26, tried     | yes  |
| AC-27     | T-17, T-22                 | engine "stays not judged, whatever waiver is in force, when the detector could not scan"                                      | verification.md AC-27, test only | yes  |
| AC-28     | T-11, T-22                 | gate "refuses no command for a person to fix, and runs nothing"                                                               | verification.md AC-28, test only | yes  |
| AC-29     | T-11, T-22                 | gate "refuses no report for a person to fix, and runs nothing"                                                                | verification.md AC-29, test only | yes  |
| AC-30     | T-11, T-22                 | gate "refuses a report outside the repository for a person to fix, and runs nothing"                                          | verification.md AC-30, tried     | yes  |
| AC-31     | T-14, T-22                 | gate "gives the detector 20 minutes when the loop file sets no time limit"                                                    | verification.md AC-31, tried     | yes  |
| AC-32     | T-20, T-22                 | gate "records the command, the exit code, the findings counted and the results below the level"                               | verification.md AC-32, tried     | yes  |
| AC-33     | T-25, T-26                 | flows "all fifteen install side by side: they share their gates and commands"                                                 | verification.md AC-33, tried     | yes  |
| AC-34     | T-27, T-28, T-29           | none: it is a document. The viewer's tests of the guide's source pass with the new topic                                      | verification.md AC-34, read      | yes  |
| AC-35     | T-23                       | engine "refuses an agent’s waiver of one of its findings, and records nothing"                                                | verification.md AC-35, tried     | yes  |
| AC-36     | T-10, T-12, T-22           | gate "refuses, without deleting or running, when the report path holds a file that is not a report"                           | verification.md AC-36, tried     | yes  |
| AC-37     | T-6, T-21, T-24            | gate "does not count a result of kind pass/open/informational/notApplicable/review"; false-blocks                             | verification.md AC-37, test only | yes  |

Fifteen criteria are verified by tests alone, because Semgrep's reports do not hold the case (a suppressed result, a second run, 51 findings, a result with no level) or because the act is a person's (AC-6). AC-34 has no automated test of its wording; it was read. Each is marked "yes" because its test asserts the criterion's own words, not something near it; whoever reads this may weigh "test only" differently.

Coherent with the architecture, each decision checked against the two source files and the working tree: D-1 (the report read by hand in `lib/sarif.mjs`; no `package.json`, lockfile or workspace file is changed), D-2 (a new gate; `git status` shows nothing under `packages/harness/flows/` changed but the two new files), D-3 (the report is the file the `report` option names; printed output is used only as the end of a message), D-4 (findings from the report, the exit code only for could-not-scan), D-5 (`isWaivable` is unchanged, and an agent’s waiver of the gate was refused in the trial), D-6 (no shipped loop names the gate).

## Deviations

From the plan and the architecture:

- **A report that lists no run is now "not judged"** (T-32, review finding R-4). The architecture's data flow let it through to "found nothing". The guide says so.
- **`MAX_SARIF_BYTES` is not exported** (T-31, R-6); the architecture listed it as part of what `lib/sarif.mjs` offers and no longer does.
- **Hardening after the tests were first written**, before the first review: control characters are taken out of every text, a rule is found by index in the report's own list, and a `level` that is not text is refused. The tests for these were missing at the first review (R-1, R-2, R-5) and were added on the return visit.
- **The work went back to the tests phase once**, sent by the code review's verdict "changes".
- **Subagents were not used**: one session built every unit, so no unit was built by a session restricted to its files, and the code review was made, on both visits, by the session that wrote the code.
- **The guide gained two things not in the plan**: a paragraph on naming the detector's version (security finding SEC-4), and what the hand trial met with Semgrep on Windows (`PYTHONUTF8=1`).

Not built, and said in the guide: no shipped loop names the gate; lilcaddie ships and installs no detector; the `scanner` gate and `security-scan` are unchanged and still read exit codes.

Not tried: a user-interface detector; a run a harness drove through its hooks; a redirected report on every shell lilcaddie supports; a person's waiver of one of the gate's findings typed at a terminal.

Review findings (`review.md`):

- R-1, R-2, R-5 (Important): closed, with tests added on the return visit.
- R-3 (Important): closed by T-30: the byte-order mark is compared by its code, `0xfeff`.
- R-4 (Important): closed by T-32, with a test that failed before it.
- R-6 (Important): closed by T-31.
- R-7 (Minor): closed, with an engine test of 600-character fields.
- R-8, R-9, R-10, R-12 (Minor): left as the review says. R-10 is SEC-3 in security.md.
- R-11 (Minor): left. One test of `gate_detector.test.ts` failed once, in one run started just after a full run was stopped; the message was not kept and it has not happened again.
- R-13 (Minor, second visit): open. A wrong `version` is quoted whole in the gate's message. It is SEC-1 in security.md, and a follow-up.

Plan-audit findings F-1 to F-4 were Minor and were each answered in plan.md before the build.

Security findings (`security.md`): SEC-1 (Low) is R-13, open. SEC-2 and SEC-3 (Low) are accepted. SEC-4 (Low) is fixed in the guide.

The test suite: on the second visit to the test-run phase, five full runs failed before one passed, each on timeouts in tests this change does not touch (`flows.test.ts`, `flows_trace.test.ts`, `hook_server.test.ts`), while a game and another session's test suite loaded the machine. Each of those tests passes alone. They are not this change's, and they are not fixed here.

## Verdict

pass: every criterion has a task, a test or a reading, and a verification, and the six Important review findings are closed in the code and held by tests.
