# Clubhouse: close the gaps the first audit found — audit

## Traceability

| Criterion | Tasks                                                      | Tests                                                                                                                                                                                       | Verified by                                                                                                       | Met? |
| --------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---- |
| AC-1      | T-1, T-2, T-3, T-5                                         | `running_text.test.ts`: "holds every paragraph to a measure of 55 characters", "holds every step of a list of steps …", "holds the goal set apart … ", "holds the sentence beside a mark …" | verification.md, functional check AC-1: at most 72 characters a line, 8 states, 320 to 1920 px                    | yes  |
| AC-2      | T-1, T-2, T-3, T-5                                         | `running_text.test.ts`: "keeps the measure at 55 characters when the text is at 200%"                                                                                                       | verification.md, functional check AC-2: at most 72 characters a line at 200%; 320 of 320 px in every state        | yes  |
| AC-3      | T-4                                                        | `running_text.test.ts`: "sets the sentence beside a mark at the size of running text, 16 pixels"                                                                                            | verification.md, functional check AC-3: `.mark-says` 16 px on 24 px, body 16 px                                   | yes  |
| AC-4      | T-10                                                       | `LinkCodeOnARunningServerTest.kt`: "refuses a link code with 401 to a caller without the administrator key"                                                                                 | verification.md, functional check AC-4: 401 signed out, 401 as the reader                                         | yes  |
| AC-5      | T-10                                                       | `LinkCodeOnARunningServerTest.kt`: "stores no link code for a caller without the administrator key"                                                                                         | verification.md, functional check AC-5: 6 rows of `link_codes` before and after                                   | yes  |
| AC-6      | T-10                                                       | `RecordsOnARunningServerTest.kt`: "takes a record of exactly 20,000 events from a linked checkout"                                                                                          | verification.md, functional check AC-6: 200, `verified`                                                           | yes  |
| AC-7      | T-10                                                       | `RecordsOnARunningServerTest.kt`: "refuses a record of 20,001 events with 413"                                                                                                              | verification.md, functional check AC-7: 413                                                                       | yes  |
| AC-8      | T-10                                                       | `RecordsOnARunningServerTest.kt`: "holds no run from a refused record of 20,001 events"                                                                                                     | verification.md, functional check AC-8: not listed, 0 rows                                                        | yes  |
| AC-9      | T-10                                                       | `RecordsOnARunningServerTest.kt`: "refuses with 409 a later record that does not continue the one held"                                                                                     | verification.md, functional check AC-9: 409                                                                       | yes  |
| AC-10     | T-10                                                       | `RecordsOnARunningServerTest.kt`: "keeps the record it held unchanged after refusing one that does not continue"                                                                            | verification.md, functional check AC-10: state, level, mark, receipt, digest and events unchanged in the database | yes  |
| AC-11     | T-6, T-7, T-8, T-9, T-11; and T-13 to T-18 from the review | `LilcaddieAndARunningServerTest.kt`: "gives the answer lilcaddie gives to a record of each kind lilcaddie makes with a fresh key"                                                           | verification.md, functional check AC-11: the same four answers from lilcaddie and the server                      | yes  |
| AC-12     | T-12                                                       | `applications.test.ts`: "reads a run in a repository on the list, and in no other", reordered                                                                                               | verification.md, functional check AC-12: 20 of 20 with 24 busy loops                                              | yes  |

Correctness, criterion by criterion:

- Each "Verified by" entry is the behaviour the criterion names, observed against a server running on the real clock, not something near it.
- AC-1 and AC-2 were counted in characters on each rendered line, not taken from a width.
- AC-10 was judged on what the database keeps of the record. The page's `checkedAt` moves on every read, sent or not (see Deviations).

Coherence with the architecture:

- D-1: `$running-text-measure: 55ch`, given once in `styles.scss`.
- D-2: the viewer test's synchronous work comes first, and the server's keep-alive is unchanged.
- D-3: `send_fresh_records.mjs` in `packages/core/scripts/`, run with `node` by the server's test.
- D-4: the key folder sits under the system's temporary folder and is removed in `finally`.
- D-5: the `turbo.json` dependency.
- D-6: tests that pass when written, disclosed in tests.md.

