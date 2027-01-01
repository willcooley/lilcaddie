# Live run status in Clubhouse — audit

## Traceability

Tasks are those of `plan.md` that name the criterion; tests those `tests.md` lists for it. "Verified by" is the row of the criterion under "Functional checks" in `verification.md`: AC-1 to AC-19 by the engine's tests against a stand-in server, run in that phase; AC-20 to AC-38 in Chrome or by requests against the built server.

| Criterion | Tasks                                          | Tests                                                                                                                                                           | Verified by                        | Met? |
| --------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---- |
| AC-1      | T-2, T-9, T-11, T-13, T-16, T-32, T-36         | `send_live.test.ts`; `cli_clubhouse.test.ts`; `loop_start_clubhouse.test.ts`; `drive.test.ts`                                                                   | `verification.md`, row AC-1: pass  | yes  |
| AC-2      | T-2, T-8, T-32, T-36                           | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-2: pass  | yes  |
| AC-3      | T-3, T-8, T-32, T-36                           | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-3: pass  | yes  |
| AC-4      | T-3, T-14, T-15, T-17                          | `send_live.test.ts`; `cli_clubhouse.test.ts`; `cli_device_phone.test.ts`; `act.test.ts`; `server.test.ts`                                                       | `verification.md`, row AC-4: pass  | yes  |
| AC-5      | T-3, T-12                                      | `send_live.test.ts`; `cli_clubhouse.test.ts`                                                                                                                    | `verification.md`, row AC-5: pass  | yes  |
| AC-6      | T-3, T-12                                      | `send_live.test.ts`; `cli_clubhouse.test.ts`                                                                                                                    | `verification.md`, row AC-6: pass  | yes  |
| AC-7      | T-4                                            | `send.test.ts`; `cli_clubhouse.test.ts`                                                                                                                         | `verification.md`, row AC-7: pass  | yes  |
| AC-8      | T-3                                            | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-8: pass  | yes  |
| AC-9      | T-7, T-32                                      | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-9: pass  | yes  |
| AC-10     | T-1                                            | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-10: pass | yes  |
| AC-11     | T-1                                            | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-11: pass | yes  |
| AC-12     | T-7                                            | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-12: pass | yes  |
| AC-13     | T-7, T-15                                      | `send_live.test.ts`; `cli_clubhouse.test.ts`; `loop_start_clubhouse.test.ts`                                                                                    | `verification.md`, row AC-13: pass | yes  |
| AC-14     | T-5, T-6, T-32, T-36                           | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-14: pass | yes  |
| AC-15     | T-1, T-10, T-33                                | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-15: pass | yes  |
| AC-16     | T-6                                            | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-16: pass | yes  |
| AC-17     | T-1, T-33                                      | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-17: pass | yes  |
| AC-18     | T-7                                            | `send_live.test.ts`                                                                                                                                             | `verification.md`, row AC-18: pass | yes  |
| AC-19     | T-7, T-11, T-12, T-13, T-14, T-16, T-17        | `send_live.test.ts`; `cli_clubhouse.test.ts`; `loop_start_clubhouse.test.ts`; `cli_device_phone.test.ts`; `act.test.ts`; `server.test.ts`; `cli_device.test.ts` | `verification.md`, row AC-19: pass | yes  |
| AC-20     | T-34                                           | `NamedTicketTest.kt`; `RunsNamingTicketsTest.kt`                                                                                                                | `verification.md`, row AC-20: pass | yes  |
| AC-21     | T-34                                           | `RunsNamingTicketsTest.kt`                                                                                                                                      | `verification.md`, row AC-21: pass | yes  |
| AC-22     | T-34                                           | `RecordCheckTest.kt`; `ReceivingTest.kt`                                                                                                                        | `verification.md`, row AC-22: pass | yes  |
| AC-23     | T-26                                           | `ticket_standing.test.ts`; `live_pages.test.ts`                                                                                                                 | `verification.md`, row AC-23: pass | yes  |
| AC-24     | T-27                                           | `live_pages.test.ts`                                                                                                                                            | `verification.md`, row AC-24: pass | yes  |
| AC-25     | T-20, T-26, T-27, T-28, T-29, T-35             | `keep_up.test.tsx`; `live_pages.test.ts`                                                                                                                        | `verification.md`, row AC-25: pass | yes  |
| AC-26     | T-18, T-24                                     | `asked.test.tsx`; `run_parts.test.tsx`; `live_pages.test.ts`                                                                                                    | `verification.md`, row AC-26: pass | yes  |
| AC-27     | T-20                                           | `keep_up.test.tsx`; `live_pages.test.ts`                                                                                                                        | `verification.md`, row AC-27: pass | yes  |
| AC-28     | T-20                                           | `keep_up.test.tsx`; `live_pages.test.ts`                                                                                                                        | `verification.md`, row AC-28: pass | yes  |
| AC-29     | T-18                                           | `asked.test.tsx`; `live_pages.test.ts`                                                                                                                          | `verification.md`, row AC-29: pass | yes  |
| AC-30     | T-21, T-35                                     | `page_parts.test.tsx`; `live_pages.test.ts`; `server_clock.test.ts`                                                                                             | `verification.md`, row AC-30: pass | yes  |
| AC-31     | T-26                                           | `live_pages.test.ts`                                                                                                                                            | `verification.md`, row AC-31: pass | yes  |
| AC-32     | T-28                                           | `live_pages.test.ts`                                                                                                                                            | `verification.md`, row AC-32: pass | yes  |
| AC-33     | T-19, T-20, T-25, T-26, T-28                   | `asked.test.tsx`; `keep_up.test.tsx`; `live_pages.test.ts`                                                                                                      | `verification.md`, row AC-33: pass | yes  |
| AC-34     | T-22, T-23, T-25, T-28, T-29, T-30, T-31, T-35 | `ticket_standing.test.ts`; `server_clock.test.ts`; `run_parts.test.tsx`; `live_pages.test.ts`; `run_page.test.ts`                                               | `verification.md`, row AC-34: pass | yes  |
| AC-35     | T-22                                           | `ticket_standing.test.ts`; `run_parts.test.tsx`                                                                                                                 | `verification.md`, row AC-35: pass | yes  |
| AC-36     | T-31                                           | `LookingTest.kt`                                                                                                                                                | `verification.md`, row AC-36: pass | yes  |
| AC-37     | T-31                                           | `SeeingTest.kt`                                                                                                                                                 | `verification.md`, row AC-37: pass | yes  |
| AC-38     | T-34                                           | `ReceivedRecordTest.kt`; `ReceivingTest.kt`                                                                                                                     | `verification.md`, row AC-38: pass | yes  |

