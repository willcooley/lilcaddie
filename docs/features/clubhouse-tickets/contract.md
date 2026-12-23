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

## The server's addresses

A key is `T-` and a whole number from 1 to 999,999,999 without a leading zero, read in that one form by the server, the page and lilcaddie. JSON field
names are exactly these. Every change needs the page's token, as every change
on this server does.

- `GET /api/tickets?project=<project id>&after=<place>` → 200
  `{"tickets": [Listed…], "next": <place or null>}`, newest key first, 100 a
  page. `Listed` = `{"key", "title", "state", "assignee" (text or null),
"assigneeInProject" (boolean: whether the ticket's project names the
assignee now; false where there is no assignee), "project": {"id",
"name"}}`.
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
- The reader's key gets 403 for every `POST` under `/api/tickets`; nobody
  signed in gets 401 for every address under it.
- The record of use names a ticket by its key in the row's `subject`, as an
  account's row names its address; `ticket-run-added` and
  `ticket-run-removed` also give the run's id in the row's detail, where the
  record of use has one. Read `access/UseRecord.kt` for the row's real
  columns before asserting on them.
- A run's first record names a ticket by the field `ticket` (a key) in the
  payload of its first `run.started` event.

## The page

- Addresses: `/tickets`, `/tickets?project=<project id>`, `/tickets/<key>`.
- The navigation's area is named "Tickets" and comes after "Projects".
- Visible words tests may rely on: the heading "Tickets"; the form's heading
  "Make a ticket" with fields labelled "Project", "Title", "Description" and a
  button "Make the ticket"; on a ticket's page the fields "Title",
  "Description", "State" with a button "Save", the chooser "Assignee" whose
  first choice is "Nobody", the buttons "Add a run", "Remove <run id>" (each
  run's own accessible name), "Delete"; the dialog's confirming button
  "Delete the ticket"; the states are shown as "Open", "In progress", "Done";
  beside a former member: "no longer in the project"; with no runs: "No runs
  work on this ticket yet."; on a run's page the heading "Tickets"; on a
  project's page the link "Tickets of this project".
- `ClubhouseApi` gains `tickets(project?, after?)`, `makeTicket`, `ticket`,
  `changeTicket`, `assignTicket`, `deleteTicket`, `addableRuns`,
  `addRunToTicket`, `removeRunFromTicket`.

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
