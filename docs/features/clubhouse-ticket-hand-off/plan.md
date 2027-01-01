# Handing a ticket to an agent — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-10, AC-18, AC-25, AC-32 and AC-33 say what must stay as it is; the tasks named beside them are those that could break it. No conflicts.
- spec.md against impact.md: R-1, R-3 and R-4 are covered by U-1, R-5 and R-8 by U-2 and U-3, R-2 and R-7 by T-16 and T-17, R-6 by T-13. No conflicts.
- research.md against investigation.md: OPT-1 is the form both sides hold. No conflicts.
- Unknowns carried forward: the time a server takes, bounded by AC-19; what an older server answers, covered by AC-20. How an agent takes the sentence of AC-27 cannot be shown by a test, and nothing is approved on the strength of it.
- Names: words, reading and may ask are used as spec.md uses them. The field that holds the words in the run's start is `ticketWords`.

- **R-2** of the code review needs no change to the code: a test now holds that a ticket's words take no room from the rest of the status. It was seen to fail with that room taken away.

## Approach

The server first, then lilcaddie's engine, which asks it, then the two programs that start runs, then the page and the documents. U-1, U-2 and U-4 can be built at the same time, since the form of a reading and its answer are fixed in architecture.md. U-3 needs U-2; U-5 describes what the others do.

## Work units

