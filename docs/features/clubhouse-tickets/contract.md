# Clubhouse tickets — the wire contract the tests are written against

This fixes what architecture.md leaves to the build, so that tests written
before the code and the code agree. It adds nothing to the specification.

## Storage (migration V6)

- `tickets`: `number bigint primary key`, `project_id` (references `projects`),
  `title text`, `description text`, `state text` (`'open'`, `'in progress'`,
  `'done'`), `assignee text null` (an email address in lower case),
  `version integer` (from 1), `made_by text`, `made_at timestamptz`,
  `changed_at timestamptz`.
- `ticket_runs`: `ticket_number bigint` (references `tickets`), `checkout_id`,
  `run_id` (together reference `runs`), `added_at timestamptz`; primary key
  the first three.
- `ticket_counter`: `id integer primary key check (id = 1)`, `last bigint`.
  The row is made by the first ticket. A ticket's number is `last` after it
  was raised by 1.
- `use_record.kind` also takes `ticket-made`, `ticket-changed`,
  `ticket-assigned`, `ticket-deleted`, `ticket-run-added`,
  `ticket-run-removed`.

## Storage (migration V7)

- No table and no column: the index `use_record_of_tickets` on `use_record
(what collate "C", id desc)`, of the rows whose kind is `ticket-made`,
  `ticket-changed`, `ticket-assigned`, `ticket-run-added` or
  `ticket-run-removed`. `ticket-deleted` is not among them.

## The server's addresses

A key is `T-` and a whole number from 1 to 999,999,999 without a leading zero, read in that one form by the server, the page and lilcaddie. JSON field
names are exactly these. Every change needs the page's token, as every change
on this server does.

- `GET /api/tickets?project=<project id>&state=<state>&q=<text>&after=<place>`
  → 200 `{"tickets": [Listed…], "next": <place or null>}`, newest key first,
  100 a page. `Listed` = `{"key", "title", "state", "assignee" (text or null),
"assigneeInProject" (boolean: whether the ticket's project names the
assignee now; false where there is no assignee), "project": {"id",
"name"}, "changedAt" (a written time), "latestRun"}`. `latestRun` is the
  first of the runs `GET /api/tickets/{key}` gives for the ticket, with the
  fields a run has in `GET /api/runs`, or null where it gives none.
  - `state` is `open`, `in progress` or `done`, written exactly so, and gives
    the tickets in that state; any other text → 400.
  - `q` gives the tickets whose title holds the text, whatever the case of its
    letters, and beside them the ticket whose key the text is, in either case.
    No character of it stands for another. More than 200 characters → 400. A
    `q` that is empty or only spaces asks for nothing. One that holds a
    character a reader would not see → 200 with no tickets.
  - `project`, `state`, `q` and `after` go together: a page holds 100 of the
    tickets asked for.
- `POST /api/tickets` body `{"project", "title", "description"}` → 200
  `{"key": "T-1"}`. 400 bad title or description; 404 no such project for
  this caller; 409 the project holds 5,000 tickets; 413 body past 64 KiB.
