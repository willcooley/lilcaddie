# Clubhouse tickets — architecture

In this document `A/` stands for `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, and `W/` for `apps/clubhouse-web/src/app/`.

## Approach

Tickets live in two new tables of the server, read and written by one store in a package of its own beside `project/`. Which tickets a caller reads is decided as for projects: through `projectsSeenBy`, on every request, so a person taken out of a project is out from the next request on. Which roles may call which address stays in `AccessRules`. A run comes onto a ticket in two ways (OPT-1 with OPT-3): `RecordStore.keep` adds it once, in its own transaction, when a run's first record names a key; and a person adds or removes runs on the ticket's page. lilcaddie carries the key as one more field of the payload of `run.started`, so no table of lilcaddie changes. The page gains an area with two pages, built as the pages of projects are.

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

Documents: `apps/clubhouse-api/README.md`, `docs/products/clubhouse-control-plane/scope.md`. Changed.

### The tables

`tickets`: `number` (a whole number from 1, the key), `project_id` (a project that exists), `title` (1 to 200), `description` (at most 10,000), `state` (one of the three), `assignee` (an email address in lower case, or null), `version` (a whole number from 1), `made_by` (as the record of use names a caller), `made_at`, `changed_at`. An index by `(project_id, number desc)`.

`ticket_runs`: `ticket_number` (a ticket that exists), `checkout_id` and `run_id` (together a run that exists), `added_at`; the three first are the key. An index by `(checkout_id, run_id)`.

`ticket_counter`: one row, `last`, the number of the ticket made last.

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

6. `GET /api/tickets` reads 101 rows by the index, newest number first, after the number `after` names, joined to their projects and limited by `projectsSeenBy`; `pageOf` gives 100 and where the next page starts. A row holds no description.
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
14. `TicketStore.addNamed` locks the ticket's row and inserts the run where the ticket's project lists the checkout's repository and the ticket has fewer than 200 runs of repositories its project lists now, with a row "ticket-run-added" that names no person. Otherwise it does nothing. Either way `keep` answers as today: a record is never refused for the key it names.

Starting a run:

15. `lilcaddie start --ticket T-12`, or `loop_start` with `ticket`, passes the text to `startRun`. `beginRun` checks it with `ticketKeyIn` before anything is written; a text of another form throws `E_INVALID_INPUT` with the form in its hint, and no run is started.
16. The key goes into the payload of `run.started`, in the transaction that starts the run. The status reads it back with `namedTicket`. A record at `results` keeps it, by `KEPT_FIELDS`.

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

## Alternatives rejected

- OPT-2, finding a key by pattern in the goal, a branch's name or a commit message: at `results` none of those texts reaches the server, and a pattern links a run that only mentions a key.
- OPT-3 alone, adding every run by hand: the proof of work would be on a ticket only where somebody remembered. It is kept beside OPT-1, not instead of it.
- A sequence for the numbers: every insert that fails would leave a gap, and emptied tables in tests would not start again at 1.
- `ETag` and `If-Match` with 412: correct HTTP, but the page shows no reason for a 412 and no other change here uses a header.
- A column `ticket` on lilcaddie's `runs`: a migration of every checkout's database for a value read once at the status.
- Adding the named run after `keep`, from the route: a second transaction, and a failure between the two leaves the run off its ticket for good.
