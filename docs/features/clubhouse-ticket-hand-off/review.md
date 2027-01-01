# Ticket hand-off — code review

## Scope

The uncommitted changes of the branch `feature/clubhouse-ticket-hand-off` over 3065dcb: the server (`access/`, `record/`, `ticket/`), the engine (`forward/`, `engine/`, `project/beside.ts`), the command line, the MCP server, the page and the documents, read line by line against spec.md, plan.md and architecture.md. The built programs were also run against a real server on this machine. The reviewer is the agent that wrote the change: nobody else has read it.

This is the second visit. The first found R-1, R-2 and R-3; the changes made for them were read, and the built programs were run against the real server again.

## Findings

| ID  | Severity            | Where                                                                                                                   | Problem                                                                                                                              | Recommendation                                                                                                      |
| --- | ------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| R-1 | Important, resolved | `packages/core/src/engine/describe.ts`, `goalShown`                                                                     | The status of a run that has ended said its goal is "what ticket T-12 asks for, in the words quoted below", and quoted nothing below | Done: it now says that `lilcaddie status --ticket` gives the words. A test holds it, and the built program shows it |
| R-2 | Important, resolved | `packages/core/src/engine/describe.ts`, `withNotes`                                                                     | No test failed when the room a ticket's words have of their own in the status was taken away                                         | Done: a test of a status nearly full without them, seen to fail with that room taken away                           |
| R-3 | Minor, resolved     | `packages/core/src/engine/describe.ts`, `ticketLines`; `packages/core/src/forward/read_ticket.ts`, `refusedWithoutGoal` | At a terminal two sentences named a tool as a command that does not exist                                                            | Done: neither names a tool. Tests hold both                                                                         |

No finding is open.

## Verdict

approve: no Critical and no Important finding is open.
