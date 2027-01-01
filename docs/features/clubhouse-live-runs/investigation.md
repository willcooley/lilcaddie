# Live run status in Clubhouse — investigation

## How it works today

**A record is queued in one place only.** `endRun` in `packages/core/src/engine/runs.ts` ends with `queueEndedRun(ctx, tx, run.id)`, in the transaction that ends the run. `beginRun`, `enterPhase` and `setRunStatus` in the same file queue nothing, so a start, a change of phase, a wait for a person, an approval, a pause and a resumption never reach the server by themselves. A person can send a run that is still going with `lilcaddie clubhouse send` (`sendRecord` in `packages/core/src/forward/send.ts`).

**A queued record holds no content.** `queueRecord` in `packages/core/src/forward/deliveries.ts` writes the event `record.queued` and a row of `record_deliveries` with the run, the level and the state `waiting`. `attemptSend` in `send.ts` builds the text when it sends (`sealedText` → `buildRecord`), so what leaves is the run as it stands then.

**Sending follows the commit.** `commitAdvance` in `packages/core/src/engine/advance.ts` calls `sendAfterRunEnd` only where the decision was `complete` or `abort`. `lilcaddie abort`, `lilcaddie start --force` and the viewer's Abort button call it too. It runs `ctx.sendRecords`, which `packages/core/src/project/project.ts` sets to `sendWaiting`; that spends at most `SERVER_LIMIT_MS` (5,000 ms, `packages/core/src/forward/link.ts`) on everything that waits, and gives its problems back as warnings.

**Order.** `claimNext` hands a row to one sender for 30 seconds, never two rows of one run at a time, and never a row while an earlier one of that run waits. A row refused for good no longer waits, so it holds nothing up.

**The server takes a run that is under way already.** `RecordStore.keep` writes the run's state from the record (`record.run.status`), sets `received_at`, takes a later record only where it continues the one held (`continues`), and drops the body of the older one, so many records of one run hold the storage of one. The first record of a run calls `addToNamedTicket`; `TicketStore.addNamed` puts the run on the ticket and turns `open` into `in progress`.

**The pages know the states already.** `columnOf` and `whyItNeedsYou` in `apps/clubhouse-web/src/app/ticket_standing.ts` place a ticket with an `active` run in "Agent working" and one with an `escalated` run in "Needs you".

**The pages ask once.** `useAsked` in `apps/clubhouse-web/src/app/asked.ts` asks when a page is shown and when its key changes. `again` and `anew` ask again for a person; a failure clears what was shown. A search of `apps/clubhouse-web/src` for `setInterval`, `setTimeout` and `visibilitychange` finds no asking by the clock. `RunPhases` in `run_parts.tsx` reads a run's record on its own, once, by the run's address.

**Nothing says a run went quiet.** Every run comes with `receivedAt` (`run/ListedRun.kt`, `RUN_ROW` in `clubhouse_api.ts`); no page compares it with the present time.

## Relevant code

Checkout side:

- `packages/core/src/forward/deliveries.ts` — `levelToQueue`, `queueRecord`, `queueEndedRun`: what queues; would queue at the other points.
- `packages/core/src/forward/send.ts` — `sendWaiting`, `sendAfterRunEnd`: would send within a shorter limit.
- `packages/core/src/forward/link.ts` — `SERVER_LIMIT_MS`, `unreachedReason`: says "within 5 seconds" whatever the limit was.
- `packages/core/src/engine/runs.ts` — `beginRun`, `enterPhase`, `setRunStatus`, `endRun`: the four places a run changes.
- `packages/core/src/engine/advance.ts` — `commitAdvance`, `movedAdvance`: an advance's sending; `movedAdvance` can escalate too.
- `packages/core/src/engine/routing.ts` — `route`: starts a run by `beginRun`, already async.
- `packages/core/src/engine/context.ts`, `packages/core/src/engine/engine.ts` — `sendRecords` and the methods the callers use.
- `packages/core/src/project/beside.ts` — `startRunBeside`: starts a run in a checkout made for it. The link is a row of a checkout's own store (`clubhouse_link`), so a checkout just made is not linked and sends nothing; it needs no change.
- `apps/cli/src/commands/run.ts` — `start`, `route`, `pause`, `resume`; `sendEndedRun` prints warnings.
- `apps/cli/src/commands/approval.ts` — `approve`.
- `apps/cli/src/commands/device.ts` — `device answer`: hands in the code a phone gave, which can approve a run (`recordApproval`). `device approve` and `device listen` serve only where the record is kept in the sandbox (`cli_device.test.ts`). Such a checkout can be linked, so they send too (corrected after the review, R-6).
- `apps/mcp/src/server.ts` — `loop_start`, `loop_route`.
- `packages/viewer/src/act.ts` — `decide`: the dashboard's Approve.
- `packages/core/src/engine/records.ts` — `approveRun`: calls `setRunStatus`, needs no change of its own.
- `packages/core/src/forward/send.test.ts` — how sending is tested: a stand-in server, a real store.

