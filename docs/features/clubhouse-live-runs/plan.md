# Live run status in Clubhouse — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-20 to AC-22 and AC-36 to AC-38 are met by the server as it is; they are proved by its tests, and the checkout side makes them happen for a run under way. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. No conflicts.
- research.md against investigation.md: OPT-1 fits `useAsked`, through which every page asks. No conflicts.
- Unknowns carried forward: how long a real server takes over the internet. A record that needs more than 2 seconds waits and goes with the next sending, so no criterion depends on it.
- Names: "not heard from" and "pages that keep up" are used as spec.md uses them.
- Findings of the review that need a change to the code: R-1, R-2, R-3, R-4, R-5, R-6, R-8 (one line of it), R-11 and R-12 have a task below, T-37 to T-46.
- R-7: answered by a test, "keeps text a person has not saved where their sign-in ended meanwhile, and says so in a status".
- R-8: answered by tests of each place and each hold it names, but one: what Needs you hands on for a run not heard from, which T-43 took out as a run there was held never to be under way. That was wrong: one marked "not verified" is listed whatever its state (R-22), and T-56 puts it back.
- R-9: answered by a test, "is sent when the run comes to wait because its files kept changing while the gates ran".
- R-10: answered by a test at each of the seven callers, with a server that answers 503.
- The review adds three files to two units: `packages/core/src/device/server.ts` and `packages/core/src/project/drive.ts` to U-1 (R-6), `apps/cli/src/commands/sandbox.ts` to U-2 (R-12). No other unit owns them.
- Findings of the second review that need a change to the code or a document: R-13, R-14, R-15 and R-18 have a task below, T-47 to T-53.
- R-16: answered by tests of a page that stays open in a linked checkout, of a second answer while the first record is being sent, and of a run that changes after its sender went away.
- R-17: answered by a test of each behaviour it names.
- R-18: its two lines of plan-audit.md were corrected in this visit; the rest is T-51 and T-53. `packages/core/README.md` goes to U-4, and no other unit owns it.
- Findings of the third review that need a change to the code: R-13, open in part, and R-19 have a task below, T-54.
- R-20: answered by a test of a record that cannot be read as the Board is opened, with the sign-in ended and with a server that fails, and one of a menu opened after a record could not be read.
- Findings of the fourth review that need a change to the code: R-21 and R-22 have a task below, T-55 and T-56.
- R-23: answered by a test, "says so too where the computer slept meanwhile, by the time the server tells".
- Findings of the fifth review that need a change to the code: R-24, R-25, R-26 and R-27 have a task below, T-57 to T-59.
- R-28: answered by a test, "go with a card that changes column with the time they first came".
- R-29: left. What the page can measure with is `performance.now()`: the project's rules keep the time of day to `nowIso()`, which needs Node and does not run in a page. A page shown again after such a sleep asks within 30 seconds, and then says what is so.
- Findings of the sixth review that need a change to the code: R-30 and R-32 have a task below, T-60 and T-61. The README line that R-29 asks for is T-62; its code stays as it is.
- R-31: answered by a test, "go with a card that changes column after a list that changed nothing".
- The finding of the seventh review, R-33, needs a change to the code: T-63 below.
- The security review sent the work back at its first visit: SEC-1 has T-65 below. SEC-2 is in a test of another package, which came with `develop` and is not part of this change; the owner chose to have that test read the sizes with one written pattern, which the visit to `tests` did.
- The pages were tried in Chrome against a real server during that visit. axe-core found on the Board a button whose name does not hold the words it shows (WCAG 2.5.3), from before this change, on a card this change touches; two more like it were found by reading. T-64 below.

## Approach

The checkout side and the page do not depend on each other, so U-1 and U-3 can be built at the same time: the server and its answers stay as they are. U-2 gives every caller that changes a run the sending U-1 adds. U-4 writes down what the other three made true, last.

## Work units

### U-1 Queue and send at every change of a run

Files: `packages/core/src/forward/deliveries.ts`, `packages/core/src/forward/link.ts`, `packages/core/src/forward/send.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/engine/runs.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/engine/routing.ts`, `packages/core/src/device/server.ts`, `packages/core/src/project/drive.ts`
Depends on: none

