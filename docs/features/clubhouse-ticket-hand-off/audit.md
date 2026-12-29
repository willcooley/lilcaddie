# Ticket hand-off — audit

## Traceability

| Criterion | Tasks                         | Tests                                                                                        | Verified by                                             | Met? |
| --------- | ----------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---- |
| AC-1      | T-1, T-3, T-4, T-6, T-7, T-26 | messages.test.ts; read_ticket.test.ts; TicketReadingsTest.kt                                 | verification.md, functional check AC-1                  | yes  |
| AC-2      | T-3, T-4                      | TicketReadingsTest.kt                                                                        | verification.md, functional check AC-2                  | yes  |
| AC-3      | T-2                           | TicketReadingsTest.kt                                                                        | verification.md, functional check AC-3                  | yes  |
| AC-4      | T-2                           | TicketReadingsTest.kt                                                                        | verification.md, functional check AC-4                  | yes  |
| AC-5      | T-2                           | TicketReadingsTest.kt                                                                        | verification.md, functional check AC-5                  | yes  |
| AC-6      | T-1, T-2, T-7                 | messages.test.ts; TicketReadingsTest.kt                                                      | verification.md, functional check AC-6                  | yes  |
| AC-7      | T-5, T-26                     | TicketReadingsTest.kt                                                                        | verification.md, functional check AC-7                  | yes  |
| AC-8      | T-4                           | TicketReadingsTest.kt                                                                        | verification.md, functional check AC-8                  | yes  |
| AC-9      | T-4                           | TicketReadingsTest.kt                                                                        | verification.md, functional check AC-9                  | yes  |
| AC-10     | T-3                           | TicketReadingsTest.kt                                                                        | verification.md, functional check AC-10                 | yes  |
| AC-11     | T-9, T-12, T-19, T-20, T-22   | read_ticket.test.ts; cli_start_ticket.test.ts                                                | verification.md, functional check AC-11                 | yes  |
| AC-12     | T-11, T-20, T-22, T-27        | read_ticket.test.ts; cli_start_ticket.test.ts; loop_start_ticket.test.ts                     | verification.md, functional check AC-12                 | yes  |
| AC-13     | T-11                          | read_ticket.test.ts                                                                          | verification.md, functional check AC-13                 | yes  |
| AC-14     | T-13                          | read_ticket.test.ts; cli_start_ticket.test.ts                                                | verification.md, functional check AC-14                 | yes  |
| AC-15     | T-11, T-20                    | cli_start_ticket.test.ts                                                                     | verification.md, functional check AC-15                 | yes  |
| AC-16     | T-11, T-18, T-20, T-22, T-27  | read_ticket.test.ts; cli_start_ticket.test.ts; loop_start_ticket.test.ts; beside.test.ts     | verification.md, functional check AC-16                 | yes  |
| AC-17     | T-11, T-20, T-22              | read_ticket.test.ts; cli_start_ticket.test.ts; loop_start_ticket.test.ts; beside.test.ts     | verification.md, functional check AC-17                 | yes  |
| AC-18     | T-11                          | read_ticket.test.ts                                                                          | verification.md, functional check AC-18                 | yes  |
| AC-19     | T-9                           | read_ticket.test.ts                                                                          | verification.md, functional check AC-19                 | yes  |
| AC-20     | T-9                           | read_ticket.test.ts                                                                          | verification.md, functional check AC-20                 | yes  |
| AC-21     | T-8, T-29                     | read_ticket.test.ts                                                                          | verification.md, functional check AC-21                 | yes  |
| AC-22     | T-10                          | read_ticket.test.ts                                                                          | verification.md, functional check AC-22                 | yes  |
| AC-23     | T-10                          | read_ticket.test.ts                                                                          | verification.md, functional check AC-23                 | yes  |
| AC-24     | T-18                          | beside.test.ts                                                                               | verification.md, functional check AC-24, by tests alone | yes  |
| AC-25     | T-11                          | read_ticket.test.ts                                                                          | verification.md, functional check AC-25                 | yes  |
| AC-26     | T-14, T-15, T-16, T-30        | describe.test.ts                                                                             | verification.md, functional check AC-26                 | yes  |
| AC-27     | T-16, T-17, T-28              | describe.test.ts; loop_start_ticket.test.ts                                                  | verification.md, functional check AC-27                 | yes  |
| AC-28     | T-16, T-17                    | describe.test.ts                                                                             | verification.md, functional check AC-28                 | yes  |
| AC-29     | T-16, T-31                    | describe.test.ts; cli_start_ticket.test.ts                                                   | verification.md, functional check AC-29                 | yes  |
| AC-30     | T-12, T-17, T-21, T-23, T-27  | describe.test.ts; cli_start_ticket.test.ts; loop_start_ticket.test.ts                        | verification.md, functional check AC-30                 | yes  |
| AC-31     | T-17, T-21, T-23              | describe.test.ts; cli_start_ticket.test.ts; loop_start_ticket.test.ts                        | verification.md, functional check AC-31                 | yes  |
| AC-32     | T-14                          | describe.test.ts                                                                             | verification.md, functional check AC-32                 | yes  |
| AC-33     | T-13                          | read_ticket.test.ts                                                                          | verification.md, functional check AC-33                 | yes  |
| AC-34     | T-24, T-29                    | ticket_standing.test.ts; hand_over_dialog.test.tsx; board_moves.test.ts; ticket_page.test.ts | verification.md, functional check AC-34                 | yes  |
| AC-35     | T-25                          | hand_over_dialog.test.tsx                                                                    | verification.md, functional check AC-35                 | yes  |
| AC-36     | T-25                          | hand_over_dialog.test.tsx                                                                    | verification.md, functional check AC-36                 | yes  |

AC-24 is met by its tests: a run in a new checkout is started by a person only, so an agent could not see it in the built program. A person who starts one with `--worktree door --ticket T-12` sees it.

The code against the decisions of architecture.md: D-1 and D-2 are `readingMessage` on both sides and the body that `signedReading` makes; D-3 is `startingOn` before `startRun`, and `ticketWords` in `run.started`; D-4 is the `switch` in `startingOn`; D-5 is `readinessOf`, called by both; D-6 is `MAX_DESCRIPTION_SHOWN`, `status --ticket` and `ticket` of `loop_status`; D-7 is `goalShown`; D-8 is a route that writes nothing.

## Deviations

- The lines of a ticket are quoted by `quotation` in `describe.ts`. The architecture and T-16 say `quoted` of `packages/shared`, which trims each line and would lose an indent.
- T-17 names `describeWholeTicket`. It is called `describeWordsRead`.
- A ticket's words have room of their own in the status. The architecture says that the status has 6,000 characters for all: with very long words, some of this repository's phases lost the end of their instructions. The longest status measured is now 6,772 characters.
- The run came back once from the code review: T-30 and T-31 were added, with three tests and two made exact.
- Review findings: R-1 (an ended run pointed to words it did not quote) is resolved by T-30, R-2 (the room of a ticket's words had no test) by a test, and R-3 (two sentences named a command that does not exist) by T-31.
- Security findings: SEC-1 (people's words reach an agent) is Medium, open, and in the threat model as a known hole. SEC-2 (`lilcaddie brief` shows a title as it shows every goal) is Low and open.
- The architecture's decisions were recorded in lilcaddie after its phase had ended, in the plan audit.
- The building, the review and the checks were all done by one agent. Nobody else has read the change.

## Verdict

pass: every criterion has a task, a test and a verification, and no Critical or Important finding of the review is open.
