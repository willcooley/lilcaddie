# Clubhouse tickets — architecture

In this document `A/` stands for `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, and `W/` for `apps/clubhouse-web/src/app/`.

## Approach

Tickets live in two new tables of the server, read and written by one store in a package of its own beside `project/`. Which tickets a caller reads is decided as for projects: through `projectsSeenBy`, on every request, so a person taken out of a project is out from the next request on. Which roles may call which address stays in `AccessRules`. A run comes onto a ticket in two ways (OPT-1 with OPT-3): `RecordStore.keep` adds it once, in its own transaction, when a run's first record names a key; and a person adds or removes runs on the ticket's page. lilcaddie carries the key as one more field of the payload of `run.started`, so no table of lilcaddie changes. The page gains an area with two pages, built as the pages of projects are.

The Board came after, and added no table. Where a ticket stands is worked out on the page, from two things the list of tickets now gives with each ticket: its state and its latest run. Of the Board's four columns three are the three states, and the fourth, Needs you, is the tickets in progress whose latest run asks for a person; nothing is stored for it. The server gained what that needs: the latest run in the list, the list asked for by state and by words, an address that changes the state alone, and one that reads what the record of use holds about a ticket. A run that names an open ticket now also puts it in progress. Clubhouse still starts no run: handing a ticket to an agent shows the command to run in a checkout.

## Components

Server:

- `apps/clubhouse-api/src/main/resources/db/migration/V6__tickets.sql` — the tables `tickets`, `ticket_runs` and `ticket_counter`, and the wider list of kinds in `use_record`. New.
- `A/access/UseRecord.kt` — the six new kinds. Changed.
- `A/ticket/TicketKey.kt` — writes a number as a key, and reads a key's number. New.
- `A/ticket/TicketStore.kt` — the tickets and the runs on them, in the storage. New.
- `A/ticket/TicketText.kt` — which title and which description a ticket takes. New.
- `A/ticket/TicketRoutes.kt` — the addresses for tickets. New.
- `A/access/AccessRules.kt`, `A/install/PageRoutes.kt` — the new addresses. Changed.
- `A/record/NamedTicket.kt` — reads the key a record's run names. New.
- `A/record/RecordStore.kt` — `keep` adds a new run to the ticket it names. Changed: its constructor takes the ticket store; it keeps every record it kept before, and answers the same.
- `A/record/RecordRoutes.kt` — `OpenedRun` gains `tickets`. Changed: every field it gave stays.
- `A/run/HeldRun.kt`, `A/run/ListedRun.kt` — a run as the storage holds it and as a list gives it, with the columns and the readers. New: `RecordStore.kt` and `RecordRoutes.kt` gave these shapes to them, so that the ticket store and its routes read runs without importing `record`.
- `A/http/Names.kt` — `charactersOf`, a text counted as the storage counts it. Changed: `A/access/AccountRoutes.kt` and `A/access/PasswordRules.kt` count with it, answering as before.
- `A/record/RecordCheck.kt`, `A/record/RepeatCheck.kt` — changed without answering otherwise: the first lets the package read the name of a run's first event, the second takes a run's shape from `run`.

Server, for the Board:

- `apps/clubhouse-api/src/main/resources/db/migration/V7__use_of_a_ticket.sql` — the index `use_record_of_tickets`, by which the rows about one ticket are found in the record of use. New.
- `A/access/UseRecord.kt` — `ofTicket` reads the rows about one ticket, the 100 newest; a row may name nobody. Changed.
- `A/ticket/TicketStore.kt` — `list` takes a state, a text and a number to look for and gives each ticket's latest run and when it was changed; `setState`; `activityOf`; `addNamed` puts an open ticket in progress. Changed.
- `A/ticket/TicketRoutes.kt` — `state` and `q` on the list, `changedAt` and `latestRun` in a listed ticket, and the addresses `…/state` and `…/activity`. Changed.
- `A/access/AccessRules.kt` — `…/activity` among what every signed-in caller reads, and `/board` and `/needs-you` among the page's addresses. Changed.
- `A/install/PageRoutes.kt` — the page at `/board` and `/needs-you`. Changed.

Page:

- `W/clubhouse_api.ts`, `W/addresses.ts`, `W/app.ts`, `W/icon.ts` — the calls, the area and its addresses, its icon. Changed.
- `W/ticket_words.ts` — the states of a ticket and the limits of its texts, as words. New.
- `W/tickets_page.ts` — the list, and the form that makes a ticket. New.
- `W/ticket_page.ts` — one ticket: reading it, changing it, assigning it, its runs. New.
- `W/delete_ticket_dialog.ts` — asks before a ticket is deleted. New.
- `W/asking_dialog.ts` — the one dialog that asks before something is done; `W/delete_ticket_dialog.ts`, `W/remove_dialog.ts` and `W/switch_off_dialog.ts` each say their own words through it, and `W/people_page.ts` opens the latter two as before. New, with the three changed to use it.
- `W/run_rows.ts` — the rows of a table of runs, shared by the lists of runs and a ticket's runs, with a column for a change where a page gives one. New.
- `W/heading_focus.ts` — asking again for a part of a page and giving the focus to what came. New.
- `W/written_text.ts` — a text a person or an agent wrote, set apart from what Clubhouse says, with a caption that names who wrote it. Changed.
- `W/routes.ts`, `W/project_page.ts`, `W/run_page.ts`, `apps/clubhouse-web/src/styles.scss` — the routes, a link, a list, two styles. Changed.

Page, for the Board:

- `W/ticket_standing.ts` — the four columns and their words, which column a ticket stands in, why it needs a person, whether it can be accepted, the reading of every page of tickets, and the command that starts a run on a ticket. New.
- `W/board_page.ts` — the Board: the columns of cards, moving a card, the search, the chooser of a project. New.
- `W/needs_you_page.ts` — the tickets that wait for a person, with why and what to do. New.
- `W/run_phases.ts` — the phases a run has entered, as a bar, read from the run's record. New.
- `W/ticket_panel.ts` — a ticket shown at the side of the Board, which answers with what was asked for in it. New.
- `W/hand_over_dialog.ts` — shows the command that starts a run on a ticket. New.
- `W/new_ticket_dialog.ts` — makes a ticket from the Board. New.
- `W/ticket_activity.ts` — a row of a ticket's activity as a sentence. New.
- `W/clubhouse_api.ts` — `moveTicket`, `ticketActivity`, the filter of `tickets`, and `changedAt` and `latestRun` in a listed ticket. Changed.
- `W/addresses.ts`, `W/routes.ts`, `W/app.ts`, `W/icon.ts` — the areas Needs you and Board, their routes and their icons; an administrator and a member are sent to the Board on signing in. Changed.
- `W/tickets_page.ts` — the search by title or key, the chooser of a state, the column of the latest run, and the link to the Board. Changed.
- `W/ticket_page.ts` — where the ticket stands, "Accept as done", "Hand to an agent", the phases of its runs and its activity. Changed.
- `apps/clubhouse-web/src/styles.scss` — the styles of the Board, its cards and the ticket's page. Changed.

Page, rewritten in React:

On 2026-12-22 the owner had the whole page rewritten in React, on the dashboard's own components (D-17). The page's files named above and in the lists below moved so; what each does stands as described.

- `packages/ui` — the components both pages are built from, moved out of `packages/viewer/src/web/ui`. New.
- `W/pages.tsx`, `W/router.ts` — in place of `W/routes.ts`. New.
- `W/app.tsx` and every `W/*_page.tsx`, `W/*_dialog.tsx` and `W/ticket_panel.tsx` — in place of the `.ts` file of that name. Changed.
- `W/board_card.tsx`, `W/board_keys.ts` — a card and the keys, taken out of the Board. New.
- `W/ticket_form.tsx`, `W/ticket_runs.tsx`, `W/ticket_parts.tsx` — the form, the runs and the shared parts of the pages of tickets. New.
- `W/run_parts.tsx` — in place of `W/run_phases.ts`, `W/run_state.ts` and `W/run_rows.ts`. New.
- `W/page_parts.tsx` — holds the dialog that asks, in place of `W/delete_ticket_dialog.ts` and its like. New.
- `W/page_fault.tsx` — says that a page could not be shown where drawing it fails, since React would leave the document empty. New.
- `W/icon.ts`, `apps/clubhouse-web/src/styles.scss`, `src/theme.css` — gone: the icons are lucide-react's, and the look is the kit's.

lilcaddie:

- `packages/core/src/engine/named_ticket.ts` — the form of a key, and the key a run names. New.
- `packages/core/src/engine/context.ts`, `runs.ts`, `status.ts`, `describe.ts` — the option, the payload, the status. Changed: `StartRunOptions` gains an optional field, so every existing call holds.
- `packages/core/src/forward/kept_fields.ts`, `packages/core/src/forward/README.md` — one more field kept at `results`. Changed.
- `packages/core/src/index.ts` — exports of the new file only what a key looks like, the sentence the MCP server's tool repeats. Changed.
- `packages/core/src/project/beside.ts` — a run started in a worktree carries the key, checked before the checkout is made. Changed.
- `packages/core/src/engine/attach.ts`, `cases.ts` — read a run's start through the one reader in `context.ts`, as `named_ticket.ts` does. Changed.
- `apps/cli/src/json.ts` — the key in the status as JSON. Changed.
- `docs/GUIDE.md` — the option, the tool's input, and the key among what leaves the machine at `results`. Changed.
- `apps/cli/src/commands/run.ts`, `apps/mcp/src/server.ts` — `--ticket` and `ticket`. Changed.
- `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html` — the guide. Changed; the second is generated.

Documents: `apps/clubhouse-api/README.md`, `docs/products/clubhouse-control-plane/scope.md`. Changed. For the Board: `apps/clubhouse-api/README.md` and `apps/clubhouse-web/README.md`. Changed.

### The tables

`tickets`: `number` (a whole number from 1, the key), `project_id` (a project that exists), `title` (1 to 200), `description` (at most 10,000), `state` (one of the three), `assignee` (an email address in lower case, or null), `version` (a whole number from 1), `made_by` (as the record of use names a caller), `made_at`, `changed_at`. An index by `(project_id, number desc)`.

`ticket_runs`: `ticket_number` (a ticket that exists), `checkout_id` and `run_id` (together a run that exists), `added_at`; the three first are the key. An index by `(checkout_id, run_id)`.

`ticket_counter`: one row, `last`, the number of the ticket made last.

The Board adds no table and no column. Migration V7 adds one index to `use_record`: `use_record_of_tickets`, by `(what collate "C", id desc)`, of the rows whose kind is one of the five a ticket's activity is made of. A row is about a ticket where its `what` is the ticket's key, or begins with the key and `, `, so that `T-1` is given nothing of `T-12`. A row that a ticket was deleted is not in the index.

## File placement

- `apps/clubhouse-api/src/main/resources/db/migration/V6__tickets.sql` — used by: the storage. Kind: source. Role: a migration. Copies: `V5__accounts.sql`, beside it.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketKey.kt` — used by: `ticket` and `record`. Kind: source. Role: reads and writes one form of text. Copies: `access/EmailAddress.kt`; it sits in `ticket`, which `record` may import, as `record` imports `checkout`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketStore.kt` — used by: `ticket` and `record`. Kind: source. Role: a store. Copies: `project/ProjectStore.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketText.kt` — used by: `ticket` only. Kind: source. Role: checks a text. Copies: `access/PasswordRules.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketRoutes.kt` — used by: the page. Kind: source. Role: routes. Copies: `project/ProjectRoutes.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/run/HeldRun.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/run/ListedRun.kt` — used by: `record` and `ticket`. Kind: source. Role: the shapes of a run as the storage holds it and as a list gives it, with their readers. Copies: `run/RunWords.kt`, beside them; they sit in `run`, which imports neither, so that `ticket` imports nothing of `record`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/NamedTicket.kt` — used by: `record` only. Kind: source. Role: reads a field of a record. Copies: `record/RunView.kt`, beside it.
- `apps/clubhouse-web/src/app/ticket_words.ts` — used by: the two pages of tickets. Kind: source. Role: words and limits pages share. Copies: `role_words.ts`, beside it.
- `apps/clubhouse-web/src/app/tickets_page.ts` — used by: `routes.ts`. Kind: source. Role: a page. Copies: `projects_page.ts`, beside it.
- `apps/clubhouse-web/src/app/ticket_page.ts` — used by: `routes.ts`. Kind: source. Role: a page. Copies: `project_page.ts`, beside it.
- `apps/clubhouse-web/src/app/delete_ticket_dialog.ts` — used by: `ticket_page.ts`. Kind: source. Role: a dialog that asks, through `asking_dialog.ts`, which `remove_dialog.ts` and `switch_off_dialog.ts` beside it use as well.
- `apps/clubhouse-api/src/main/resources/db/migration/V7__use_of_a_ticket.sql` — used by: the storage. Kind: source. Role: a migration.
- `apps/clubhouse-web/src/app/ticket_standing.ts` — used by: `board_page.ts`, `needs_you_page.ts`, `ticket_page.ts`, `ticket_panel.ts` and `hand_over_dialog.ts`. Kind: source. Role: what the pages share about where a ticket stands.
- `apps/clubhouse-web/src/app/board_page.ts`, `apps/clubhouse-web/src/app/needs_you_page.ts` — used by: `routes.ts`. Kind: source. Role: a page each.
- `apps/clubhouse-web/src/app/run_phases.ts` — used by: `board_page.ts`, `needs_you_page.ts` and `ticket_page.ts`. Kind: source. Role: a part of a page.
- `apps/clubhouse-web/src/app/ticket_panel.ts` — used by: `board_page.ts`. Kind: source. Role: a dialog that shows a ticket and answers with what was asked for.
- `apps/clubhouse-web/src/app/hand_over_dialog.ts` — used by: `board_page.ts` and `ticket_page.ts`. Kind: source. Role: a dialog that tells.
- `apps/clubhouse-web/src/app/new_ticket_dialog.ts` — used by: `board_page.ts`. Kind: source. Role: a dialog with a form.
- `apps/clubhouse-web/src/app/ticket_activity.ts` — used by: `ticket_page.ts`. Kind: source. Role: words for what the server gives.
- `packages/core/src/engine/named_ticket.ts` — used by: `engine` and `project/beside.ts`; the command line and the MCP server pass the text they were given on, and the package's index gives them only the sentence that says what a key looks like. Kind: source. Role: reads a value back from a run's start. Copies: `engine/attach.ts`, beside it.

## Data flow

Every body is read by `bodyOf` and its texts by `textIn`; a body that makes or changes a ticket is read to at most 64 KiB, every other to the usual 8 KiB. Every change needs the page's token. `AccessRules` decides by role who may call an address; `TicketStore` decides, by `seenBy` and `projectsSeenBy`, whether this caller may act on this ticket, in the statement that reads or writes it.

Making a ticket:

1. The page sends `POST /api/tickets` with `project`, `title` and `description`. `AccessRules` refuses the reader with 403 and nobody with 401.
2. `TicketRoutes` checks the body: `titleIn` and `descriptionIn` (`TicketText.kt`) are the one place a title and a description are checked, for a new ticket and for a change. A body past 64 KiB is 413; a bad text is 400.
3. `TicketStore.make` locks the project's row, read through `projectsSeenBy` (`select … for no key update`, which holds off another making of a ticket in the project and not the adding of a person or a repository to it), so a project the caller does not see is 404 as one that does not exist. It counts the project's tickets against 5,000 under that lock.
4. It takes the next number from `ticket_counter` in one statement (`insert … on conflict do update set last = last + 1 returning last`). The row is locked until the transaction ends, so two tickets never share a number, and a transaction that fails gives its number back: numbers have no gaps but those of deleted tickets.
5. It inserts the ticket as "open", version 1, with no assignee, and adds "ticket-made" to the record of use in the same transaction. The answer is the key.

Reading:

6. `GET /api/tickets` reads 101 rows by the index, newest number first, after the number `after` names, joined to their projects and limited by `projectsSeenBy`; `pageOf` gives 100 and where the next page starts. A row holds no description. Since the Board, each row also holds when the ticket was changed and its latest run, read in the same statement: step 17.
7. `GET /api/tickets/{key}` reads the key with `numberIn`; a text of another form is 404. `find` gives the ticket where the caller sees its project. `runsOf` gives its runs, at most 200, joined through `checkouts` and the project's present `project_repositories`, so a run of a repository the project no longer lists is not given.

Changing, assigning, deleting:

8. `POST /api/tickets/{key}` sends `version`, `title`, `description` and `state`. One statement updates the row where the number, the version and the caller's sight of the project all hold, and raises the version. Where it updates nothing, one read tells a ticket the caller does not see (404) from one at another version (409). Of two changes made at once on one version, one finds no row.
9. `POST /api/tickets/{key}/assignee` sends an address or null. One statement sets it where the caller sees the ticket and, for an address, where `project_people` names it for the ticket's project; the version is left as it is. Where it updates nothing, one read tells 404 from 409.
10. `POST /api/tickets/{key}/deletion`, an administrator's alone by `AccessRules`, deletes the ticket's rows of `ticket_runs` and the ticket in one transaction.

Runs:

11. `GET /api/tickets/{key}/runs/addable` reads the project's checkouts through `project_repositories` (at most 200 repositories), and through `runs_by_time` the 50 most recently received runs of each that are not on the ticket already, those on it being left out before the 50 are taken, so that a checkout whose newest runs are all on the ticket still offers its next ones; of all those it gives the 50 newest: the shape `ProjectStore.latestRunsOf` already has.
12. `POST /api/tickets/{key}/runs` sends `checkout` and `run`. `addRun` locks the ticket's row, checks in one read that the run is of a checkout of a repository the project lists (404), that it is not on the ticket (409) and that the ticket has fewer than 200 runs of repositories its project lists now (409), and inserts. `…/runs/removal` deletes the one row.

A record arrives:

13. `RecordRoutes.kept` reads and checks the record as today. `RecordStore.keep`, having locked the checkout, notes whether the run has a row. After it wrote the row and the record, and only where there was none before, it reads the key with `ticketNamedBy` (`NamedTicket.kt`): the `ticket` of the payload of the first `run.started` among the record's events, which are at most 20,000 and already in memory. That is the one place the field is checked: a text, of the form of a key.
14. `TicketStore.addNamed` locks the ticket's row and inserts the run where the ticket's project lists the checkout's repository and the ticket has fewer than 200 runs of repositories its project lists now, with a row "ticket-run-added" that names no person. Otherwise it does nothing. Either way `keep` answers as today: a record is never refused for the key it names. Since the Board, a ticket that is open when its run is added this way is put in progress: step 20.

Starting a run:

15. `lilcaddie start --ticket T-12`, or `loop_start` with `ticket`, passes the text to `startRun`. `beginRun` checks it with `ticketKeyIn` before anything is written; a text of another form throws `E_INVALID_INPUT` with the form in its hint, and no run is started.
16. The key goes into the payload of `run.started`, in the transaction that starts the run. The status reads it back with `namedTicket`. A record at `results` keeps it, by `KEPT_FIELDS`.

The list, asked for the Board:

17. `GET /api/tickets` also takes `state` and `q`. `TicketRoutes` checks them: a `state` that is not one of the three, written exactly as the storage knows it, is 400; a `q` of more than 200 characters is 400, and one that is empty or only spaces is left out. A `project` that no id can be, or a `q` that holds a character a reader would not see, is answered with no tickets without asking the storage. `TicketStore.list` adds a condition for each thing asked: the project, the state, and for `q` a title that holds the text whatever the case of its letters (`ilike`, with `%`, `_` and `\` standing for themselves) or the number the text names where it is a key in either case. Each ticket's latest run is read in the same statement, by a lateral join that takes the first of the runs `runsOf` gives: the most recently received among those of a repository the project lists now. `GET /api/tickets/{key}` reads its ticket through the same columns, so it gives the latest run too.

Changing the state alone:

18. `POST /api/tickets/{key}/state` sends `state`, in a body of at most the usual 8 KiB; one that names none of the three states is 400. `AccessRules` gives the address to an administrator and a member, and refuses the reader with 403. `TicketStore.setState` updates the row in one statement where the number and the caller's sight of the project hold and the state is another: it sets the state, raises the version and sets when the ticket was changed, and adds "ticket-changed" to the record of use in the same transaction. No version is sent, so it is never answered 409; the version it raises makes a change sent by `POST /api/tickets/{key}` from an earlier reading find the ticket at another, 409, and not put the old state back. Where it updates nothing, one read tells a ticket the caller does not see (404) from one in the state already, which is left as it is with nothing recorded and answered 204.

What was done to a ticket:

19. `GET /api/tickets/{key}/activity`, which `AccessRules` gives to every signed-in caller as it gives the ticket, reads the key with `numberIn`. `TicketStore.activityOf` checks that the caller sees the ticket (404 otherwise) and asks `UseRecord.ofTicket` for the rows about its key: those of the five kinds whose `what` is the key or begins with the key and `, `, found through the index of V7, the newest first and at most 100. The answer gives of each row when, who, the kind and what, and who is null where the row names nobody. A deleted ticket's rows stay in the record of use and are given to nobody here.

A run that names an open ticket:

20. `TicketStore.addNamed` (step 14), once it has added the run, updates the ticket where it is open: in progress, at the next version, changed now. The ticket's row is locked since the run was added, so no other change of it is lost. It adds "ticket-changed" to the record of use with nobody as who, after the "ticket-run-added" that names nobody either. A ticket in progress or done stays as it is, and where the run was not added nothing is changed. A run added by hand (step 12) changes no state.

The Board and Needs you:

21. The server gives the page at `/board` and `/needs-you` as at its other addresses, and every role is shown both areas. `everyTicket` (`W/ticket_standing.ts`) reads `GET /api/tickets` page after page, at most five, for one project where the address names one with `project`; where a sixth page is left, the page says older tickets were left out.
22. `columnOf` places each ticket: open in Ready, done in Done, and one in progress in Needs you where `whyItNeedsYou` gives a reason, otherwise in Agent working. It gives a reason where the latest run's mark is "not verified", or its state is escalated, failed, aborted or completed; a ticket in progress with no run, or whose latest run is active or paused, has none. The Needs you page lists the tickets with a reason, each with what to do about it.
23. An administrator and a member move a card by dragging it to another column or with its Move menu; both send `POST /api/tickets/{key}/state` with the state of the column: open for Ready, in progress for Agent working, done for Done. Needs you has no state and takes no card. A card dropped on a column whose state its ticket has already sends nothing, and the page says why it stays. One move is asked of the server at a time. After a move the Board puts the card where it now stands without reading the list again; what the server refused is said in an alert and the card stays.
24. "Accept as done" is that same request with done. It is offered where `isReadyToAccept` holds: the ticket is in progress, its latest run completed, and that run's mark is not "not verified". It stands on the Board's card, on the Needs you page, which reads its list again after it, and on the ticket's page, which loads the ticket again after it.
25. "Hand to an agent" opens `HandOverDialog`, which shows what `commandToStartOn` gives, `lilcaddie start feature --goal "<what to build>" --ticket <key>`, and copies it on request. Nothing is sent to the server. The run that command starts names the ticket, so the ticket moves by steps 13, 14 and 20 once the run's first record is received.
26. A card of a ticket in Agent working or Needs you shows its latest run's phases, by `RunPhases`, which reads the run's record from `GET /api/checkouts/{checkout}/runs/{run}`; the Board does so for at most 24 cards, the newest tickets first. A record names only the phases a run has entered, so the bar says how far the run has come and not how far it has to go.

The ticket's page:

27. The page leads with where the ticket stands, as the Board would place it, taking the first of the ticket's runs as the latest, with one sentence of why. "Show the phases of each run" reads the records of the ticket's ten latest runs at most; "Show the activity" asks for `GET /api/tickets/{key}/activity` and says each row in a sentence by `activityWords`, a row that names nobody as what a run did by itself. Neither is asked of the server before its button is pressed.
28. A press on a card’s title opens `TicketPanel`, which reads the ticket at `GET /api/tickets/{key}` and, through `RunPhases`, the record of its latest run. It closes with `accept`, `hand over` or nothing. `BoardPage` then moves the ticket as in step 24 or opens the dialog of step 25, so one place sends the Board’s changes.

## Decisions

- **D-1** Use OPT-1 with OPT-3: a run names its ticket by a field of its own, and people add or remove runs by hand. Why: the owner chose both ways; a field cannot match by accident, and at `results` there is no text to search. Reversible: yes.
- **D-2** Keep tickets in tables of their own, added by migration V6. Why: nothing held today is a ticket. Reversible: no; an applied migration is not edited, and tickets people wrote are data.
- **D-3** Count keys for the whole server, as `T-` and a number, from a one-row counter and not from a sequence. Why: a checkout names a ticket without knowing its project; a counter in the transaction has no gaps, which a sequence leaves at every failed insert. Reversible: no; people type keys into runs, and records keep them.
- **D-4** Send the key in records at `results` too. Why: without it the default level could never put a run on its ticket. It is a text of one fixed form that the person starting the run typed. Reversible: no, for every record sent with it.
- **D-5** Refuse a stale change by a version in the body, answered 409. Why: the specification asks for 409, the page shows the server's reason for it, and every other change here names what it changes in its body. Reversible: yes.
- **D-6** Leave assigning out of the version. Why: giving a ticket to somebody else should not make another person's unsaved text stale, and the later of two assignments winning loses nothing written. Reversible: yes.
- **D-7** Add a named run only when the run's row is first written, inside `keep`'s transaction. Why: it makes "first record" one fact read under the checkout's lock, keeps a removed run removed, and cannot leave a record kept with the run not added. Reversible: yes.
- **D-8** Read a ticket's runs through the project's present repositories instead of deleting rows when a repository leaves. Why: nothing then has to be tidied when a project changes, and a repository added back shows its runs again. Reversible: yes.
- **D-9** Read the key a run names back from `run.started` instead of adding a column to lilcaddie's `runs`. Why: no table of lilcaddie changes, and the event is what a record carries anyway. Reversible: yes.
- **D-10** Address a ticket by its key in the page's and the server's addresses. Why: it is what people say and paste. Reversible: yes.
- **D-11** Delete a ticket's rows instead of marking it deleted. Why: the specification brings no deleted ticket back, and the record of use keeps that it was there. Reversible: yes for the design; a deletion itself is not undone.
- **D-12** Let the reader read every ticket. Why: the reader's key reads every checkout and run already, and a ticket adds a title, a description and an assignee's address to that. Reversible: yes.
- **D-13** Change the state alone at an address of its own, which takes no version and raises it. Why: a card is moved from a list that holds no version to send; raising the version makes a change sent from an earlier reading find the ticket at another, so it does not put the old state back. Reversible: yes.
- **D-14** Work Needs you out on the page from the state and the latest run, and store nothing for it. Why: a ticket comes there by what its latest run says, and is put there by nobody. Reversible: yes.
- **D-15** Read what was done to a ticket from the record of use, through an index of its own. Why: every change of a ticket already adds its row there, in the change's transaction; the record only grows and most of it is about other things. Reversible: yes for the address; the applied migration is not edited.
- **D-16** Show a command to hand a ticket to an agent, and start no run from Clubhouse. Why: Clubhouse receives the records of runs started in a checkout, and starts none. Reversible: yes.
- **D-17** Build the page in React from the dashboard's components, moved into `packages/ui`, and drop Angular and its component kit. Why: the owner found the page's look poor and asked for the dashboard's components; one copy of them keeps the two pages alike. It adds no package the repository did not already use, and removes 254. Reversible: only by writing the page again.
- **D-18** Read a ticket first and edit it on request, in place of a form that is always open. Why: most visits are to see where the work stands and decide on it, and the page then has one main action: the next step of the ticket. Reversible: yes.
- **D-19** Let a card of the Board hold a Move menu and at most one other button beside the press that opens it. Why: Google's Material guidance says a card is either one control or a container of controls, and that every drag needs another way. The title is the control, its press area reaches over the card, and the buttons stand beside it and not within it, so each has a name and a place in the keyboard's order; a decision takes one press. Reversible: yes.
- **D-20** Draw every list of choices with the kit's own `Select`, on Base UI, and take the browser's `<select>` out of the kit. Why: the owner asked on 2026-12-22 for React components in place of it, and one kit serves the dashboard and Clubhouse, so both changed. It opens by mouse and keyboard, finds a choice by its first letters, and in a dialog draws its list beside the dialog, since the page behind is out of reach.

## Alternatives rejected

- OPT-2, finding a key by pattern in the goal, a branch's name or a commit message: at `results` none of those texts reaches the server, and a pattern links a run that only mentions a key.
- OPT-3 alone, adding every run by hand: the proof of work would be on a ticket only where somebody remembered. It is kept beside OPT-1, not instead of it.
- A sequence for the numbers: every insert that fails would leave a gap, and emptied tables in tests would not start again at 1.
- `ETag` and `If-Match` with 412: correct HTTP, but the page shows no reason for a 412 and no other change here uses a header.
- A column `ticket` on lilcaddie's `runs`: a migration of every checkout's database for a value read once at the status.
- Adding the named run after `keep`, from the route: a second transaction, and a failure between the two leaves the run off its ticket for good.