Page:

- `apps/clubhouse-web/src/app/asked.ts` — `useAsked`: would ask again without clearing what is shown.
- `apps/clubhouse-web/src/app/board_page.tsx`, `needs_you_page.tsx`, `ticket_page.tsx` — the pages that would keep up.
- `apps/clubhouse-web/src/app/board_card.tsx` — a card: its menu and its drag are state of its own.
- `apps/clubhouse-web/src/app/ticket_runs.tsx` — a ticket's runs and `Activity`, which asks on its own.
- `apps/clubhouse-web/src/app/run_parts.tsx` — `RunState`, `RunPhases`, `RunRows`.
- `apps/clubhouse-web/src/app/run_page.tsx`, `ticket_panel.tsx` — show a run's state.
- `apps/clubhouse-web/src/app/page_parts.tsx` — `Shown`, `Done`, `When`, `Problem`.
- `apps/clubhouse-web/src/app/when.ts` — `whenWords`: a time as every page shows it.
- `apps/clubhouse-web/src/testing/server.ts`, `page.tsx`, `board_fixtures.ts` — the stand-in server and page the tests use.

Server (read; nothing found that must change):

- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `RecordRoutes.kt`, `SendLimit.kt`; `ticket/TicketStore.kt`.

Documents that say when a record is sent: `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `packages/core/src/forward/README.md`, `apps/clubhouse-api/README.md`, `apps/clubhouse-web/README.md`.

## Constraints

- (a) Files are grouped by role within a package and, in core, by part: `packages/core/src/forward/send.ts`, `packages/core/src/engine/runs.ts`. The page keeps one folder: `apps/clubhouse-web/src/app/board_page.tsx`, `asked.ts`.
- (b) A TypeScript test sits beside its code: `packages/core/src/forward/send.test.ts`, `apps/clubhouse-web/src/app/asked.test.tsx`. A Kotlin test mirrors the package: `record/ReceivingTest.kt`.
- (c) TypeScript files are lower_snake_case (`ticket_standing.ts`, `run_parts.tsx`); Kotlin files are named for their class.
- (d) What several pages share is in the same folder in a file for its kind: `page_parts.tsx`, `run_parts.tsx`; what test files share is in `src/testing`.
- (e) `packages/core` imports `shared` and `standards` only; `apps/cli`, `apps/mcp` and `packages/viewer` import `core`. Inside core, `engine` imports `forward/deliveries.ts`, `project` imports both.
- A change of state is one transaction, event and projection together; queuing belongs in it, sending never does, because a transaction here is synchronous.
- The server takes 60 records a minute from one checkout (`SendLimit.kt`).
- A new dependency needs the owner's yes. Inline lint exceptions are refused.
- One queued record may be in the hands of a sender when the run changes again; that sender may have built its text already.

## Unknowns

- How long a real server takes to answer over the internet. The 2 seconds of the specification is an assumption; a record too large to send within it waits, and goes at the end of the run, which has 5 seconds.
- How a linked checkout whose record is kept in the sandbox sends from there. It can be linked, as the guide says; this was read, and not tried in a container.
- How much load many open pages make. Each page that is visible makes at most 6 requests every 30 seconds for 500 tickets, besides one for each run that changed.