## Deviations

From the plan and the architecture:

- **The script takes four arguments, not three.** `architecture.md` line 70 says three. The fourth is the time to sign with, because the server under test runs on a clock that stands still. Decision `d_mxrprl5827e715`. Review R-4 kept the architecture as approved and left the difference to be listed here.
- **The coordinator built U-3, U-4 and U-5 itself**, as one-line units, in place of one worker each. Decision `d_mxrprkv1cc5267`.
- **Later units for the review.** `packages/core/src/forward/link.ts` and `send.ts` joined U-2 for R-2 and R-3 (decision `d_mxrqlpm3be34d3`). `apps/clubhouse-api/build.gradle.kts` joined U-3 for R-6 (decision `d_mxrrgsus4e3685`). T-13 to T-18 were added for them.
- **The plan audit's findings, all Minor:**
  - F-1: T-6 moves `recordOf` with a run id that defaults to the old one, as the architecture said.
  - F-2: AC-4 to AC-10 and AC-12 are met by behaviour that already existed; their tasks are README sentences, as D-6 records.
  - F-3: jsdom does give the stylesheet's values. The page's unit tests load it through a component with `styleUrl` and `ViewEncapsulation.None`.
- **The test of AC-10 and the page differ** in what "unchanged" covers. The server test compares the held run as read. On a real clock, the page's view of a run carries `checkedAt`, which every read moves, because reading a run checks it again (`RecordRoutes.kt:258`, `RepeatCheck.kt:47`). The server's tests run on a clock that stands still, so they cannot see this. The stored record is unchanged; verification compared it in the database.

Every review finding, and how it was resolved:

- **R-1 (Important)** The test component `PageStyles` was an empty class and failed lint. Resolved in the tests phase: the class now clears the text size a test sets on the page.
- **R-2 (Important)** The script wrote core's paths, header names and answer schemas again. Resolved by T-13, T-15 and T-16: core exports them and the script imports them.
- **R-3 (Important)** The script's own link-code check was looser than core's. Resolved by T-14 and T-17: the script calls core's `assertLinkCode`.
- **R-4 (Minor)** The architecture names three arguments. Listed above, with its decision.
- **R-5 (Minor, existed before)** Three core tests read the harness's `CLAUDECODE` marker when run outside turbo. Left for a later run.
- **R-6 (Important)** The server's test task did not declare core's scripts and build as inputs. Resolved by T-18; three Gradle runs showed the task runs again on a change and not otherwise.
- **R-7 (Minor, existed before)** The harness's feature-flow test runs near its 60 s limit and timed out once under load. Left for a later run; it passed in each later run.

Found after the review, not fixed in this run:

- **SEC-1 (Low, accepted)** The link code is on the script's command line, where the process list shows it while the script runs.
- **SEC-2 (Low, open)** `LilcaddieAndARunningServerTest.kt:23-24` reads the script's output before its 60 s wait begins. A script that hung with its output open would hold the test. The test file was protected from then on, so it is left for a later run.
- **A11Y-1 (Low)** The focus border of a Material text field is 1.87 to 1 (dark) and 1.44 to 1 (light) against its unfocused border, which only AAA 2.4.13 asks more of. The field is not changed here.
- **V-1 (Important, not from this change)** With the text at 200%, the "Check again" label runs over its button's outline.
- **V-2 (Minor, not from this change)** Headings and the site's name break inside words at 200% and 320 px.
- **V-3 (Minor, not from this change)** The runs table scrolls the whole page sideways at 768 px and 200%.

None of SEC-1, SEC-2, A11Y-1 or V-1 to V-3 is a criterion of this run or a code-review finding. V-1 is Important, so the visual review in verification.md does not pass. A later run should take V-1 and SEC-2 first.

## Verdict

pass: every criterion has a task, a test and an observation against a running server, and every Critical and Important review finding is resolved. V-1 and SEC-2 are open outside this run's criteria and are listed above.