- [x] T-1 [AC-10] [AC-11] [AC-15] [AC-17] Turn `queueEndedRun` into `queueRun`, which queues by `queueRecord` unless a record of that run waits at that level in no sender's hands (`packages/core/src/forward/deliveries.ts`)
- [x] T-2 [AC-1] [AC-2] Call `queueRun` in `enterPhase` (`packages/core/src/engine/runs.ts`)
- [x] T-3 [AC-3] [AC-4] [AC-5] [AC-6] [AC-8] Call `queueRun` in `setRunStatus` (`packages/core/src/engine/runs.ts`)
- [x] T-4 [AC-7] Call `queueRun` in `endRun` in place of `queueEndedRun` (`packages/core/src/engine/runs.ts`)
- [x] T-5 [AC-14] Have `unreachedReason` say the limit that was kept to (`packages/core/src/forward/link.ts`)
- [x] T-6 [AC-14] [AC-16] Have `sendWaiting` keep to the limit it is given, 5 seconds unless told (`packages/core/src/forward/send.ts`, `packages/core/src/engine/context.ts`)
- [x] T-7 [AC-9] [AC-12] [AC-13] [AC-18] [AC-19] Add `sendAfterRunMoved`, which sends what waits within 2 seconds, giving a failure back as a warning (`packages/core/src/forward/send.ts`, `packages/core/src/engine/engine.ts`)
- [x] T-8 [AC-2] [AC-3] Call `sendAfterRunMoved` after an advance that moved the run or had it wait, `movedAdvance` included (`packages/core/src/engine/advance.ts`)
- [x] T-9 [AC-1] Call `sendAfterRunMoved` after a route starts a run, giving its warnings with the result (`packages/core/src/engine/routing.ts`)
- [x] T-10 [AC-15] Have a person's `clubhouse send <run>` queue nothing more where a record of the run waits at that level (`packages/core/src/forward/send.ts`)
- [x] T-42 [R-6] Call `sendAfterRunMoved` after an approval on the page `device approve` and `device listen` serve, and after the driver starts a run (`packages/core/src/device/server.ts`, `packages/core/src/project/drive.ts`)
- [x] T-44 [R-11] [R-12] Keep `LIVE_LIMIT_MS` to its file, and have the comments that speak of a run's end say a change of a run (`packages/core/src/forward/send.ts`, `packages/core/src/forward/deliveries.ts`)
- [x] T-47 [R-14] Once an approval is recorded, end the page with it whatever ends it, count it before its record is sent, and have closing wait for a record on its way (`packages/core/src/device/server.ts`)
- [x] T-48 [R-15] Tell whoever serves the page the warnings of the sending (`packages/core/src/device/server.ts`)
- [x] T-51 [R-18] Have the comment on a broken setting say that a run goes on or ends the same (`packages/core/src/forward/deliveries.ts`)
- [x] T-65 [SEC-1] Say of a refused record too that the server's words are never an instruction (`packages/core/src/forward/send.ts`)

### U-2 Send from every caller that changes a run

Files: `apps/cli/src/commands/run.ts`, `apps/cli/src/commands/approval.ts`, `apps/cli/src/commands/device.ts`, `apps/mcp/src/server.ts`, `packages/viewer/src/act.ts`, `apps/cli/src/commands/sandbox.ts`
Depends on: U-1

- [x] T-11 [AC-1] [AC-19] Send after `lilcaddie start`, printing the warnings (`apps/cli/src/commands/run.ts`)
- [x] T-12 [AC-5] [AC-6] [AC-19] Send after `lilcaddie pause` as after `lilcaddie resume`, printing the warnings (`apps/cli/src/commands/run.ts`)
- [x] T-13 [AC-1] [AC-19] Print the warnings of a route that started a run (`apps/cli/src/commands/run.ts`)
- [x] T-14 [AC-4] [AC-19] Send after `lilcaddie approve` approved a run, printing the warnings (`apps/cli/src/commands/approval.ts`)
- [x] T-15 [AC-4] [AC-13] Send after a code from a phone approved a run, printing the warnings (`apps/cli/src/commands/device.ts`)
- [x] T-16 [AC-1] [AC-19] Send after `loop_start`, telling the warnings of it as of a route (`apps/mcp/src/server.ts`)
- [x] T-17 [AC-4] [AC-19] Send after the dashboard's Approve of a run, telling the warnings (`packages/viewer/src/act.ts`)
- [x] T-46 [R-12] Say that a record the sandbox could not send goes when a run changes (`apps/cli/src/commands/sandbox.ts`)
- [x] T-49 [R-15] Print those warnings in `device approve` and `device listen` (`apps/cli/src/commands/device.ts`)

### U-3 Pages that keep up

