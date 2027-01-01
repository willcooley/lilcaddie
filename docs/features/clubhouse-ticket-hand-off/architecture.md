# Handing a ticket to an agent — architecture

## Approach

lilcaddie asks for the ticket before it starts the run, in the way it already sends a record: a signed message to the server a person linked, within a limit of time, only where anything may leave at all. The server judges the caller with the checks it makes of a sender, and gives a title and a description or the words for no such ticket. What was read is part of the run's start, so it is in the ledger once and every session reads it from there. The status quotes it.

## Components

- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignedMessage.kt` — `readingMessage`: the form of the message. Changed.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt` — opens the address to callers without a sign-in. Changed.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SenderProof.kt` — judges who sends a record and who reads a ticket, by the same checks. Changed.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/TicketReadingRoutes.kt` — answers a reading. New.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketStore.kt` — `wordsFor`: the words of a ticket of the checkout. Changed.
- `packages/core/src/forward/messages.ts` — `readingMessage`. Changed.
- `packages/core/src/forward/send.ts` — `readinessOf` is exported. Changed.
- `packages/core/src/forward/read_ticket.ts` — asks for a ticket and says what a run is started with. New.
- `packages/core/src/engine/named_ticket.ts`, `runs.ts`, `context.ts`, `status.ts`, `describe.ts`, `engine.ts` — keep the words with the run's start and show them. Changed. `namedTicket` gives the key and the words where it gave the key; its one caller is `readStatus`.
- `packages/core/src/project/beside.ts` — reads as the checkout it starts from. Changed. It accepts what it accepted, and refuses one thing more: a key without a goal where the ticket cannot be read.
- `apps/cli/src/commands/run.ts`, `project.ts`, `apps/mcp/src/server.ts` — start through the engine's `startingOn`; show the whole ticket. Changed.
- `apps/clubhouse-web/src/app/ticket_standing.ts`, `hand_over_dialog.tsx` — the command and what is said of it. Changed.

## File placement

- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/TicketReadingRoutes.kt` — used by: the `record` package only, which holds the proof and the limit it needs and may import `ticket`, as `ticket` may not import `record`. Kind: source. Role: routes. Copies: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`, beside it.
- `packages/core/src/forward/read_ticket.ts` — used by: `engine.ts`, as the other files of `forward` are. Kind: source. Role: what a checkout asks the server. Copies: `packages/core/src/forward/link.ts`, beside it.

## Data flow

1. A person runs `lilcaddie start feature --ticket T-12`, or an agent calls `loop_start`. `ticketKeyIn` checks the key's form.
2. `startingOn` looks for the link. None: with a goal, the run is started as today; without, it is refused.
3. `readinessOf` says whether anything may leave. If not, nothing is sent, and step 9 follows as for a ticket that was not read.
4. `readTicket` signs `{type: "lilcaddie.ticket/1", server, checkout, ticket, time}` in canonical JSON and posts `{message, signature}` to `/api/ticket-readings`, within 5 seconds and following no redirect.
5. The server counts the request by the address it comes from, 60 a minute, and reads at most 4 KiB of body. `TicketReadingRoutes` checks the form of the body and of the key.
6. `SenderProof.proveReading` is the one place that decides who asks: the checkout is linked and not revoked, the signature is its own over exactly that message, the server is this one, the time is at most 5 minutes off. A proven checkout is counted by itself, 60 a minute.
7. `TicketStore.wordsFor` is the one place that decides whether this checkout may have this ticket, in one query that joins the ticket's project, its repositories and the checkout. It reads one row, whose description the storage holds to 10,000 characters. No row: 404 in the words for no such ticket. It writes nothing.
8. The answer is `{key, title, description}`. `postToServer` reads at most 64 KiB of it. A schema in `read_ticket.ts` is the one place that checks it: the key asked for, a title of 1 to 200 characters, a description of at most 10,000, both counted as code points. Then the words are cleaned: line breaks made one kind, what a reader would not see taken out, secrets replaced. A title of which nothing is left is no title.
9. `startingOn` gives back the goal, the key, the words and what to tell the person, or refuses. Then `startRun` starts the run in one transaction, with `ticketWords` in the payload of `run.started`.
10. `readStatus` reads the words back through a schema. `describeStatus` shows the first 1,000 characters, every line through `quoted`, after one sentence that says whose words they are.

The largest answer to a reading is a title of 200 and a description of 10,000 characters, at most 4 bytes each before JSON writes it: below 64 KiB, since a ticket is made by a body of at most 64 KiB. Two starts at once in one checkout each read, and one is refused by `startRun` as today. A ticket changed while it is read is read before or after the change, never in between: it is one row.

## Decisions

- **D-1** Use OPT-1, one more signed message of the form the repository has. Why: both sides hold it, and its own type keeps it from passing as another. Reversible: yes, a later type can be added beside it.
- **D-2** Ask with a POST that carries the signed message in its body, as linking does. Why: nothing of it is in an address that a proxy may log, and the key asked for is under the signature. Reversible: yes.
- **D-3** Read before the run is started, and keep the words in the run's start. Why: the goal is known then, the ledger holds what the agent was given, and a later session needs no server. Reversible: yes for later runs; what is in a ledger stays.
- **D-4** Without a goal, refuse where the ticket is not read; with one, start and warn. Why: a run with the goal of another run is worse than none, and a server that is gone must not stop work a person can describe. Reversible: yes.
- **D-5** Need for a reading what sending a record needs. Why: one rule for what leaves, which a person already knows. Reversible: yes.
- **D-6** Show 1,000 characters of the description in the status and the rest on request, by an input of `loop_status` and an option of `status`. Why: the status has 6,000 characters for all; an input costs less than one more tool. Reversible: yes.
- **D-7** Where the goal is the ticket's title, the status says so in place of repeating it. Why: a title is a ticket's word, and an unquoted line would show it as lilcaddie's own. Reversible: yes.
- **D-8** Do not record readings in the server's record of use. Why: it holds changes and not what anybody read, and a kind of its own would need a migration. Reversible: yes.

## Alternatives rejected

- OPT-2, `http-message-signatures`: rejected because the Kotlin server would need its own reader of that form, for a second way to say what the first says.
- OPT-3, `http-signature`: rejected because it follows the draft that the standard replaced, and was last released in 2023.
- Putting the title and description into the copied command: the owner did not choose it; no quoting is safe in every shell.
- One more tool for the whole ticket: rejected because every tool's description is read by every agent in every session.