### U-1 The server gives a checkout the words of a ticket

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignedMessage.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SenderProof.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/TicketReadingRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketStore.kt`
Depends on: none

- [x] T-1 [AC-1] [AC-6] Add `readingMessage`, the form of what a checkout signs to read a ticket, with a type of its own (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignedMessage.kt`)
- [x] T-2 [AC-3] [AC-4] [AC-5] [AC-6] Add `SenderProof.proveReading`, which judges a reading by the checks `prove` makes of a sender, held in one place for both (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SenderProof.kt`)
- [x] T-3 [AC-1] [AC-2] [AC-10] Add `TicketStore.wordsFor`, which gives the title and description of a ticket whose project lists the repository of a checkout that is linked (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketStore.kt`)
- [x] T-4 [AC-1] [AC-2] [AC-8] [AC-9] Add the route `POST /api/ticket-readings`, which answers a proven reading (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/TicketReadingRoutes.kt`)
- [x] T-5 [AC-7] Count readings with a `SendLimit` by address first, by checkout once it is proven (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/TicketReadingRoutes.kt`)
- [x] T-6 [AC-1] Open the address to a caller without a sign-in, as the other two a checkout calls (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`)

### U-2 lilcaddie reads the ticket, keeps its words and shows them

Files: `packages/core/src/forward/messages.ts`, `packages/core/src/forward/send.ts`, `packages/core/src/forward/read_ticket.ts`, `packages/core/src/engine/named_ticket.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/runs.ts`, `packages/core/src/engine/status.ts`, `packages/core/src/engine/describe.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/project/beside.ts`, `packages/core/src/index.ts`
Depends on: none

- [x] T-7 [AC-1] [AC-6] Add `readingMessage`, the same form as the server's (`packages/core/src/forward/messages.ts`)
- [x] T-8 [AC-21] Give `readinessOf` to the reading of a ticket too, by exporting it (`packages/core/src/forward/send.ts`)
- [x] T-9 [AC-11] [AC-19] [AC-20] Add `readTicket`, which asks the linked server through `postToServer` within `SERVER_LIMIT_MS` (`packages/core/src/forward/read_ticket.ts`)
- [x] T-10 [AC-22] [AC-23] Clean the words before they are given on, with `withoutSecrets` and `UNSEEN` (`packages/core/src/forward/read_ticket.ts`)
- [x] T-11 [AC-12] [AC-13] [AC-15] [AC-16] [AC-17] [AC-18] [AC-25] Add `startingOn`, which turns a goal and a key into what a run is started with, or refuses (`packages/core/src/forward/read_ticket.ts`)
- [x] T-12 [AC-11] [AC-30] Give `startingOn` and `ticketInFull` to callers as methods of `Engine` (`packages/core/src/engine/engine.ts`)
- [x] T-13 [AC-14] [AC-33] Write the words into `run.started` as `ticketWords` where a start is given them (`packages/core/src/engine/runs.ts`, `packages/core/src/engine/context.ts`)
- [x] T-14 [AC-26] [AC-32] Read the words back with the key, in `namedTicket` (`packages/core/src/engine/named_ticket.ts`)
- [x] T-15 [AC-26] Hold the words in the view of a run's status (`packages/core/src/engine/status.ts`, `packages/core/src/engine/context.ts`)
- [x] T-16 [AC-26] [AC-27] [AC-28] [AC-29] Show the words of a live run's ticket in `describeStatus`, with `quoted` (`packages/core/src/engine/describe.ts`)
- [x] T-17 [AC-27] [AC-28] [AC-30] [AC-31] Add `describeWholeTicket`, which gives the whole of them under the same sentence (`packages/core/src/engine/describe.ts`)
- [x] T-18 [AC-24] [AC-16] Read the ticket as the checkout a run is started from, before a new checkout is made (`packages/core/src/project/beside.ts`)
- [x] T-19 [AC-11] Give the types callers need from the package (`packages/core/src/index.ts`)
- [x] T-30 [R-1] [AC-26] Say how to read the ticket's words in the goal of a run that has ended, whose status quotes none (`packages/core/src/engine/describe.ts`)
- [x] T-31 [R-3] [AC-29] Word the sentence on a long description, and the hint of a ticket that was not read, so that neither names a tool (`packages/core/src/engine/describe.ts`, `packages/core/src/forward/read_ticket.ts`)

### U-3 The command line and the tools

Files: `apps/cli/src/commands/run.ts`, `apps/cli/src/commands/project.ts`, `apps/mcp/src/server.ts`
Depends on: U-2

- [x] T-20 [AC-11] [AC-12] [AC-15] [AC-16] [AC-17] Start through `startingOn` in `start`, printing what was read, with no goal needed where a ticket is named (`apps/cli/src/commands/run.ts`)
- [x] T-21 [AC-30] [AC-31] Add `--ticket` to `status` (`apps/cli/src/commands/project.ts`)
- [x] T-22 [AC-11] [AC-12] [AC-16] [AC-17] Start through `startingOn` in `loop_start` (`apps/mcp/src/server.ts`)
- [x] T-23 [AC-30] [AC-31] Add `ticket` to the inputs of `loop_status` (`apps/mcp/src/server.ts`)

### U-4 The page

Files: `apps/clubhouse-web/src/app/ticket_standing.ts`, `apps/clubhouse-web/src/app/hand_over_dialog.tsx`
Depends on: none

- [x] T-24 [AC-34] Give the command without a goal in `commandToStartOn` (`apps/clubhouse-web/src/app/ticket_standing.ts`)
- [x] T-25 [AC-35] [AC-36] Say in the dialog what lilcaddie reads there, and what to add where it cannot (`apps/clubhouse-web/src/app/hand_over_dialog.tsx`)

### U-5 The documents

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `docs/THREAT_MODEL.md`, `apps/clubhouse-api/README.md`, `apps/clubhouse-web/README.md`, `packages/core/src/forward/README.md`, `packages/core/src/engine/README.md`
Depends on: U-1, U-2, U-3, U-4

- [x] T-26 [AC-1] [AC-7] Say in the server's README what a checkout may read (`apps/clubhouse-api/README.md`)
- [x] T-27 [AC-12] [AC-16] [AC-30] Say in the guide what `--ticket`, `loop_start`, `status` and `loop_status` do now (`docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`)
- [x] T-28 [AC-27] Say in the threat model that a ticket's words reach an agent and what that can do (`docs/THREAT_MODEL.md`)
- [x] T-29 [AC-21] [AC-34] Say it in the READMEs of the folders that changed (`apps/clubhouse-web/README.md`, `packages/core/src/forward/README.md`, `packages/core/src/engine/README.md`)
