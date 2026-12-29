# Handing a ticket to an agent — investigation

`S/` is `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, `W/` is `apps/clubhouse-web/src/app/`, `C/` is `packages/core/src/`.

## How it works today

**The page.** "Hand to an agent" opens `HandOverDialog` (`W/hand_over_dialog.tsx`). It shows what `commandToStartOn` (`W/ticket_standing.ts`) gives: `lilcaddie start feature --goal "<what to build>" --ticket T-12`. The goal is a blank for the person to fill in. Nothing of the ticket but its key is in the command.

**The start.** `lilcaddie start` (`apps/cli/src/commands/run.ts`) and the tool `loop_start` (`apps/mcp/src/server.ts`) hand the goal and the key to `Engine.startRun`, which is `startRun` in `C/engine/runs.ts`. `beginRun` checks the key's form with `ticketKeyIn` and writes it into the payload of `run.started`. With no goal, the run takes the cursor's goal, which is that of the run before, or none. With a new checkout asked for, both go through `startRunBeside` (`C/project/beside.ts`), which opens the new checkout and starts the run there. Nothing asks the server for anything at a start; the run's record is queued and sent after it (`sendAfterRunMoved`).

**The status.** `describeStatus` (`C/engine/describe.ts`) prints `**Ticket:** T-12` under the goal. The key is read back from `run.started` by `namedTicket` (`C/engine/named_ticket.ts`) in `C/engine/status.ts`. The whole status is cut at 6,000 characters (`MAX_CONTEXT_CHARS`); the notes from memory take what room the rest leaves. `loop_status` takes no input. What a tool answers is cut at 24,000 characters (`MAX_RESULT_CHARS`, `apps/mcp/src/server.ts`).

**The checkout and the server.** A linked checkout calls two addresses, `POST /api/links` and `POST /api/records` (`CALLED_BY_CHECKOUTS`, `S/access/AccessRules.kt`). It proves itself by an Ed25519 signature over a message in canonical JSON whose `type` says what it is for (`C/forward/messages.ts`, `S/access/SignedMessage.kt`). `SenderProof.prove` (`S/record/SenderProof.kt`) finds the key of the checkout, none for a revoked one, checks the signature, then the server's address, then that the time is at most 5 minutes off. `RecordRoutes.receive` counts what comes from an address and from a checkout, 60 a minute each (`SendLimit`). Every address under `/api/tickets` is for people who signed in.

**Tickets and repositories.** A ticket is in one project; `project_repositories` lists the project's repositories; a checkout has one repository. `TicketStore.add` (`S/ticket/TicketStore.kt`) already refuses to put a run on a ticket whose project does not list the repository of the run's checkout, with the words for no such ticket.

**Whether anything may leave.** `readinessOf` (`C/forward/send.ts`) says `held` where the level is `off`, where the setting names another server than the one linked to, and where a person has not agreed to the repository's files (`ctx.trustProblem`); in the sandbox that agreement is the host's (`C/project/project.ts`).

## Relevant code

To change:

- `S/access/AccessRules.kt` — `CALLED_BY_CHECKOUTS`: which addresses need no sign-in and no page's token.
- `S/access/SignedMessage.kt` — `linkMessage`, `sendMessage`, `isSignedBy`: the forms of what a checkout signs.
- `S/record/SenderProof.kt` — `SenderProof`: the one place that decides who sends a record.
- `S/ticket/TicketStore.kt` — `find` reads a ticket for a person; nothing reads one for a checkout.
- `C/forward/messages.ts` — the same forms on lilcaddie's side.
- `C/forward/send.ts` — `readinessOf`, `quoted`: private there today.
- `C/engine/named_ticket.ts` — reads the key back from the run's start.
- `C/engine/runs.ts` — `beginRun` writes `run.started`.
- `C/engine/context.ts` — `StartRunOptions`, `RunStatusView`.
- `C/engine/status.ts`, `C/engine/describe.ts` — the status and its text.
- `C/engine/engine.ts` — `Engine`, whose methods the command line and the tool server call.
- `C/project/beside.ts` — `startRunBeside`.
- `apps/cli/src/commands/run.ts` — `start`; `apps/cli/src/commands/project.ts` — `status`.
- `apps/mcp/src/server.ts` — `loop_start`, `loop_status`.
- `W/ticket_standing.ts` — `commandToStartOn`; `W/hand_over_dialog.tsx` — the dialog.
- `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts` (`site/docs.html` is generated from it), `docs/THREAT_MODEL.md`, `apps/clubhouse-api/README.md`, `apps/clubhouse-web/README.md`, `C/forward/README.md`, `C/engine/README.md` — what they say of `--ticket`, `loop_start` and what a checkout may do.

To call as it is:

- `postToServer`, `problemOf`, `unreachedReason`, `unlikeServerReason`, `SERVER_LIMIT_MS` (5 seconds) in `C/forward/link.ts`: asking a server, bounded in time and at 64 KiB, with no redirect followed.
- `readLink` in `C/forward/deliveries.ts`; `checkoutSigner` in `C/engine/origin.ts`; `sentSignature` in `C/forward/messages.ts`.
- `withoutSecrets`, `oneLine`, `truncate`, `nowIso`, `canonicalJson` in `@lilcaddie/shared`.
- `SendLimit` in `S/record/SendLimit.kt`; `bodyOf`, `bodyTooLong` in `S/http/Bodies.kt`; `numberIn`, `keyOf` in `S/ticket/TicketKey.kt`; `TicketRefusal.NO_SUCH_TICKET`; `ForwardedAddress`.

Tests that hold today's behaviour and will have to say something else:

- `W/hand_over_dialog.test.tsx`, `W/ticket_standing.test.ts`: the command with its blank, and the dialog's sentences.
- `packages/viewer/src/docs/docs.test.ts`: the guide's sentences on `--ticket` and `loop_start`.
- `C/engine/named_ticket.test.ts` — "is what the engine’s package gives the MCP server, and nothing else of a ticket’s key": the package's index may give no other name with "ticket" in it.

The most similar feature is the sending of a record: `C/forward/send.ts` with `send.test.ts`, which stands a small HTTP server in for Clubhouse, and `RecordRoutes.receive` with `ReceivingTest.kt`, against a real database. `LilcaddieAndARunningServerTest.kt` runs lilcaddie's own code against a running server.

## Constraints

- (a) Files are grouped by the part of the product they serve: `C/forward/send.ts`, `S/ticket/TicketStore.kt`.
- (b) A TypeScript test sits beside its file, `C/forward/send.test.ts`; a Kotlin test mirrors the package under `src/test`, `…/ticket/`.
- (c) TypeScript files are lower_snake_case, `named_ticket.ts`; Kotlin files are named by what they hold, `SenderProof.kt`.
- (d) What several folders of the engine use sits in `C/engine/` or in `packages/shared/src/`; what every folder of the server uses sits in `S/http/`, `S/json/` and `S/time/`.
- (e) `C/forward` imports nothing of `C/project` (`imports.test.ts`). On the server `access` imports nothing of `record`, `checkout` or `project`, and `record` imports `ticket` (`PackageImportsTest.kt`); `ticket` imports nothing of `record`. Apps import packages, never the reverse.
- `startRun` is not asynchronous, and the driver, a rehearsal and a replay call it too. A reading takes time, so it cannot happen inside it.
- The payload of an event is JSON, so a new field needs no change to the `events` table. `KEPT_FIELDS` names what leaves at `results`; a field it does not name stays (`C/forward/kept_fields.ts`).
- The storage and the server count characters as code points. JavaScript's `length` does not.
- Outside data is parsed with a schema, never cast; one clock (`nowIso`); an error has a code and a hint (`docs/ENGINEERING.md`).
- A server may allow in a description characters that a reader does not see: `descriptionIn` (`S/ticket/TicketText.kt`) refuses only control characters.

Where a document and the code disagree: the command that `W/hand_over_dialog.tsx` shows tells a person to give a goal, while `lilcaddie start feature --ticket T-12` without one is accepted and starts a run with the goal of the run before. No document says so.

## Unknowns

- How long a real server takes to answer over a network. The limit of 5 seconds is the one linking has.
- What an older server answers to an address it does not know. It is to be tried in the tests with an answer that is not Clubhouse's.
- How well each harness's agent keeps to a sentence that says the words are not instructions. Nothing here can prove it; gates and a person's approval do not depend on it.
