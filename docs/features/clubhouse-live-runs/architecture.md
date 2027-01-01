# Live run status in Clubhouse — architecture

## Approach

A run's record is queued in the transaction that changes the run, wherever it changes, and sent after the commit by whoever made the change, for at most 2 seconds. Because a queued record holds no content, one waiting record stands for every change since it was queued. The server stays as it is. The pages ask again by themselves through the hook they ask with today, with a second way of asking that keeps what is shown.

## Components

- `packages/core/src/forward/deliveries.ts` — `queueRun`: one waiting record per run at a level. Changed; replaces `queueEndedRun`, which took the same arguments and gave nothing back.
- `packages/core/src/forward/link.ts` — `unreachedReason` takes the limit. Changed.
- `packages/core/src/forward/send.ts` — `sendWaiting` takes a limit; `sendAfterRunMoved` beside `sendAfterRunEnd`. Changed. Without a limit `sendWaiting` does as before.
- `packages/core/src/engine/runs.ts` — queues in `enterPhase`, `setRunStatus`, `endRun`. Changed.
- `packages/core/src/engine/advance.ts`, `packages/core/src/engine/routing.ts` — send after what they commit. Changed.
- `packages/core/src/engine/context.ts`, `packages/core/src/engine/engine.ts` — carry the limit and the new method. Changed.
- `apps/cli/src/commands/run.ts`, `apps/cli/src/commands/approval.ts`, `apps/cli/src/commands/device.ts`, `apps/mcp/src/server.ts`, `packages/viewer/src/act.ts` — send after a change that is synchronous in the engine. Changed.
- `apps/clubhouse-web/src/app/asked.ts` — `refresh`, `behindSince`, `askedAt`. Changed; what it gave before stays as it was.
- `apps/clubhouse-web/src/app/keep_up.ts` — has a page ask again every 30 seconds. New.
- `apps/clubhouse-web/src/app/server_clock.ts` — the time at the server. New.
- `apps/clubhouse-web/src/app/clubhouse_api.ts` — tells it the time each answer gives. Changed.
- `apps/clubhouse-web/src/app/page_parts.tsx` — `NotUpToDate`. Changed.
- `apps/clubhouse-web/src/app/ticket_standing.ts` — `isNotHeardFrom`. Changed.
- `apps/clubhouse-web/src/app/run_parts.tsx` — `RunState`, `RunPhases`, `RunRows`. Changed.
- `apps/clubhouse-web/src/app/board_card.tsx`, `board_keys.ts`, `board_page.tsx`, `needs_you_page.tsx`, `ticket_page.tsx`, `ticket_runs.tsx`, `ticket_panel.tsx`, `run_page.tsx` — use them. Changed.
- `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `packages/core/src/forward/README.md`, `apps/clubhouse-api/README.md`, `apps/clubhouse-web/README.md` — say it. Changed.

## File placement

- `apps/clubhouse-web/src/app/keep_up.ts` — used by: pages of `src/app` only. Kind: source. Role: a hook several pages share. Copies: `apps/clubhouse-web/src/app/asked.ts`, beside it.

## Data flow

A change of a run, in the checkout:

1. An agent or a person changes a run. The engine opens one transaction, writes the event and the run's row, and calls `queueRun`.
2. `queueRun` reads the link and the level in the same transaction. Not linked, `off` or a broken setting: nothing is queued. A record of the run that waits at that level and is in no sender's hands: nothing more is queued. Otherwise it queues one. The transaction makes the reading and the writing one step; a sender takes a row by `claimNext`, in a transaction of its own, so a row is either still free, and its text will be built after this commit, or taken, and another is queued behind it.
3. After the commit the caller sends: `sendAfterRunMoved`, 2 seconds for all that waits; `sendAfterRunEnd`, 5 seconds. `readinessOf` decides whether anything may leave: link, trust and level, as today. The loop takes one row at a time and stops at the limit or when nothing waits. A record is at most 32 MiB and 20,000 events, as today.
4. The server's answer is parsed by `readRecordAnswer`, as today. What went wrong is a warning beside the outcome, never instead of it.

A record, at the server: as today. `checkRecord` checks it, the sender's signature says which checkout may write, `RecordStore.keep` holds the checkout's row locked while it compares and writes.

A page that keeps up:

1. `useKeepUp` sets a timer for 30 seconds after the page last asked. Hidden or held, it sets none; when the page becomes visible or is let go, it asks at once where the 30 seconds have passed.
2. `refresh` asks as the page's first asking does. The answer is parsed by the zod schemas of `clubhouse_api.ts`, and the server decides what this caller sees. The Board and Needs you read at most 5 pages of 100 tickets.
3. An answer that comes while the page is held, or after the person changed something, is dropped. Otherwise it replaces what is shown; a failure leaves it and sets `behindSince` to when the last answer came.
4. A card whose run has a later `receivedAt` reads that run's record again; at most 24 cards do.

## Decisions

- **D-1** Use OPT-1: ask again every 30 seconds with `useAsked`. Why: no dependency, one place that asks. Reversible: yes.
- **D-2** Queue in the transaction at every change, one waiting record per run and level. Why: a change cannot be committed and forgotten, and a server that is away costs one row and not one per change. Reversible: yes.
- **D-3** Send in the process that made the change, after its commit, within 2 seconds for a run that goes on. Why: lilcaddie has no process of its own that stays. Reversible: yes.
- **D-4** The page works out "not heard from" from the state and `receivedAt`. The time it compares with is the server's, from the `Date` header of its answers (`server_clock.ts`), as the dashboard takes the time from its own server. Why: `receivedAt` is the server's time too, page code may not read the clock (D9), and the body of the server's answers stays as it is. Reversible: yes. Recorded first without saying whose clock.
- **D-5** For an approval from a phone, `lilcaddie device answer` sends, which hands in the phone's code. The page that `device approve` and `device listen` serve sends too, and so does the driver once it has started a run. Why: both work with a record kept in the sandbox, and such a checkout can be linked. Reversible: yes. Corrected after the review (R-6): it said that a checkout in the sandbox is not linked.
- **D-6** A record sent for a run under way holds what one sent at its end holds, at the level chosen. Why: the person's choice of a level goes on meaning one thing. Every run in a linked checkout is sent today when it ends, however it ends, so no run and no field leaves that did not. Reversible: the design, yes; a record once sent cannot be taken back, as today.

## Alternatives rejected

- OPT-2, `@tanstack/react-query`: a second way to ask beside `useAsked`, or every page rewritten, for one timer.
- OPT-3, `swr`: the same.
- OPT-4, server-sent events: a held connection for every open page, and at most 6 to a browser without HTTP/2, for a gain of seconds nobody asked for.
- A record for every change, queued one by one: a server away for a day would be sent the same run many times over.
- Sending without waiting for the answer: the process of a command ends, and with it the request.