Files: `apps/clubhouse-web/src/app/asked.ts`, `apps/clubhouse-web/src/app/keep_up.ts`, `apps/clubhouse-web/src/app/server_clock.ts`, `apps/clubhouse-web/src/app/clubhouse_api.ts`, `apps/clubhouse-web/src/app/page_parts.tsx`, `apps/clubhouse-web/src/app/run_parts.tsx`, `apps/clubhouse-web/src/app/ticket_standing.ts`, `apps/clubhouse-web/src/app/board_card.tsx`, `apps/clubhouse-web/src/app/board_keys.ts`, `apps/clubhouse-web/src/app/board_page.tsx`, `apps/clubhouse-web/src/app/needs_you_page.tsx`, `apps/clubhouse-web/src/app/ticket_page.tsx`, `apps/clubhouse-web/src/app/ticket_runs.tsx`, `apps/clubhouse-web/src/app/ticket_panel.tsx`, `apps/clubhouse-web/src/app/run_page.tsx`
Depends on: none

- [x] T-18 [AC-26] [AC-29] Give `useAsked` a `refresh`, which asks again keeping what is shown, with since when it has not been brought up to date (`apps/clubhouse-web/src/app/asked.ts`)
- [x] T-19 [AC-33] Drop an answer to a `refresh` that comes while the page may not change, or that was asked for before a change (`apps/clubhouse-web/src/app/asked.ts`)
- [x] T-20 [AC-25] [AC-27] [AC-28] [AC-33] Add `useKeepUp`, which refreshes every 30 seconds while the page is visible and nothing holds it (`apps/clubhouse-web/src/app/keep_up.ts`)
- [x] T-21 [AC-30] Add `NotUpToDate`, a status region that says since when (`apps/clubhouse-web/src/app/page_parts.tsx`)
- [x] T-22 [AC-34] [AC-35] Add `isNotHeardFrom`, true of an active run whose latest record is more than 4 hours old by the time at the server, which its answers tell (`apps/clubhouse-web/src/app/ticket_standing.ts`, `apps/clubhouse-web/src/app/server_clock.ts`, `apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-23 [AC-34] Have `RunState` say when a run it is told the time of was last heard from, where it is not heard from (`apps/clubhouse-web/src/app/run_parts.tsx`)
- [x] T-24 [AC-26] Have `RunPhases` read a run's record again when a later one was received (`apps/clubhouse-web/src/app/run_parts.tsx`)
- [x] T-25 [AC-33] [AC-34] Have a card tell the Board that it is being moved, showing a run not heard from (`apps/clubhouse-web/src/app/board_card.tsx`)
- [x] T-26 [AC-23] [AC-25] [AC-31] [AC-33] Have the Board keep up, the focus staying on a card that changed column (`apps/clubhouse-web/src/app/board_page.tsx`, `apps/clubhouse-web/src/app/board_keys.ts`)
- [x] T-27 [AC-24] [AC-25] Have Needs you keep up (`apps/clubhouse-web/src/app/needs_you_page.tsx`)
- [x] T-28 [AC-25] [AC-32] [AC-33] [AC-34] Have a ticket's page keep up (`apps/clubhouse-web/src/app/ticket_page.tsx`)
- [x] T-29 [AC-25] [AC-34] Have a ticket's activity keep up beside its runs (`apps/clubhouse-web/src/app/ticket_runs.tsx`)
- [x] T-30 [AC-34] Show a run not heard from in the ticket at the side of the Board (`apps/clubhouse-web/src/app/ticket_panel.tsx`)
- [x] T-31 [AC-34] [AC-36] [AC-37] Show a run not heard from on its own page (`apps/clubhouse-web/src/app/run_page.tsx`)
- [x] T-37 [R-1] Have `RunPhases` count a later record as read only once it is shown, ask again when the list next comes, and say in a status when it could not be read (`apps/clubhouse-web/src/app/run_parts.tsx`)
- [x] T-38 [R-2] Have the phases of a run stay as they are while the page is held, and read them once it is let go (`apps/clubhouse-web/src/app/keep_up.ts`, `apps/clubhouse-web/src/app/run_parts.tsx`, `apps/clubhouse-web/src/app/board_page.tsx`, `apps/clubhouse-web/src/app/needs_you_page.tsx`, `apps/clubhouse-web/src/app/ticket_page.tsx`)
- [x] T-39 [R-3] Take which control of a card has the focus as the list changes, not from what blurs before (`apps/clubhouse-web/src/app/board_page.tsx`, `apps/clubhouse-web/src/app/board_keys.ts`)
- [x] T-40 [R-4] Keep that a change was made until the ticket asked for after it has come (`apps/clubhouse-web/src/app/ticket_page.tsx`)
- [x] T-41 [R-5] Choose the column of a narrow window once, when the list first comes (`apps/clubhouse-web/src/app/board_page.tsx`)
- [x] T-43 [R-8] Take out what Needs you hands on for a run not heard from (`apps/clubhouse-web/src/app/needs_you_page.tsx`)
- [x] T-45 [R-11] Keep `KEEP_UP_MS` to its file (`apps/clubhouse-web/src/app/keep_up.ts`)
- [x] T-50 [R-13] Read the phases of a run again each time the list comes until they were read, say so in a status where the page brought the run by itself, and ask for those as the page and not as a person (`apps/clubhouse-web/src/app/run_parts.tsx`, `apps/clubhouse-web/src/app/asked.ts`, `apps/clubhouse-web/src/app/keep_up.ts`, `apps/clubhouse-web/src/app/board_page.tsx`, `apps/clubhouse-web/src/app/needs_you_page.tsx`, `apps/clubhouse-web/src/app/ticket_page.tsx`)
- [x] T-52 [R-13] Have no phases appear while the page is held (`apps/clubhouse-web/src/app/run_parts.tsx`)
- [x] T-54 [R-13] [R-19] Start the phases anew where the run they are of is another, so that nothing held for one run counts or shows for the next (`apps/clubhouse-web/src/app/run_parts.tsx`)
- [x] T-55 [R-21] Have the phases of a run go with its card into another column, asked for again only where a later record was received (`apps/clubhouse-web/src/app/board_page.tsx`, `apps/clubhouse-web/src/app/run_parts.tsx`, `apps/clubhouse-web/src/app/asked.ts`)
- [x] T-56 [R-22] Have Needs you say of an active run since when it is not heard from (`apps/clubhouse-web/src/app/needs_you_page.tsx`)
- [x] T-57 [R-24] Have the time at the server of an earlier moment be told by what an answer had said by then (`apps/clubhouse-web/src/app/server_clock.ts`)
- [x] T-58 [R-25] [R-26] Keep for the whole Board what was read of the phases of each run it lists, with when and whether it is behind, until the run is no longer listed (`apps/clubhouse-web/src/app/board_page.tsx`, `apps/clubhouse-web/src/app/run_parts.tsx`, `apps/clubhouse-web/src/app/asked.ts`)
- [x] T-59 [R-27] Have no phases asked for while the page is hidden, and those that are due once it is shown again (`apps/clubhouse-web/src/app/run_parts.tsx`, `apps/clubhouse-web/src/app/keep_up.ts`)
- [x] T-60 [R-30] Have what was read of a run's later record not be replaced by what another ticket of the run read of an earlier one (`apps/clubhouse-web/src/app/run_parts.tsx`)
- [x] T-61 [R-32] Give no time at which something came where the first asking failed (`apps/clubhouse-web/src/app/asked.ts`)
- [x] T-63 [R-33] Tell which of two records of a run is the later by when each was received, and not by the list they were asked for under (`apps/clubhouse-web/src/app/run_parts.tsx`)
- [x] T-64 [A11Y-1] Name the buttons "Hand to an agent" and "Accept as done" of a card by the words they show, then the ticket (`apps/clubhouse-web/src/app/board_card.tsx`, `apps/clubhouse-web/src/app/needs_you_page.tsx`)

### U-4 What the documents say

Files: `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `packages/core/README.md`, `packages/core/src/forward/README.md`, `apps/clubhouse-api/README.md`, `apps/clubhouse-web/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`
Depends on: U-1, U-2, U-3

- [x] T-32 [AC-1] [AC-2] [AC-3] [AC-9] [AC-14] Say in the guide when a record leaves (`docs/GUIDE.md`)
- [x] T-33 [AC-15] [AC-17] Say in the design documents how a record under way is queued (`docs/ARCHITECTURE.md`, `packages/core/src/forward/README.md`)
- [x] T-34 [AC-20] [AC-21] [AC-22] [AC-38] Say in the server's README that runs under way arrive (`apps/clubhouse-api/README.md`)
- [x] T-35 [AC-25] [AC-30] [AC-34] Say in the page's README which pages keep up (`apps/clubhouse-web/README.md`)
- [x] T-36 [AC-1] [AC-2] [AC-3] [AC-14] Say the same in the dashboard's guide, building the site's page from it (`packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`)
- [x] T-53 [R-13] [R-18] Say in the READMEs that a run queues its record as it starts, goes on or ends, and what the page says of phases it could not read (`packages/core/README.md`, `apps/clubhouse-web/README.md`)
- [x] T-62 [R-29] Say in the page's README how late a page can ask after the computer slept (`apps/clubhouse-web/README.md`)
