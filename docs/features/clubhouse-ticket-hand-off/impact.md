# Handing a ticket to an agent — impact

`S/` is `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, `W/` is `apps/clubhouse-web/src/app/`, `C/` is `packages/core/src/`.

## Files and modules touched

| File or module                                                                | New, changed or removed | What depends on it                                                    |
| ----------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------- |
| `S/access/AccessRules.kt`                                                     | changed                 | Every request to the server                                           |
| `S/access/SignedMessage.kt`                                                   | changed (added to)      | Linking, sending, the check of a record's seal                        |
| `S/record/SenderProof.kt`                                                     | changed                 | `RecordRoutes.receive`                                                |
| `S/record/TicketReadingRoutes.kt`                                             | new                     | lilcaddie's reading of a ticket                                       |
| `S/ticket/TicketStore.kt`                                                     | changed (added to)      | The ticket pages, the arrival of records                              |
| `C/forward/messages.ts`, `C/forward/send.ts`                                  | changed                 | Linking and sending                                                   |
| `C/forward/read_ticket.ts`                                                    | new                     | `Engine`                                                              |
| `C/engine/named_ticket.ts`, `runs.ts`, `context.ts`, `status.ts`              | changed                 | The status, at the command line, in the tools and in the hooks        |
| `C/engine/describe.ts`, `C/engine/engine.ts`                                  | changed                 | The command line, the MCP server, the hooks                           |
| `C/project/beside.ts`                                                         | changed                 | `start --worktree`, `loop_start` with `worktree`                      |
| `apps/cli/src/commands/run.ts`, `project.ts`                                  | changed                 | People and agents at a terminal                                       |
| `apps/mcp/src/server.ts`                                                      | changed                 | Every harness: the inputs of `loop_status` and what `loop_start` says |
| `W/ticket_standing.ts`, `W/hand_over_dialog.tsx`                              | changed                 | The Board and the ticket's page and panel                             |
| The guide, its page, the threat model and the READMEs the investigation names | changed                 | Readers; `docs.test.ts` holds some sentences of the guide             |

## Behaviour that changes

- A person sees another command on "Hand to an agent", with nothing to fill in.
- `lilcaddie start <loop> --ticket T-12` without a goal is refused where the ticket cannot be read, an unlinked checkout included. Today it starts a run with the goal of the run before.
- `lilcaddie start --ticket T-12` with no loop and no goal starts `quick`, as with a goal. Today it is refused for want of a goal.
- With a goal and a key, a linked checkout asks the server before the run starts, which takes 5 seconds at most; where the ticket is not read, the run starts with a warning.
- The status of such a run is longer by the ticket's words, and shows fewer notes from memory for it.
- A linked checkout can read tickets. It could read nothing before.

## Risks

| Risk                                                                                       | Likelihood | Effect                                                                 | How it will be caught                                                                                                          |
| ------------------------------------------------------------------------------------------ | ---------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| R-1 A checkout is given a ticket of a project it has nothing to do with                    | low        | Private text leaks between projects                                    | Server tests against the database: another project, a repository taken out of the project, a revoked checkout (AC-2, AC-3)     |
| R-2 The words of a ticket steer an agent: skip a gate, run a person's command              | medium     | Work done wrongly; no approval can come of it, as those are a person's | Tests that every line is quoted and the sentence stands before it (AC-27, AC-28); the security phase; the threat model says so |
| R-3 A signature for one thing is taken for another                                         | low        | A record accepted, or a ticket read, that nobody meant                 | Tests that a message to send, to link and to read are each refused for the others (AC-6)                                       |
| R-4 Whether a ticket exists can be told from the answer                                    | low        | Keys are numbers, so the existence of others' tickets shows            | A test that compares the whole answers (AC-2)                                                                                  |
| R-5 A server that is slow, gone or older stops people from starting work                   | medium     | A start waits, or is refused                                           | Tests with a server that is silent, not Clubhouse, and gone; a goal always gets a run started (AC-16 to AC-20)                 |
| R-6 A text leaves the machine that a person did not choose to send                         | low        | The ticket's words in a record at `results`                            | A test with a marker in every text (AC-33)                                                                                     |
| R-7 A long ticket pushes what to do out of the status                                      | medium     | The agent does not see how to go on                                    | A test of the whole status with the longest excerpt, in the longest phase of the shipped feature flow (AC-26)                  |
| R-8 A caller of `startRun` with a key and no goal still takes over the goal of another run | low        | A run about something else                                             | Every way to start with a key goes through one method; tests at the command line, the tool and beside (AC-16)                  |

## Data and migrations

None in the database of the server or in lilcaddie's store. The payload of `run.started` gains a field, `ticketWords`, where a ticket was read. It is one-way in one sense: what was written to a ledger stays there. An older lilcaddie ignores the field.

## Rollback

Take the change back in both. An older lilcaddie starts runs with a key and a goal as before; an older server answers a reading as an address it does not have, which lilcaddie takes as not read. Runs that hold the words keep them, and nothing reads them.
