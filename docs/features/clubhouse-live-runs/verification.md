# Live run status in Clubhouse — verification

## Functional checks

Done on 2026-12-29 after the last change to the code, in two ways:

- **AC-1 to AC-19, what a checkout does.** By the tests of the engine, which run a real store and a real HTTP server that stands in for Clubhouse. They were run again in this phase: `send_live.test.ts`, 23 of 23. **Not tried:** a checkout that sends by itself to a running Clubhouse server. For that a person has to type `lilcaddie trust`, `lilcaddie clubhouse link` and `lilcaddie clubhouse level`; an agent may not.
- **AC-20 to AC-38, what the server and the pages do.** With the built server and page on `localhost`, a scratch PostgreSQL and headless Chrome 160. The records were made and signed by the building blocks of `packages/core/scripts/made_records.mjs`, with a throwaway key.

| Criterion | What I did                                                                                          | What happened                                                                                                                                                                                 | Result |
| --------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-1      | Ran `send_live.test.ts`: a run is started, by itself and by a route                                 | The stand-in server got its record both times                                                                                                                                                 | pass   |
| AC-2      | Ran `send_live.test.ts`: a run enters its second phase                                              | One more record, with two phases                                                                                                                                                              | pass   |
| AC-3      | Ran `send_live.test.ts`: a run comes to wait, by its gate and because its files kept changing       | A record with the state "escalated"                                                                                                                                                           | pass   |
| AC-4      | Ran `send_live.test.ts`: a waiting run is approved                                                  | A record with the state "active"                                                                                                                                                              | pass   |
| AC-5      | Ran `send_live.test.ts`: a run is paused                                                            | A record with the state "paused"                                                                                                                                                              | pass   |
| AC-6      | Ran `send_live.test.ts`: a paused run is resumed                                                    | A record with the state "active"                                                                                                                                                              | pass   |
| AC-7      | Ran in `send.test.ts` "happens when a run ends, without being asked"                                | The stand-in server got its record                                                                                                                                                            | pass   |
| AC-8      | Ran `send_live.test.ts`: a phase is judged and the run stays in it                                  | Nothing was sent                                                                                                                                                                              | pass   |
| AC-9      | Ran `send_live.test.ts`: a record at the level "results" is compared with the preview of that level | The same fields, and no goal                                                                                                                                                                  | pass   |
| AC-10     | Ran `send_live.test.ts`: start, wait, approval and pause where the checkout is not linked           | No record queued                                                                                                                                                                              | pass   |
| AC-11     | Ran `send_live.test.ts`: the same at the level `off`                                                | No record queued                                                                                                                                                                              | pass   |
| AC-12     | Ran `send_live.test.ts`: a start where a person has not agreed to the settings                      | Nothing sent, one record waits                                                                                                                                                                | pass   |
| AC-13     | Ran `send_live.test.ts`: a change of phase where the server never answers                           | The run was in its next phase and active                                                                                                                                                      | pass   |
| AC-14     | Ran the test of that case five times, with its set-up in the time measured                          | Middle 2.250 s, lowest 2.236 s, highest 2.269 s, of which about 0.2 s is the set-up. The record says "did not answer within 2 seconds". The test itself allows up to 4 s                      | pass   |
| AC-15     | Ran `send_live.test.ts`: several changes while the server is busy                                   | One waiting record of the run                                                                                                                                                                 | pass   |
| AC-16     | Ran `send_live.test.ts`: the server is back after several changes                                   | The record received holds the run as it stood then                                                                                                                                            | pass   |
| AC-17     | Ran `send_live.test.ts`: a run changes while its record is on its way                               | A second record followed, with the change                                                                                                                                                     | pass   |
| AC-18     | Ran `send_live.test.ts`: the server refuses a record for good, then the run changes                 | The next record was sent                                                                                                                                                                      | pass   |
| AC-19     | Ran `send_live.test.ts`: a change of phase with a busy server, and one with a server that refuses   | The answer of the change says that one record waits, and why; or that it was refused, and why                                                                                                 | pass   |
| AC-20     | Sent the first record of `r_till`, which names T-1, to the running server                           | T-1 names the run                                                                                                                                                                             | pass   |
| AC-21     | Asked for T-1 after that                                                                            | Its state was "in progress"                                                                                                                                                                   | pass   |
| AC-22     | Sent a later record of the same run, now waiting for a person                                       | The Board showed it as "waiting for a person"                                                                                                                                                 | pass   |
| AC-23     | Opened the Board with that run under way                                                            | Its card was in "Agent working"                                                                                                                                                               | pass   |
| AC-24     | Opened Needs you after the run came to wait                                                         | T-1 was listed with "Its run is waiting for a person."                                                                                                                                        | pass   |
| AC-25     | Left the Board open, and a ticket being edited                                                      | One `GET /api/tickets` or `GET /api/tickets/T-2` after 30 s                                                                                                                                   | pass   |
| AC-26     | Sent a record while the Board was open                                                              | The card changed column after 29.5 s; a mark left in the page before was still there, so it was not loaded again                                                                              | pass   |
| AC-27     | Told the Board that it was hidden, for 65 s                                                         | It asked for nothing. That it was hidden was made up in the page: `document.visibilityState` was replaced and the event sent                                                                  | pass   |
| AC-28     | Told it that it was shown again                                                                     | It asked for the tickets within 0.7 s                                                                                                                                                         | pass   |
| AC-29     | Refused every request of the Board, Needs you and a ticket                                          | Each went on showing what it showed                                                                                                                                                           | pass   |
| AC-30     | The same                                                                                            | After 29 s each said "This page could not be brought up to date. It shows how things stood at …, and goes on trying." in a region with the role `status`. It went once a request was answered | pass   |
| AC-31     | Put the focus on the key of a card, then sent the record that moves the card                        | The focus was still in the card                                                                                                                                                               | pass   |
| AC-32     | Typed a description on a ticket and did not save it, for 34 s                                       | The page asked, and the text and the focus stayed                                                                                                                                             | pass   |
| AC-33     | Opened the dialog of "Hand to an agent" and sent a record that moves another card; waited 34 s      | The card stayed; it moved 0.1 s after the dialog was closed. A card being dragged was not tried here: `live_pages.test.ts`, run in this phase, holds it                                       | pass   |
| AC-34     | Set the time a run was received back by 5 hours in the database                                     | "Not heard from since" with the time, on the Board, on the ticket and on the page of the run. Needs you lists no run under way                                                                | pass   |
| AC-35     | The same for a completed and a paused run; a waiting one by `run_parts.test.tsx`, run in this phase | Neither said it: the completed one on the Board, the paused one on the Board and on its own page                                                                                              | pass   |
| AC-36     | Asked for a run under way with the administrator's key                                              | Status 200                                                                                                                                                                                    | pass   |
| AC-37     | Asked for it with an account that is in no project, and for a run that does not exist               | Status 404 for both, with the same words                                                                                                                                                      | pass   |
| AC-38     | Sent a record of 20,001 events, and one of 33 MiB                                                   | Status 413 for both, naming the limit. The record held before was the same after                                                                                                              | pass   |