- `GET /api/tickets/{key}` → 200 `Listed` and `"description"`, `"madeBy"`,
  `"madeAt"`, `"changedAt"` (written times as the server writes every time),
  `"version"`, `"runs"`: a list in which each run has the fields a run has in
  `GET /api/runs` (`checkout`, `repository` and the run's own). 404 for a key
  of another form, a ticket that does not exist, and one the caller does not
  see.
- `POST /api/tickets/{key}` body `{"version", "title", "description",
"state"}` → 204. 400 bad title, description or state; 404; 409 where the
  version is not the ticket's.
- `POST /api/tickets/{key}/state` body `{"state"}` → 204: the ticket has that
  state, whatever version it was at, and its version is one higher. It takes
  no `version` and is never answered 409. A ticket already in the state is
  left as it is, version too, with nothing recorded, and is answered 204 all
  the same. 400 where `state` is none of the three; 404. Administrator or
  member; the reader gets 403.
- `GET /api/tickets/{key}/activity` → 200 `{"activity": [{"at", "who",
"kind", "what"}]}`: the rows the record of use holds about the ticket,
  newest first, at most 100. `at` is a written time; `who` is as the record
  of use names a caller, or null where nobody did it; `kind` is one of
  `ticket-made`, `ticket-changed`, `ticket-assigned`, `ticket-run-added`,
  `ticket-run-removed`; `what` is the key, and for a run the key followed by
  `, run <run id> of checkout <checkout id>`. 404 as for the ticket itself.
  Whoever may read the ticket may read this, the reader too.
- `POST /api/tickets/{key}/assignee` body `{"email": <text or null>}` → 204.
  400 where `email` is neither null nor an email address; 404; 409 where the
  ticket's project does not name that address.
- `POST /api/tickets/{key}/deletion` no body → 204; 404. An administrator's
  alone: a member gets 403, the reader 403.
- `GET /api/tickets/{key}/runs/addable` → 200 `{"runs": […]}`, runs as above; 404. Administrator or member; the reader gets 403.
- `POST /api/tickets/{key}/runs` body `{"checkout", "run"}` → 204. 404 no such
  ticket, or no such run among the project's; 409 the run is on the ticket;
  409 the ticket has 200 runs.
- `POST /api/tickets/{key}/runs/removal` body `{"checkout", "run"}` → 204;
  404 no such ticket.
- `GET /api/checkouts/{checkout}/runs/{run}` gains `"tickets": [{"key",
"title"}]`, those the caller may read, lowest key first.
- Who may call what: every signed-in caller, the reader too, may `GET`
  `/api/tickets`, `/api/tickets/{key}` and `/api/tickets/{key}/activity`;
  `POST /api/tickets/{key}/deletion` is an administrator's alone; every other
  address under `/api/tickets` is an administrator's or a member's. A member
  is given only the tickets of the projects that name them, and any other is
  answered 404.
- The reader's key gets 403 for every `POST` under `/api/tickets`; nobody
  signed in gets 401 for every address under it.
- A run whose first record names a ticket that is `open` puts that ticket
  `in progress`, at the next version, when the run is added to it. The record
  of use holds that as a `ticket-changed` whose `who` is null, after the
  `ticket-run-added` that names nobody either. A ticket that is `in progress`
  or `done` stays as it is, and so does one the run is not added to. A run
  added by `POST /api/tickets/{key}/runs` changes no state.
- A change by `POST /api/tickets/{key}/state` is a `ticket-changed` in the
  record of use, as a change by `POST /api/tickets/{key}` is.
- The record of use names a ticket by its key in the row's `subject`, as an
  account's row names its address; `ticket-run-added` and
  `ticket-run-removed` also give the run's id in the row's detail, where the
  record of use has one. Read `access/UseRecord.kt` for the row's real
  columns before asserting on them.
- A run's first record names a ticket by the field `ticket` (a key) in the
  payload of its first `run.started` event.

## The page

- Addresses: `/tickets`, `/tickets?project=<project id>`, `/tickets/<key>`,
  `/board`, `/board?project=<project id>`, `/needs-you`,
  `/needs-you?project=<project id>`. The server gives the page at `/board`
  and `/needs-you` to anybody, as at its other addresses.
- The navigation's area is named "Tickets" and comes after "Projects". The
  areas "Needs you" and "Board" come first, in that order, before
  "Projects", and every role is shown both. Whoever signs in as an
  administrator or a member is sent to the Board; the reader's key to
  Repositories, as before.
- The Board has four columns, named "Ready", "Agent working", "Needs you" and
  "Done". A ticket's column comes from its `state` and its `latestRun`:
  - `open` → Ready; `done` → Done.
  - `in progress` → Needs you where the latest run's `mark` is
    `not verified`, or its `state` is `escalated`, `failed`, `aborted` or
    `completed`; otherwise Agent working, which also holds a ticket in
    progress with no run and one whose latest run is `active` or `paused`.
- Needs you is worked out on the page and held nowhere: no state stands for
  it, no card can be put there, and the server is never asked to put a ticket
  there. Putting a card in Ready, Agent working or Done sends
  `POST /api/tickets/{key}/state` with `open`, `in progress` or `done`. A
  card dropped on a column whose state its ticket has already sends nothing.
- "Accept as done" sends `POST /api/tickets/{key}/state` with `done`. It is
  offered where the ticket is `in progress`, its latest run `completed` and
  that run's `mark` not `not verified`: on the Board's card, on the Needs you
  page and on the ticket's own page.
- The title of a card on the Board is a button that opens the ticket in a panel
  at the side, a dialog that asks for `GET /api/tickets/{key}` and, where the
  ticket has a run, for the record of the latest. It offers "Close", "Open the
  ticket", and to an administrator and a member "Hand to an agent" on a ticket
  in Ready and "Accept as done" where the card offers it. The panel sends no
  change itself: the Board does what was asked for once the panel has closed.
- "Hand to an agent" opens a dialog that shows
  `lilcaddie start feature --goal "<what to build>" --ticket <key>` with a
  button "Copy the command". It asks the server for nothing. On the Board it
  stands on the cards in Ready; on a ticket's page it stands always.
- The Board and the Needs you page read `GET /api/tickets` page after page, at
  most five pages, and say so where older tickets were left out. The Needs
  you page lists the tickets the Board would place in Needs you.
- A ticket's page shows where the ticket stands as the Board would place it,
  taking the first of its `runs` as the latest, with one sentence of why. The
  phases of its runs, read from the records of the ten latest at most, and
  its activity, read from `GET /api/tickets/{key}/activity`, are each asked
  for only once their button is pressed.
- Only an administrator and a member are shown a control that changes a
  ticket: moving a card, "Accept as done", "Hand to an agent" and "New
  ticket". The reader sees the cards and the lists without them.
- Visible words tests may rely on: the heading "Tickets"; a ticket is made with
  "New ticket", on the Board and on the Tickets page, in a dialog with fields
  labelled "Project", "Title" and "Description" and a button "Make the ticket";
  on a ticket's page "Edit", which shows the fields "Title", "Description" and
  "State" with the buttons "Save" and "Cancel"; the chooser "Overseen by" whose
  first choice is "Nobody"; the buttons "Add a run", "Remove <run id>" (each
  run's own accessible name), and "Delete…" in the menu "More for this ticket";
  the dialog's confirming button "Delete the ticket"; the states are shown as
  "Open", "In progress", "Done"; beside a former member: "no longer in the
  project"; with no runs: "No runs work on this ticket yet."; on a run's page
  the heading "Tickets"; on a project's page the link "Tickets of this project".
- Visible words of the Board and what came with it: the headings "Board" and
  "Needs you"; the four columns' names; on a card the buttons "Hand to an
  agent" (accessible name "Hand to an agent: <key>"), "Accept as done"
  ("Accept as done: <key>") and the menu "Move <key>", which holds "Move to
  Ready", "Move to Agent working" and "Move to Done" without the one the
  ticket is in; above the columns "Search this board" and the link "See as a
  list"; on the Needs you page the link "See what the run did" and, with nothing
  waiting, "Nothing waits for you"; on the Tickets page the field "Search by
  title or key", the choices of a state whose first is "Any state", the link
  "See as a board" and the column "Latest run"; on a ticket's page the heading
  "Activity", and the buttons "Show the phases of each run" and "Show the
  activity".
- The Tickets page keeps what it was asked for in its address: `state` and `q`,
  beside `project`, as `GET /api/tickets` names them.
- `ClubhouseApi` gains `tickets(project?, after?)`, `makeTicket`, `ticket`,
  `changeTicket`, `assignTicket`, `deleteTicket`, `addableRuns`,
  `addRunToTicket`, `removeRunFromTicket`.
- For the Board it gains `moveTicket(key, state)` and `ticketActivity(key)`,
  and `tickets(project?, after?, filter?)` takes a filter of `state` and `q`.
  A listed ticket read from a server that gives no `changedAt` or `latestRun`
  has null for each.

## lilcaddie

- `StartRunOptions.ticket?: string`. `startRun` with a key puts `ticket` in the
  payload of `run.started`; without one the payload has no such field.
- A key of another form: `LilCaddieError` with code `E_INVALID_INPUT`, and no
  run is started.
- The status text holds the line `**Ticket:** T-12` after the goal's line,
  and no such line for a run that names none.
- A record at `results` keeps `ticket` in the payload of `run.started`.
- `lilcaddie start <loop> --goal <text> --ticket <key>`; the MCP tool
  `loop_start` takes `ticket`.
- `ticketKeyIn(text: string): string` and `namedTicket` stay inside
  `@lilcaddie/core`: the command line and the MCP tool pass the text they were
  given to `startRun`, which checks it. Only `TICKET_KEY_FORM`, the sentence
  that says what a key looks like, is exported, for the MCP tool to repeat.