## Deviations

What was built against the decisions of `architecture.md`, read in the code in this phase:

- D-1 to D-6 are as decided: the pages ask every 30 seconds through `useAsked` and `useKeepUp`; `queueRun` is called in the transactions of `enterPhase`, `setRunStatus` and `endRun`; sending after a change is held to 2 seconds; the time compared with is the server's. No dependency, no table and no route was added, and the source of the server is unchanged.
- D-4, D-5 and D-6 were corrected while the work went on, as the document says.

Different from what a document planned or says:

- `tests.md` says under "End to end" that the verification phase sends a run from a real checkout to a running server. It did not: linking, trusting and choosing a level are a person's commands. The sending is proved against a stand-in HTTP server, and the receiving with records signed by the project's own scripts.
- In the first visit to the phase that writes tests a draft of the code was written beside the tests, which that phase does not allow. `tests.md` says so and what was done about it.
- AC-20 to AC-22 and AC-38 have a task that writes documentation only (T-34), and AC-36 and AC-37 one of the page (T-31): the server did all of it before, and existing tests hold it.
- `packages/ui/src/text_sizes.test.ts` is in no work unit. It was changed on the owner's choice of 2026-12-29, so that Semgrep has nothing to stop at; it asserts what it asserted (SEC-2).
- `docs/features/clubhouse-tickets/contract.md`, of an earlier feature, was put right for the new names of two buttons (R-35).

Findings of the nine code reviews, R-1 to R-36:

- Fixed: R-1 to R-28, R-30 to R-33, R-35 and R-36. No Critical and no Important finding is open. `plan.md` says for each of R-1 to R-33 which task or test answers it.
- R-29, Minor, left: after the computer slept, a page can take up to 30 seconds more to ask. The README of the page says so.
- R-34, Minor, open, the same as SEC-3 in `security.md`: a double quotation mark in the server's words ends the quotation an agent reads them in.

Findings of the later phases that are open:

- A11Y-2 in `accessibility.md`, V-1 in `verification.md`: the focus on the filled button is marked too weakly, 2.27 to 1. Because of it the visual review does not pass. It is in the shared button, was there before, and reaches the dashboard too.
- V-2, Minor: at 1280 wide the last column of the runs on a ticket is reached by scrolling the table.

Also known, and told in the reviews: a record once sent cannot be taken back, as before; two rows of one run can wait for a while where a sending fails during a change; the driver shows no warning of the sending; the sandbox container was not tried.

## Verdict

pass: each of the 38 criteria has a task, a test and a check that saw it met, and every Critical and Important finding of the code reviews is resolved.