Also not tried: a real phone, the sandbox container, a screen reader, a browser other than Chrome.

## Visual checks

19 pictures, each opened and looked at, held to the rules of `lilcaddie-visual-review`. **fail**: one Important finding, V-1, which is older than this change and in a part it does not touch.

- `screenshots/board-1280.png` — The Board with runs under way, completed and none, and a title of 199 characters.
- `screenshots/board-768.png` — The same, 768 wide.
- `screenshots/board-200pc.png` — The same at 200%.
- `screenshots/board-loading-1280.png` — The Board while it is asked for.
- `screenshots/board-loading-320.png` — The same, 320 wide.
- `screenshots/board-empty-1280.png` — The Board with no ticket.
- `screenshots/board-empty-320.png` — The same, 320 wide.
- `screenshots/board-accepted-1280.png` — The Board after a ticket was accepted by the keyboard: it is in Done.
- `screenshots/board-behind-dark-1280.png` — The Board that could not be brought up to date, dark scheme.
- `screenshots/board-behind-320.png` — The same, 320 wide, light scheme.
- `screenshots/board-focus-new-ticket-1280.png` — "New ticket" with the focus of the keyboard.
- `screenshots/needs-you-focus-1280.png` — Needs you, with the focus on its entry in the navigation.
- `screenshots/needs-you-320.png` — Needs you, 320 wide.
- `screenshots/needs-you-behind-1280.png` — Needs you that could not be brought up to date.
- `screenshots/ticket-not-heard-from-1280.png` — A ticket whose run is not heard from.
- `screenshots/ticket-not-heard-from-320.png` — The same, 320 wide, at its table of runs.
- `screenshots/ticket-behind-1280.png` — A ticket that could not be brought up to date.
- `screenshots/ticket-behind-320.png` — The same, 320 wide, scrolled to its runs.
- `screenshots/run-not-heard-from-320.png` — The page of a run that is not heard from, 320 wide.

| ID  | Severity  | Screenshot                        | Where                         | Rule, and what was measured                                                                                                                                                                      | Fix                                                                                        |
| --- | --------- | --------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| V-1 | Important | `board-focus-new-ticket-1280.png` | The button "New ticket"       | R19: Its focus is marked by a ring of 2.27 to 1 (2.6 to 1 in the dark scheme); 3 to 1 is needed. The button is the shared one of `packages/ui`, was so before, and is not touched by this change | Give the filled button a solid outline two pixels off its edge, in the kit, for both pages |
| V-2 | Minor     | `ticket-not-heard-from-1280.png`  | The table of runs on a ticket | R4: At 1280 wide the last column, "Change", is reached only by scrolling the table sideways inside its card. It is so for a run without the new sentence too                                     | Take a column out or let the card be wider                                                 |

Not checked:

- R31: reduced motion was not turned on.
- R18 for touch (44 by 44): the pages were tried with a mouse and keyboard only.
- R23 to R25: this change has no form of its own; the form of a ticket was opened and not sent with mistakes.
- R11: line lengths by eye only.

## Integration tests

`pnpm run test`, by its parts and without the cache, after the last change to the code: exit 0. TypeScript 11,110 passed, 0 failed, 27 skipped (they are for other systems); Kotlin, with PostgreSQL in Docker, 835 passed, 0 failed. `pnpm verify` before it: exit 0. lilcaddie runs the command again when this phase ends.
