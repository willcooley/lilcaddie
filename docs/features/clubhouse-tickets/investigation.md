# Clubhouse tickets — investigation

Paths under "server" are relative to `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, those under "page" to `apps/clubhouse-web/src/app/`, and those under "core" to `packages/core/src/`.

## How it works today

**Nothing holds a ticket.** `git grep -il ticket -- apps packages` finds the word in seven files, none of them in `apps/clubhouse-api` or `apps/clubhouse-web`: three tests of core that use it in a goal's text, a skill of the `teach` flow, and two sections of the guide. No table, route, page or option is named for one.

**Projects, and who sees what.** `project/ProjectStore.kt` holds `projects`, `project_repositories` and `project_people` (migration `V4__people_and_projects.sql`). A repository is in at most one project; a project names people by email address in lower case. Every change first takes `lock table projects in share row exclusive mode` (`lockAgainstChanges`), counts against a limit (200 projects, 200 repositories, 500 people), writes, and adds its row to the record of use in the same transaction. `project/Membership.kt` limits a read to what `seenBy` sees: `Caller.seenBy` (server, `access/Caller.kt`) is the email address of a member and null for an administrator or a key. `projectsSeenBy` and `checkoutsSeenBy` add an `exists (…)` on `project_people` to a select that ends in a condition. A project that does not name the member and one that does not exist are both answered by `NO_SUCH_PROJECT`, 404.

**Who may call what.** `access/AccessRules.kt` names each address with the roles that may call it and refuses every other (`anyRequest().denyAll()`). Today `GET /api/projects` and `GET /api/projects/*` are for administrators and members, every other address under `/api/projects` for administrators, and the reader's key reads `/api/checkouts…` and `/api/runs` only. A refusal by role is answered 403 by `NotAllowed`, which adds "refused" to the record of use; no session, or no page token, is 401. The addresses at which the server serves the page's document are listed twice: in `PAGE` there, and in `install/PageRoutes.kt` (`document`).

**Bodies.** `http/Bodies.kt`: `bodyOf` reads at most 8 KiB and one byte more, gives JSON null where the body is no object and no value where it is too long. `ProjectRoutes` answers both as 400, through `textIn(json.bodyOf(request), "name")`. `bodyTooLong` exists for 413 and `PasswordRoutes` uses it. `http/Names.kt`: `isName` takes a text that is not blank, is at most 200 characters and holds nothing a reader would not see (`isUnseen`: control and format characters, half pairs, line and paragraph separators).

**Runs.** A run is a row of `runs`, keyed by `(checkout_id, id)` (`V1__checkouts_and_records.sql`). `record/RecordStore.kt` `keep` locks the checkout, then inserts the row or, `on conflict`, updates it; nothing there tells a run's first record from a later one except `isLatest` and `continuesHeld`, which read the row before. `record/RecordRoutes.kt` `kept` reads the body with `readRecord`, checks it with `checkRecord`, and calls `keep`. `open` gives `OpenedRun`: id, loop, level, goal, state, mark, times and `phases`, through `RepeatCheck.check`, which reads the record again. `record/RunView.kt` `runPhases` reads `phase` and `results` out of event payloads with `textIn`, and says that what a payload holds is not part of the record's format, so a field that is missing shows nothing.

**What a record may hold.** `record/ReceivedRecord.kt` refuses a record whose run has a field other than `id`, `loop`, `loopHash`, `status`, `startedAt`, `endedAt` and, at `full`, `goal` (`objectOf`: "a field that level or format does not name"). An event's `payload` is any object. So a new fact about a run can reach the server only inside an event's payload.

**How a run starts.** core `engine/runs.ts` `beginRun` inserts the row of `runs` and emits `run.started` with `loop`, `version`, `hash`, `goal`, `harness`, `pins`, and `invariants`, `head` and `tree` where there are any. `StartRunOptions` (core `engine/context.ts:300`) has `goal`, `harness`, `force` and `cursorId`. The command line's `start` takes `--goal`, `--force` and `--worktree` (`lilcaddie start --help`); the MCP tool `loop_start` (`apps/mcp/src/server.ts:332`) takes `loop`, `goal` and `worktree` in a strict object. `engine/describe.ts:459` writes the line `**Goal:**` of the status from `run.goal`. `engine/attach.ts` `startCommit` shows how a value is read back from the `run.started` event: the first event of that kind of the run, its payload parsed with a zod schema.

**What leaves the machine.** core `forward/kept_fields.ts` `KEPT_FIELDS` lists, for each kind of event, the payload fields a record keeps at `results`. For `run.started` they are `loop`, `hash`, `head` and the three `pins`. At `full` the whole payload goes.

**The record of use.** `access/UseRecord.kt`: `UseKind` names each kind by the text the storage knows, and `use_record.kind` has a check constraint listing the same texts, which `V5__accounts.sql` replaced to add six. `who` may be null and is at most 254 characters; `what` is cut to 500.

**The page.** `addresses.ts` lists the areas of the navigation bar (`AREAS`), each with the roles and the ways of signing in that see it, and builds every address. `routes.ts` gives each page its route, title and area. `clubhouse_api.ts` checks every answer with a zod shape and turns a refusal into a `ServerProblem` carrying the server's reason for 400, 403, 404, 409, 429 and 503; `isTooLarge` knows 413. `projects_page.ts` is a list with a form that makes one; `project_page.ts` changes one and asks before removing through `remove_dialog.ts`; `run_rows.ts` is the table of runs every list of runs shows; `show_more.ts` adds a page of rows; `written_text.ts` shows a text people wrote. `project_rules.ts` `mayChangeProjects` is true for an administrator only.

**How it is tested.** Server: a class extends `CompanyServerTest` or `AccountServerTest` (`src/test/kotlin/…/testing/`), which extend `ServerTest`: the whole server through MockMvc over a real PostgreSQL in a container, emptied before each test. `project(…)`, `signedInAs(…)`, `sent(…)`, `said(…)` and `count(…)` come with `CompanyServerTest`; `checkoutIn`, `heldRunIn`, `runsIn` and `projectIn` in `testing/HeldRuns.kt` write runs and projects straight into the storage; `linked()`, `send(…)` and `madeRecord(…)` send a real signed record. Page: `*_page.test.ts` beside each page, with `RouterTestingHarness`, `HttpTestingController`, an interceptor that answers `GET /api/session`, the helpers of `src/testing/page_parts.ts`, and axe.

**Where a document and the code disagree**

- `docs/products/clubhouse-control-plane/scope.md` lists tickets under "Out of the first version". The owner's request of 21 December 2026 overrides it; `docs/features/clubhouse-accounts/idea.md` says tickets follow accounts.
- The comment on `PROJECTS_READ` in `AccessRules.kt` says "The reader key reads none", of projects. The specification lets the reader read tickets, which name their project.
- `V4__people_and_projects.sql` says of the record of use "sign-ins, refused sign-ins, changes to projects and requests refused to a signed-in caller". Changes to tickets will be in it too; an applied migration cannot be edited.

## Relevant code

To change, server:

- `access/AccessRules.kt` — `PAGE`, and the rules for the new addresses.
- `install/PageRoutes.kt` — `document`: the addresses of the page's document.
- `access/UseRecord.kt` — `UseKind`: the new kinds.
- `record/RecordStore.kt` — `keep`: the one place that knows a run's row is being written; where a run that names a ticket is added to it.
- `record/RecordRoutes.kt` — `open`, `OpenedRun`: the tickets a run is on.
- `src/main/resources/db/migration/` — a `V6`, for the new tables and the wider list of kinds.

To change, page:

- `addresses.ts` — a Tickets area, and the addresses of its pages.
- `routes.ts` — the two new routes.
- `clubhouse_api.ts` — the shapes and the calls.
- `project_page.ts` — the link to the project's tickets.
- `run_page.ts` — the tickets a run is on.

To change, lilcaddie:

- core `engine/context.ts` — `StartRunOptions`.
- core `engine/runs.ts` — `beginRun`: the payload of `run.started`.
- core `engine/describe.ts` — the status.
- core `forward/kept_fields.ts` — `KEPT_FIELDS['run.started']`.
- `apps/cli/src/` — the `start` command and its help.
- `apps/mcp/src/server.ts` — `loop_start`.

To reuse, not write again:

- server `project/Membership.kt` — `projectsSeenBy`, for which tickets a member reads.
- server `project/ProjectStore.kt` — `NO_SUCH_PROJECT`; `lockAgainstChanges` is private to it.
- server `http/Bodies.kt` `bodyOf`, `bodyTooLong`; `http/Names.kt` `isName`, `isUnseen`; `http/Paging.kt` `pageOf`, `PAGE_SIZE`; `http/Refusal.kt` `Refusal`, `answerTo`; `json/JsonFields.kt` `textIn`; `access/EmailAddress.kt` `emailAddressIn`; `time/WrittenTime.kt` `WRITTEN_TIME`, `instantIn`; `time/ServerClock.kt` `now`, `stored`.
- server `record/RunView.kt` — how a payload field is read without trusting it.
- page `run_rows.ts` `RunRows`, `show_more.ts` `ShowMore` and `loadMore`, `remove_dialog.ts` (the model of a dialog that asks), `written_text.ts` `WrittenText`, `heading_focus.ts` `tryAgainFocusing`, `page_help.ts`, `icon.ts`.
- core `engine/attach.ts` — `startCommit`, the model for reading a value back from `run.started`.

Tests that show how the area is tested: server `project/ProjectsTest.kt`, `project/MembersProjectsTest.kt`, `project/ProjectRunsTest.kt`, `access/AccountUseRecordTest.kt`; page `projects_page.test.ts`, `project_page.test.ts`, `people_page.test.ts`; core `forward/record.test.ts`.

## Constraints

- (a) Server and page group source by the part of the product: `project/ProjectStore.kt`, `access/AccountRoutes.kt`. The page keeps every source file in one folder, `apps/clubhouse-web/src/app/`: `projects_page.ts`, `remove_dialog.ts`.
- (b) A server test sits in the same package under `src/test`: `src/test/kotlin/…/project/ProjectsTest.kt` for `src/main/kotlin/…/project/ProjectRoutes.kt`. A page test sits beside its file: `projects_page.test.ts` beside `projects_page.ts`. Core does the same: `forward/record.test.ts` beside `forward/record.ts`.
- (c) Kotlin files are named in upper camel case for what they hold: `ProjectStore.kt`, `ProjectRoutes.kt`. TypeScript files are in lower case with underscores, a page ending in `_page`: `project_page.ts`, `run_rows.ts`. Migrations are `V<number>__<words>.sql`.
- (d) Server code more than one package uses lives in `http/`, `json/` and `time/`: `http/Refusal.kt`, `time/WrittenTime.kt`. Test helpers live in `src/test/kotlin/…/testing/`. Page test helpers live in `apps/clubhouse-web/src/testing/`.
- (e) On the server, `project` imports `access`, `http`, `run` and `time`; `record` imports `checkout` and `access`; `access` imports none of `project`, `record` or `checkout` but for `AccessRules`. In lilcaddie, `core` imports `shared` and never the reverse; apps import packages.
- An applied migration is never edited: a change to the storage is a new file.
- Every state change in lilcaddie is one transaction of a ledger event and its projection, and the `events` table is not to be changed (AGENTS.md). A payload is JSON inside it, so a new field of a payload changes no table.
- A JSON answer is a Kotlin data class; a refusal is a `Refusal` with a reason that says what to do.
- Every change on the server is a `POST` with the page's token; removal is a `POST` to `…/removal`, since a body names what is removed.
- A list an answer holds is bounded: either a fixed most, or pages of `PAGE_SIZE`.
- The page's policy allows no markup from data (`require-trusted-types-for 'script'`), and Angular's interpolation escapes text.
- The whole server suite needs Docker for PostgreSQL.

## Unknowns

- Whether the command line's `start` is defined in `apps/cli/src/cli.ts` or in a file under `apps/cli/src/commands/`: a search for `'start'` found neither. To find out: search for `--goal`'s reading in `apps/cli/src`.
- Whether the viewer (`packages/viewer`) shows a run's start in a way that would show the key without a change. Not read.
- Whether `routing.ts`, which also begins runs (`loop_route`), should carry a key. The specification names the command line and `loop_start` only.
- How long the list of a project's 5,000 tickets takes to page through on a real installation. Not measured.
