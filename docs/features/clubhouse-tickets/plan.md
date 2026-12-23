# Clubhouse tickets — plan

In this document `A/` stands for `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, and `W/` for `apps/clubhouse-web/src/app/`. Every `Files:` line gives whole paths.

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. Tickets have no place yet, and get a package of their own on the server beside `project/`, and pages of their own beside `projects_page.ts`. AC-42 to AC-44 land in `RecordStore.keep`, the one place a run's row is written; AC-46 in `RecordRoutes.open`; AC-47 to AC-50 in `beginRun`, `KEPT_FIELDS`, the status, the `start` command and `loop_start`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. The risk that a checkout fills the record of use is bounded for one ticket by AC-43 and left, for the server as a whole, to the follow-up on limits the security review of accounts proposed; no task here covers it. The risk that the accounts branch changes under this one is covered by where the branch is cut, not by a task.
- research.md against investigation.md: OPT-1 with OPT-3 fits. A payload may hold a new field without a change to any table, and `KEPT_FIELDS` is the one list that decides what leaves at `results`. The version carried in the body fits the page's handling of 409. No conflicts.
- investigation.md against itself: it names `access` as importing none of the feature packages but for `AccessRules`. The new package imports `access`, `project`, `http`, `json` and `time`, and `record` imports it; nothing it imports will import it back.
- Unknowns carried forward: the `start` command is in `apps/cli/src/commands/run.ts`, found since. Routing (`loop_route`) is left without a key, as the specification names the command line and `loop_start` only. The viewer is left as it is. How long 5,000 tickets take to page through is not measured; the list reads 101 rows by an index.

## Approach

The storage and the record of use's new kinds come first, since everything on the server reads them. The store follows, then its routes and the record's side, which do not touch each other's files and can be built at the same time. The page's client and addresses come before its two pages, which can be built at the same time, and the wiring of routes and of the two existing pages comes last. lilcaddie's side is apart from all of it: core first, then the command line and the MCP server. U-1, U-5 and U-9 can start together; U-3 and U-4 together after U-2; U-6 and U-7 together after U-5; U-11 at any time.

A ticket is addressed by its key, `T-12`, on the page and in the server's addresses. What the server takes and gives:

| Address                                | Who                   | Takes                                      | Gives                                                                                                 |
| -------------------------------------- | --------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `GET /api/tickets`                     | anyone signed in      | `project` and `after`, both optional       | `tickets`: `key`, `title`, `state`, `assignee`, `assigneeInProject`, `project` (`id`, `name`); `next` |
| `POST /api/tickets`                    | administrator, member | `project`, `title`, `description`          | `key`; 400; 404; 409; 413                                                                             |
| `GET /api/tickets/{key}`               | anyone signed in      |                                            | as a row of the list, with `description`, `madeBy`, `madeAt`, `changedAt`, `version` and `runs`; 404  |
| `POST /api/tickets/{key}`              | administrator, member | `version`, `title`, `description`, `state` | 204; 400; 404; 409; 413                                                                               |
| `POST /api/tickets/{key}/assignee`     | administrator, member | `email`, a text or null                    | 204; 400; 404; 409                                                                                    |
| `POST /api/tickets/{key}/deletion`     | administrator         | nothing                                    | 204; 404                                                                                              |
| `GET /api/tickets/{key}/runs/addable`  | administrator, member |                                            | `runs`, as a list of runs everywhere gives each; 404                                                  |
| `POST /api/tickets/{key}/runs`         | administrator, member | `checkout`, `run`                          | 204; 400; 404; 409                                                                                    |
| `POST /api/tickets/{key}/runs/removal` | administrator, member | `checkout`, `run`                          | 204; 400; 404                                                                                         |
| `GET /api/checkouts/{c}/runs/{r}`      | as today              |                                            | as today, and `tickets`: `key`, `title`                                                               |

After the code review (`review.md`, R-1 to R-48) the unticked tasks, T-105 onward, answer its findings, each in the unit that owns the file it changes. Two units are new and stand above the units that need them, so their numbers are out of order: U-12 holds what a list of runs is made of in the package `run`, so that `ticket` imports nothing of `record` (R-2), and U-13 holds the one dialog that asks before something is done (R-20). For these tasks U-12 and U-13 can start with U-1, U-5 and U-9; U-2 follows U-12; U-7 follows U-6 and U-13, since it takes words, limits and a rule from `ticket_words.ts`; U-11 can start at any time.

What the review left to choose is planned so: a ticket named with `--worktree` is carried, not refused (R-21, R-23); a description is refused for a control character alone, a carriage return before a line feed being part of a line break and kept as written, and half a surrogate pair refused because the storage cannot hold it (R-3); a key is `T-` and 1 to 999,999,999 on the server and the page as in lilcaddie (R-31); the 200 runs of a ticket are those it shows (R-5); a refused choice of assignee goes back to the ticket's assignee, the alert saying why (R-39); the three dialogs differ in their words and in whether the name is shown as an identifier, so one dialog takes those and each file keeps its words and its opening function (R-20).

A finding that asks only for tests has no task here, since tests are written in their own phase before the build: R-6, R-7, R-8, R-16, R-17, R-22, R-27, R-28, R-47 and R-48, and of R-18 the look test of a ticket's three tones. The tests the other findings ask for beside a change to the code are written there too, among them the rule in `PackageImportsTest` (R-2), the caller of `RecordStore`'s constructor in `RepeatCheckInHeap.kt` (R-4), the block of `run_ticket.test.ts` that holds the export T-176 takes away (R-26), and the test of `ticket_page.test.ts` that keeps a refused person chosen (R-39). Of R-18 besides: T-89 added the tones of a ticket's state and no rule for a field of several lines, which takes what Material gives; the visual check looks at that field and at the choosers in both colour schemes, and T-167 sets the one colour the stylesheet left unsaid (R-44).

A second review followed (`review.md`, R-49 to R-67), and the unticked tasks from T-198 on answer it, in the units that own the files; no unit is new, and U-10 goes on following U-9, whose sentence of what a key looks like it takes (R-52). What it left to choose is planned so: a title is refused for a line break, a tab or a separator of lines at its ends, only the spaces around it being taken away, on the server and on the page (R-53); after a save the form takes the loaded ticket's version only where that is the one sent plus one and the words are those sent, and says otherwise that the ticket was changed meanwhile (R-50); the assignee's chooser is marked `aria-disabled` and stays in the keyboard's reach, a native chooser having no `disabledInteractive` (R-51); the second "Try again" of the Tickets page is worded "Load the projects again" (R-58); the guard of `RunChange` is kept as what Angular offers, with its condition said (R-61); the architecture is corrected by whoever leads the build, as the contract was (R-56, R-66).

Of the second review these ask only for tests, or for a change to a test file, and have no task here: R-49, whose design stays and whose returning repository gets its test; R-55, the deadline and `waiting()` of `TicketsAtOnceTest`; R-57, the name of the test helper `TicketHelp.kt`; and R-65, the name and the answer of a test of `ticket_page.test.ts`. The tests the other findings ask for beside a change to the code are written in that phase too, among them the test that holds the chooser to `disabled` (R-51) and those that press the projects' "Try again" by its name (R-58).

A third review followed (`review.md`, R-68 to R-77), and the unticked tasks from T-230 on answer it, in the units that own the files; no unit is new, and `heading_focus.ts`, which holds what "Try again" does on every page, joins U-6, U-7 going on following it. What it left to choose is planned so: every space separator around a title is taken away, on the server and on the page, since a title ending in a blank nobody sees serves nobody (R-68); asking again for a part of a page is held once, beside `tryAgainFocusing`, and forgets its wish where the load failed (R-69, R-72); a choice of assignee put back because a change was on its way is said in the form's status and the chooser is dimmed meanwhile, and a closed chooser that assigns at each key press stays as the page has always been, the README saying so (R-74); the guide's row for `start` is held by a test to the one sentence of what a key looks like, since the page's bundle cannot import the engine (R-76). R-70 and R-71 ask only for tests and have no task here: a ticket read after a save one version on with another description, and the focus on the page's heading where the projects come and no form follows.

A fourth review followed (`review.md`, R-78 to R-80, all on the page), and the unticked tasks from T-245 on answer it. What it left to choose is planned so: the status of a choice of assignee put back stays until the next change, worded in the past, since one that goes with the page's being busy is seen for less than a second (R-78); and asking again for a part of a page moves the focus only where nobody holds it (R-80). R-79 asks only for a test, that the chooser given the focus keeps its place in the order of the Tab key, and has no task here.

A fifth review followed (`review.md`, R-81 to R-85), and the unticked tasks from T-248 on answer it. R-81 and R-82 ask only for tests of the server and have no task here: the runs that can be added where a checkout's 50 newest are on the ticket already, and the 400 the routes answer a body with that names no run, holds a name the storage cannot take, has no project, a version past a whole number's range or no description. The status of a choice put back says what is true where an earlier choice is on its way (R-84), and a ticket made while the list is read is shown once it is read again (R-85).

A sixth review followed (`review.md`, R-86 to R-88). All three ask only for tests and have no task here: which 50 runs of a checkout are offered where it has more (R-86), the tie of a ticket's runs, of those that can be added and of the 200 to the ticket's own project where another project lists the repository (R-87), and what a refused key's message repeats of the text it was given: without a secret, on one line and cut at 40 characters (R-88).

A seventh review followed (`review.md`, R-89, R-90, R-91, R-92, R-93, R-94, R-95, R-96, R-97, R-98, R-99). Every one of them asks only for a test, for a change to a test or for a line of `tests.md`, and has no task here, but for one thing the tests written for R-96 showed: the class `danger` on the outlined "Delete" of a ticket's page draws nothing, since that class colours a filled button only, and the button that opens a question is outlined and plain everywhere else (as "Revoke" on a checkout's page); T-252 takes the class away. The button that confirms in the dialog stays filled and danger.

An eighth review followed (`review.md`, R-100, R-101, R-102, R-103). Every one of them asks only for a test or for a line of `tests.md`, and has no task here: tests that compare the reason of each refusal with its exact sentence, a test of the guide's words about `--ticket`, and a count in `tests.md` put right.

A ninth review followed (`review.md`, R-104, R-105, R-106, R-107, R-108, R-109). Those of the page and the server ask only for tests. One of lilcaddie's packages (R-107) asks for words to be put right: a record made from a bundle that lilcaddie did not write could carry any text as the ticket a run names, as it could as the loop's name, where the comment and the README say without condition that the field holds no text of a person's. The field is kept as the others are, and T-253 and T-254 make the two sentences say what is true: the key is checked where a run starts here, and a bundle taken in is kept as it was written.

A tenth review followed (`review.md`, R-110, R-111) and approved. Its Minor findings ask only for tests and have no task here: that a read of the page's client gives up after its limit, which no test held before this work either, for reads, sends or signing out; and that `--ticket` is kept where `--force` is given or no loop is named, options no line of the code joins. Both are left as the review records them, for the owner to see at approval.

The work was then run for real: the server in Docker, the page in a browser, every criterion performed. 64 of the 65 held. What did not, and what the accessibility check (`accessibility.md`) had left open and is cheap to put right with it, is planned in the tasks T-255 to T-265. AC-65 failed in two places: a save refused with 400 on a ticket's page showed the page's own words and not the server's reason, because the page's client keeps a reason of at most 500 characters and this one has 553, and a refused "Add" was said under the whole list of runs, far from the button pressed. The table of tickets lost its State, Assignee and Project columns from view as soon as one title was 200 characters without a space, and a key broke after its hyphen. The server's reason for a refused title is its sentence for a whole request, so the pages refuse themselves, in their own words, a title holding a character that does not show, and the server's sentence is left for what the page cannot foresee. After an assignment, a run added and a run removed a status says so (A11Y-4), which also tells a person at the keyboard that each choice of the chooser was sent (A11Y-1; whether a choice should wait for a button is left to the owner). After a run is removed the focus goes to the next row's "Remove", or to "Add a run" where none is left (A11Y-3). A refused title is marked invalid and tied to its message (A11Y-6), and a link under the heading of the Tickets page leads to the form below the table (A11Y-2).

An eleventh review followed (`review.md`, R-112, R-113, R-114, R-115, R-116), of the page as T-255 to T-265 left it. The tasks T-266 to T-269 answer it: the place of a removed run belongs to its ticket and is forgotten with it; the focus goes back to a refused "Add" only where nobody has taken it elsewhere; and the link "Make a ticket" leaves a click with a modifier key to the browser and, where the page is opened at its address, gives the focus to the form's heading as a click does. The documents the review found behind the code (R-115, R-116) are put right without a task: `accessibility.md` is written anew when that check runs again, and the sentence of this document is corrected.

A twelfth review followed (`review.md`, R-117, R-118, R-119, R-120, R-121, R-122, R-123, R-124) and approved the work. Its findings are Minor and no task answers them: what it found in this document and in `architecture.md` was corrected as the review was written, and the rest stays on record for the owner, among it a failed read of a ticket no longer shown forgetting the place of a run just removed on the ticket now shown.

The security check and the second run for real then stopped the work twice more, and the owner chose one round for both on 2026-12-22. The scanner Trivy reports CVE-2026-118028, Critical, in `tomcat-embed-core` 11.0.27, which Spring Boot 4.2.0 brings; the advisory is of 19 November 2026, and the scanner's list held it only from a download between the two security checks, it is fixed from 11.0.29 on, and the owner approved the upgrade to Spring Boot 4.2.1, which brings 11.0.30 (T-270). On both forms a description the server refuses (a control character that lays nothing out, half a surrogate pair) was answered with the server's sentence for a program, 469 and 553 characters, naming no field; the page now checks a description as the server's `descriptionIn` does and says it in its own words at the field, as it does for a title (T-271 to T-273). And the fault the twelfth review left on record (R-117) is put right with them (T-274). That the application's running text is 13 px where the visual review asks for 16 is the whole application's type scale, not this work's, and is left for a run of its own.

A thirteenth review followed (`review.md`, R-125, R-126, R-127) and approved the work. Its findings are Minor and no task answers them: two sentences of this document were corrected, and the third, a general sentence shown in place of the exact one in a narrow case, stays on record for the owner.

## Work units

### U-1 Storage

Files: `apps/clubhouse-api/src/main/resources/db/migration/V6__tickets.sql`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/UseRecord.kt`, `apps/clubhouse-api/build.gradle.kts`, `apps/clubhouse-api/gradle.lockfile`
Depends on: none

- [x] T-1 [AC-1] [AC-2] [AC-33] Add the table `tickets`, its key a number the storage counts up from 1 and never gives twice, with the project it is in, title, description, state, assignee, version, who made it, when, and when it was last changed (`apps/clubhouse-api/src/main/resources/db/migration/V6__tickets.sql`)
- [x] T-2 [AC-13] [AC-15] Add an index on `tickets` by project and number, for a project's list (`apps/clubhouse-api/src/main/resources/db/migration/V6__tickets.sql`)
- [x] T-3 [AC-35] [AC-36] Add the table `ticket_runs`, keyed by ticket, checkout and run, each row naming a ticket and a run that exist, with when it was added (`apps/clubhouse-api/src/main/resources/db/migration/V6__tickets.sql`)
- [x] T-4 [AC-46] Add an index on `ticket_runs` by checkout and run, for the tickets of a run (`apps/clubhouse-api/src/main/resources/db/migration/V6__tickets.sql`)
- [x] T-5 [AC-51] [AC-52] Widen the check on `use_record.kind` by `ticket-made`, `ticket-changed`, `ticket-assigned`, `ticket-deleted`, `ticket-run-added` and `ticket-run-removed`, as V5 widened it (`apps/clubhouse-api/src/main/resources/db/migration/V6__tickets.sql`)
- [x] T-6 [AC-51] [AC-52] Add the six kinds to `UseKind` (`A/access/UseRecord.kt`)
- [x] T-270 [AC-1] Bring Spring Boot from 4.2.0 to 4.2.1, whose own list names Tomcat 11.0.30, where CVE-2026-118028 is fixed, and write the lock file anew (`apps/clubhouse-api/build.gradle.kts`, `apps/clubhouse-api/gradle.lockfile`)

### U-12 What a list of runs is made of

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/run/HeldRun.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/run/ListedRun.kt`
Depends on: none

- [x] T-105 [R-2] [AC-36] Hold `HeldRun`, `HeldRunOfCheckout`, `RUN_COLUMNS`, `RUN_OF_CHECKOUT_COLUMNS`, `heldRun` and `heldRunOfCheckout` in the package `run`, as `RecordStore.kt` wrote them, importing `time` alone of the server's packages; T-116 takes them out of `record` (`A/run/HeldRun.kt`)
- [x] T-106 [R-2] [AC-36] [AC-41] Hold `ListedRun`, `ListedRunOfCheckout`, `listedRunOfCheckout` and `listedRun`, which `RecordRoutes.kt` wrote as `viewOf`, in the package `run`, importing `time` alone of the server's packages; T-117 takes them out of `record` (`A/run/ListedRun.kt`)

### U-2 Ticket store

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketKey.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketStore.kt`
Depends on: U-1, U-12

- [x] T-7 [AC-2] Add `keyOf`, which writes a ticket's number as its key (`A/ticket/TicketKey.kt`)
- [x] T-8 [AC-17] [AC-18] Add `numberIn`, which reads a key's number, and gives none for a text of another form (`A/ticket/TicketKey.kt`)
- [x] T-9 [AC-1] [AC-3] [AC-4] [AC-5] Add `TicketStore.make`, which locks the project's row, inserts the ticket as "open" with no assignee, and gives its number (`A/ticket/TicketStore.kt`)
- [x] T-10 [AC-9] Refuse in `make` where the project holds 5,000 tickets, counted under that lock (`A/ticket/TicketStore.kt`)
- [x] T-11 [AC-10] Refuse in `make` with `NO_SUCH_PROJECT` where `projectsSeenBy` finds no such project for the caller (`A/ticket/TicketStore.kt`)
- [x] T-12 [AC-13] [AC-14] [AC-16] Add `TicketStore.list`, the tickets of the projects `seenBy` sees through `projectsSeenBy`, newest number first, from a place on, each with its project's name (`A/ticket/TicketStore.kt`)
- [x] T-13 [AC-15] Limit `list` to one project where one is asked for (`A/ticket/TicketStore.kt`)
- [x] T-14 [AC-17] [AC-18] Add `TicketStore.find`, one ticket with all it holds, or none where `seenBy` does not see its project (`A/ticket/TicketStore.kt`)
- [x] T-15 [AC-30] Give with each ticket whether its project still names its assignee (`A/ticket/TicketStore.kt`)
- [x] T-16 [AC-19] [AC-20] [AC-21] Add `TicketStore.change`, one statement that sets title, description and state where the version is the one given, and raises it (`A/ticket/TicketStore.kt`)
- [x] T-17 [AC-24] Answer from `change` that the ticket was changed meanwhile where it exists for the caller at another version (`A/ticket/TicketStore.kt`)
- [x] T-18 [AC-26] Answer from `change`, `assign`, `addRun` and `removeRun` as for no such ticket where `seenBy` does not see its project (`A/ticket/TicketStore.kt`)
- [x] T-19 [AC-27] [AC-28] Add `TicketStore.assign`, which sets the assignee to an address or to nobody (`A/ticket/TicketStore.kt`)
- [x] T-20 [AC-29] Refuse in `assign` an address the ticket's project does not name, read in the statement that writes (`A/ticket/TicketStore.kt`)
- [x] T-21 [AC-31] [AC-32] Add `TicketStore.delete`, which removes the ticket's rows of `ticket_runs` and then the ticket (`A/ticket/TicketStore.kt`)
- [x] T-22 [AC-35] Add `TicketStore.addRun`, which locks the ticket's row and inserts the run (`A/ticket/TicketStore.kt`)
- [x] T-23 [AC-37] Refuse in `addRun` a run that is not of a checkout of a repository the ticket's project lists (`A/ticket/TicketStore.kt`)
- [x] T-24 [AC-38] Refuse in `addRun` a run that is on the ticket (`A/ticket/TicketStore.kt`)
- [x] T-25 [AC-39] Refuse in `addRun` where the ticket has 200 runs, counted under that lock (`A/ticket/TicketStore.kt`)
- [x] T-26 [AC-40] Add `TicketStore.removeRun`, which deletes the row and nothing of the run (`A/ticket/TicketStore.kt`)
- [x] T-27 [AC-36] [AC-45] Add `TicketStore.runsOf`, the runs on a ticket whose checkout's repository the project lists now, most recently received first (`A/ticket/TicketStore.kt`)
- [x] T-28 [AC-41] Add `TicketStore.addableRuns`, the 50 most recently received runs of the project that are not on the ticket (`A/ticket/TicketStore.kt`)
- [x] T-29 [AC-42] [AC-43] Add `TicketStore.addNamed`, which adds a run to the ticket of a number where that ticket's project lists the checkout's repository and the ticket has fewer than 200 runs, and says whether it did (`A/ticket/TicketStore.kt`)
- [x] T-30 [AC-46] Add `TicketStore.ticketsOf`, the key and title of each ticket a run is on that `seenBy` sees (`A/ticket/TicketStore.kt`)
- [x] T-31 [AC-51] Add one row to the record of use, with `UseRecord.add`, in the transaction of each of `make`, `change`, `assign`, `delete`, `addRun` and `removeRun`, naming the caller and the key (`A/ticket/TicketStore.kt`)
- [x] T-32 [AC-52] Add one row to the record of use in `addNamed` where the run was added, naming the key and the run, and nobody (`A/ticket/TicketStore.kt`)
- [x] T-107 [R-2] [AC-36] Read a ticket's runs and the addable runs with `RUN_OF_CHECKOUT_COLUMNS`, `HeldRunOfCheckout` and `heldRunOfCheckout` of the package `run`, so that `TicketStore.kt` imports nothing of `record` (`A/ticket/TicketStore.kt`)
- [x] T-108 [R-5] [AC-39] [AC-43] [AC-45] Count in `add`, against the 200, only the runs `runsOf` would give: those of a checkout whose repository the ticket's project lists now, for a run a person adds as for a run that names the ticket (`A/ticket/TicketStore.kt`)
- [x] T-109 [R-31] [AC-18] [AC-49] Read as a key in `numberIn` only `T-` and a whole number from 1 to 999,999,999 without a leading zero, the form lilcaddie's `ticketKeyIn` takes (`A/ticket/TicketKey.kt`)

### U-3 Ticket routes

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketText.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ticket/TicketRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Names.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccountRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PasswordRules.kt`
Depends on: U-2, U-12

- [x] T-33 [AC-6] Add `titleIn`, which gives a title without the spaces around it where `isName` takes it, and none otherwise (`A/ticket/TicketText.kt`)
- [x] T-34 [AC-7] Add `descriptionIn`, which gives a description of at most 10,000 characters that holds no character `isUnseen` names but a line break or a tab, and none otherwise (`A/ticket/TicketText.kt`)
- [x] T-35 [AC-1] [AC-5] Add `POST /api/tickets`, which reads the body with `bodyOf` and calls `TicketStore.make` (`A/ticket/TicketRoutes.kt`)
- [x] T-36 [AC-6] [AC-7] [AC-23] Answer 400, with what a title and a description may be, where `titleIn` or `descriptionIn` gives none (`A/ticket/TicketRoutes.kt`)
- [x] T-37 [AC-8] Read a body that makes or changes a ticket to at most 64 KiB, answering `bodyTooLong` past it (`A/ticket/TicketRoutes.kt`)
- [x] T-38 [AC-13] [AC-14] [AC-15] [AC-16] Add `GET /api/tickets`, paged with `pageOf` by the number of the last ticket given (`A/ticket/TicketRoutes.kt`)
- [x] T-39 [AC-17] [AC-18] [AC-36] Add `GET /api/tickets/{key}`, answering 404 for a text that is no key as for a ticket the caller does not see (`A/ticket/TicketRoutes.kt`)
- [x] T-40 [AC-19] [AC-20] [AC-21] [AC-24] Add `POST /api/tickets/{key}`, which calls `TicketStore.change` (`A/ticket/TicketRoutes.kt`)
- [x] T-41 [AC-22] Answer 400 where the state is none of "open", "in progress" and "done" (`A/ticket/TicketRoutes.kt`)
- [x] T-42 [AC-27] [AC-28] [AC-29] Add `POST /api/tickets/{key}/assignee`, which reads an address with `emailAddressIn`, or null, and calls `TicketStore.assign` (`A/ticket/TicketRoutes.kt`)
- [x] T-43 [AC-31] Add `POST /api/tickets/{key}/deletion`, which calls `TicketStore.delete` (`A/ticket/TicketRoutes.kt`)
- [x] T-44 [AC-41] Add `GET /api/tickets/{key}/runs/addable` (`A/ticket/TicketRoutes.kt`)
- [x] T-45 [AC-35] [AC-37] [AC-38] [AC-39] Add `POST /api/tickets/{key}/runs`, which calls `TicketStore.addRun` (`A/ticket/TicketRoutes.kt`)
- [x] T-46 [AC-40] Add `POST /api/tickets/{key}/runs/removal`, which calls `TicketStore.removeRun` (`A/ticket/TicketRoutes.kt`)
- [x] T-47 [AC-12] [AC-13] Let every role call `GET /api/tickets` and `GET /api/tickets/*` (`A/access/AccessRules.kt`)
- [x] T-48 [AC-34] Let only an administrator call `POST /api/tickets/*/deletion`, named before the rule for the rest (`A/access/AccessRules.kt`)
- [x] T-49 [AC-11] [AC-25] Let an administrator or a member call every other address under `/api/tickets`, so that the reader is refused by `NotAllowed` (`A/access/AccessRules.kt`)
- [x] T-50 [AC-54] Add `/tickets/**` to `PAGE` (`A/access/AccessRules.kt`)
- [x] T-51 [AC-54] Serve the page's document at `/tickets` and `/tickets/{key}` (`A/install/PageRoutes.kt`)
- [x] T-110 [R-2] [AC-36] [AC-41] Give a ticket's runs and the addable runs with `ListedRunOfCheckout` and `listedRunOfCheckout` of the package `run`, so that `TicketRoutes.kt` imports nothing of `record` (`A/ticket/TicketRoutes.kt`)
- [x] T-111 [R-3] [AC-5] [AC-7] Refuse in `descriptionIn` a control character (`Character.CONTROL`) other than a line break or a tab, in place of every character `isUnseen` names, so that a format character such as the zero-width joiner or a line separator is kept (`A/ticket/TicketText.kt`)
- [x] T-112 [R-3] [AC-5] Take in `descriptionIn` a carriage return that stands directly before a line feed as part of a line break, kept as it was written (`A/ticket/TicketText.kt`)
- [x] T-113 [R-3] [AC-7] Refuse in `descriptionIn` half a surrogate pair, which the storage cannot hold (`A/ticket/TicketText.kt`)
- [x] T-114 [R-30] [AC-1] [AC-6] Count a title in code points in `titleIn`, as `descriptionIn` counts a description, keeping what `isName` asks besides: not blank, and no character `isUnseen` names (`A/ticket/TicketText.kt`)
- [x] T-115 [R-3] [AC-7] [AC-23] Say in the words of the 400 (`WHAT_A_TICKET_SAYS`) what a description may now hold (`A/ticket/TicketRoutes.kt`)
- [x] T-198 [R-54] [AC-1] [AC-5] Add `charactersOf` to `Names.kt` beside `isName`: a text counted in characters as the storage counts them, in code points (`A/http/Names.kt`)
- [x] T-199 [R-54] [AC-1] [AC-5] Count a title and a description with `charactersOf` of `http`; the private one of `TicketText.kt` goes (`A/ticket/TicketText.kt`)
- [x] T-200 [R-54] [AC-1] Count an account's name in `isAccountName` with `charactersOf`, answering as before (`A/access/AccountRoutes.kt`)
- [x] T-201 [R-54] [AC-1] Count a password with `charactersOf` where its length is checked, answering as before (`A/access/PasswordRules.kt`)
- [x] T-202 [R-53] [AC-6] Take away in `titleIn` only the spaces around a title, so that a line break, a tab, a line or paragraph separator or another character `isUnseen` names at either end is refused as one inside is (`A/ticket/TicketText.kt`)
- [x] T-230 [R-68] [AC-6] Take away in `titleIn` every space separator around a title (the space, the no-break space, the ideographic space and the others Unicode calls `Zs`), so that none is kept at an end unseen, a line break, a tab or a separator of lines there still being refused; say so in the function's comment (`A/ticket/TicketText.kt`)

### U-4 Runs that name a ticket

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/NamedTicket.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordCheck.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`
Depends on: U-2, U-12

- [x] T-52 [AC-42] [AC-43] Add `ticketNamedBy`, which reads `ticket` from the payload of a record's first `run.started` with `textIn` and `numberIn`, and gives none where it is missing or no key (`A/record/NamedTicket.kt`)
- [x] T-53 [AC-42] [AC-44] Call `TicketStore.addNamed` in `RecordStore.keep`, in its transaction, only where the run had no row before this record (`A/record/RecordStore.kt`)
- [x] T-54 [AC-43] Keep the record whatever `addNamed` answers (`A/record/RecordStore.kt`)
- [x] T-55 [AC-46] Add `tickets` to `OpenedRun`, from `TicketStore.ticketsOf` (`A/record/RecordRoutes.kt`)
- [x] T-116 [R-2] [AC-36] Take `HeldRun`, `HeldRunOfCheckout`, `RUN_COLUMNS`, `RUN_OF_CHECKOUT_COLUMNS`, `heldRun` and `heldRunOfCheckout` out of `RecordStore.kt`, which imports them from the package `run` (`A/record/RecordStore.kt`)
- [x] T-117 [R-2] [AC-36] Take `ListedRun`, `ListedRunOfCheckout`, `viewOf` and `listedRunOfCheckout` out of `RecordRoutes.kt`, which calls `listedRun` and `listedRunOfCheckout` of the package `run` (`A/record/RecordRoutes.kt`)
- [x] T-118 [R-2] [AC-36] Import `HeldRun` from the package `run` in `RepeatCheck.kt`, the third file of `record` that names it (`A/record/RepeatCheck.kt`)
- [x] T-119 [R-4] [AC-42] Delete `RecordStore`'s constructor of `(database, clock, quota)` with the import of `access.UseRecord` it alone needs; nothing in `src/main` calls it (`A/record/RecordStore.kt`)
- [x] T-120 [R-9] [AC-42] Make `RUN_STARTED` of `RecordCheck.kt` `internal` (`A/record/RecordCheck.kt`)
- [x] T-121 [R-9] [AC-42] Read the first `run.started` in `ticketNamedBy` by that `RUN_STARTED`, in place of the file's own (`A/record/NamedTicket.kt`)

### U-5 The page's client and addresses

Files: `apps/clubhouse-web/src/app/clubhouse_api.ts`, `apps/clubhouse-web/src/app/addresses.ts`, `apps/clubhouse-web/src/app/app.ts`, `apps/clubhouse-web/src/app/icon.ts`, `apps/clubhouse-web/src/app/written_text.ts`
Depends on: none

- [x] T-56 [AC-16] [AC-17] [AC-36] Add the shapes of a listed ticket, a list of tickets and an opened ticket (`W/clubhouse_api.ts`)
- [x] T-57 [AC-54] [AC-55] Add `tickets`, which asks for a page of the list, of one project where one is given (`W/clubhouse_api.ts`)
- [x] T-58 [AC-56] Add `makeTicket` (`W/clubhouse_api.ts`)
- [x] T-59 [AC-58] Add `ticket`, `changeTicket` and `assignTicket` (`W/clubhouse_api.ts`)
- [x] T-60 [AC-60] Add `deleteTicket` (`W/clubhouse_api.ts`)
- [x] T-61 [AC-61] Add `addableRuns`, `addRunToTicket` and `removeRunFromTicket` (`W/clubhouse_api.ts`)
- [x] T-62 [AC-64] Add `tickets` to the shape of a run, empty where the server gives none (`W/clubhouse_api.ts`)
- [x] T-63 [AC-65] Give the server's reason for a 413 too, where it gives one (`W/clubhouse_api.ts`)
- [x] T-64 [AC-53] Add the Tickets area, seen by every role and whichever way people sign in, after Projects (`W/addresses.ts`)
- [x] T-65 [AC-54] [AC-63] Add the route paths and addresses of the Tickets page, of one project's tickets and of a ticket's page (`W/addresses.ts`)
- [x] T-66 [AC-53] Give the Tickets area its icon in the navigation bar (`W/app.ts`)
- [x] T-67 [AC-53] Add the icon `tickets`, from Lucide as the others are (`W/icon.ts`)
- [x] T-122 [R-31] [AC-49] Take as a ticket's key in `TICKET_KEY` only `T-` and a whole number from 1 to 999,999,999 without a leading zero (`W/clubhouse_api.ts`)
- [x] T-123 [R-42] [AC-60] Post `{}` in `deleteTicket`, as every other change with nothing to say does (`W/clubhouse_api.ts`)
- [x] T-124 [R-42] [AC-60] Take the body of `post` and of `change` back to `object` (`W/clubhouse_api.ts`)
- [x] T-125 [R-43] [AC-54] Export `TicketList` (`W/clubhouse_api.ts`)
- [x] T-126 [R-45] [AC-62] Let `WrittenText` be told who wrote the text for its caption, with "the agent or developer" where it is not told, so that `run_page.ts` stays as it is (`W/written_text.ts`)
- [x] T-259 [AC-65] Keep a reason of the server of up to 1,000 characters where 500 were kept, so that its reason for a refused change, 553 characters, is shown beside "Save" in place of the page's own sentence (`W/clubhouse_api.ts`)

### U-6 The Tickets page

Files: `apps/clubhouse-web/src/app/ticket_words.ts`, `apps/clubhouse-web/src/app/tickets_page.ts`, `apps/clubhouse-web/src/app/heading_focus.ts`
Depends on: U-5

- [x] T-68 [AC-54] [AC-58] Add the three states with the words shown for each, and what a title and a description may be (`W/ticket_words.ts`)
- [x] T-69 [AC-54] Add the Tickets page: a table of key, title, state, assignee and project, each key linking to the ticket's page, read with `tickets` (`W/tickets_page.ts`)
- [x] T-70 [AC-55] Add further pages below with `ShowMore` and `loadMore` (`W/tickets_page.ts`)
- [x] T-71 [AC-63] Show only one project's tickets, and say which, where the address names a project (`W/tickets_page.ts`)
- [x] T-72 [AC-56] Show a "Make a ticket" form of project, title and description to an administrator or a person at least one project names, the projects read with `projects` (`W/tickets_page.ts`)
- [x] T-73 [AC-57] Show no form to the reader or to a person no project names (`W/tickets_page.ts`)
- [x] T-74 [AC-65] Show the server's reason beside the form in an alert, keeping what was typed (`W/tickets_page.ts`)
- [x] T-127 [R-1] [AC-30] Hold `NO_LONGER_IN_THE_PROJECT`, the words `ticket_page.ts` has for a former member, in `ticket_words.ts` for both pages (`W/ticket_words.ts`)
- [x] T-128 [R-1] [AC-30] Mark with those words, in the list's Assignee cell, an assignee whose `assigneeInProject` is false, as the ticket's page marks one (`W/tickets_page.ts`)
- [x] T-129 [R-11] [AC-5] [AC-7] Count a description in code points in `isDescription`, as the server counts it and as `new_password_field.ts` counts a password (`W/ticket_words.ts`)
- [x] T-130 [R-30] [AC-1] [AC-6] Count a title in code points in `titleIn`, as the server then counts it (`W/ticket_words.ts`)
- [x] T-131 [R-14] [AC-56] [AC-58] Add `DESCRIPTION_ROWS`, the six rows the field of a description shows on both pages (`W/ticket_words.ts`)
- [x] T-132 [R-14] [AC-56] Give the form's field of a description `DESCRIPTION_ROWS` in place of the bare 6 (`W/tickets_page.ts`)
- [x] T-133 [R-15] [AC-56] [AC-58] Add `mayChangeTickets(api)`, true where the caller's role is one `PROJECTS.seenBy` holds, written as `mayChangeProjects` is (`W/ticket_words.ts`)
- [x] T-134 [R-15] [AC-56] [AC-57] Call `mayChangeTickets` where the page decides whether to ask for the projects (`W/tickets_page.ts`)
- [x] T-135 [R-19] [AC-6] [AC-7] Drop `export` from `LONGEST_TITLE` and from `LONGEST_DESCRIPTION`, which no other file imports (`W/ticket_words.ts`)
- [x] T-136 [R-43] [AC-54] Import `TicketList` in place of `Awaited<ReturnType<ClubhouseApi['tickets']>>` (`W/tickets_page.ts`)
- [x] T-137 [R-34] [AC-55] Ignore "Show more" while the list loads again (`list.isLoading()`), so that a ticket just made is listed (`W/tickets_page.ts`)
- [x] T-138 [R-35] [AC-56] Tell an administrator of a server that holds no project, where the form would stand, to make a project first (`W/tickets_page.ts`)
- [x] T-139 [R-35] [AC-57] Tell a person no project names, in the sentence of the empty list, to ask an administrator to add them to a project (`W/tickets_page.ts`)
- [x] T-140 [R-36] [AC-54] Say in the second paragraph of the page's Help, which stays as every other area's page has one, that a run started with a key is listed only where the ticket's project lists the checkout's repository and the ticket has fewer than 200 runs (`W/tickets_page.ts`)
- [x] T-141 [R-41] [AC-65] Say in the alert, where the projects fail to load, that it is the projects that could not be loaded (`W/tickets_page.ts`)
- [x] T-142 [R-41] [AC-65] Offer "Try again" beside that alert, which asks for the projects again (`W/tickets_page.ts`)
- [x] T-203 [R-53] [AC-6] Take away in the page's `titleIn` only the spaces around a title, as the server then does, leaving any other character at its ends for the server to refuse (`W/ticket_words.ts`)
- [x] T-204 [R-64] [AC-39] [AC-43] Add `MOST_RUNS`, the 200 runs a ticket has at most, beside the other limits the server sets (`W/ticket_words.ts`)
- [x] T-205 [R-64] [AC-43] [AC-54] Write `MOST_RUNS` into the sentence of the Help in place of the bare 200 (`W/tickets_page.ts`)
- [x] T-206 [R-58] [AC-65] Name the button beside the projects' alert "Load the projects again", in its words and so in its accessible name, so that it is told apart from the list's "Try again" where both failed (`W/tickets_page.ts`)
- [x] T-207 [R-59] [AC-56] Give the focus, once the projects have come after that button, to the heading "Make a ticket" in place of the page's heading, or to the page’s heading where no form is shown, by an effect of the page’s own (`W/tickets_page.ts`)
- [x] T-208 [R-63] [AC-56] [AC-65] Empty the title and the description after a ticket was made only where each still holds what was sent, so that text typed while it was being made is kept (`W/tickets_page.ts`)
- [x] T-231 [R-68] [AC-6] Take away in the page's `titleIn` the same space separators around a title as the server does (`W/ticket_words.ts`)
- [x] T-232 [R-69] [R-72] [AC-65] Hold in one function of `heading_focus.ts` what asking again for a part of a page does: it asks the resource again, gives the focus once that load has landed to what the page names then, leaving a control in the order of the Tab key, and forgets the wish where the load failed, so that no later load moves the focus unasked (`W/heading_focus.ts`)
- [x] T-233 [R-69] [R-72] [AC-56] Make "Load the projects again" of that function, in place of the page's own mark and effect, the focus going as before to the heading "Make a ticket" or to the page's heading where no form is shown (`W/tickets_page.ts`)
- [x] T-245 [R-80] [AC-65] Give the focus in `askAgainFocusing` only where nobody holds it by then (the page's body, or nothing), so that a person who went on to another field while the part was asked for again is left there (`W/heading_focus.ts`)
- [x] T-248 [R-85] [AC-56] Remember, where the list of tickets is still being read when a ticket was made, that a read is owed, and read the list again once that read has landed, so that the ticket just made is in the list (`W/tickets_page.ts`)
- [x] T-255 [AC-6] [AC-65] Refuse in `titleIn` a title that holds a character a reader would not see, as the server does, so that both forms say it in the page's own words before anything is sent: "A title has 1 to 200 characters, on one line, and none that does not show." (`W/ticket_words.ts`)
- [x] T-256 [AC-54] Keep all five columns of the table of tickets in view where a title is long: a title wraps, also where it has no space, and a key is never broken (`W/tickets_page.ts`)
- [x] T-257 [AC-56] Put a link "Make a ticket" under the heading of the Tickets page, shown where the form is, which gives the focus to the form's heading (`W/tickets_page.ts`)
- [x] T-258 [AC-65] Mark the Title field of the form that makes a ticket `aria-invalid="true"` while its refusal is shown, and tie it to that message with `aria-describedby` (`W/tickets_page.ts`)
- [x] T-268 [R-114] [AC-56] Leave a click on the link "Make a ticket" with a modifier key or another button than the first to the browser, and give the focus to the form's heading where the Tickets page is opened at the link's address, once the form is shown (`W/tickets_page.ts`)
- [x] T-271 [AC-7] [AC-23] [AC-65] Refuse in `isDescription` of the page what the server's `descriptionIn` refuses (a control character other than a line break or a tab, a carriage return before no line feed, half a surrogate pair), kept alike with `ticket/TicketText.kt` by hand and saying so in a comment, with the sentence "A description has at most 10,000 characters, and none that does not show but a line break or a tab." (`W/ticket_words.ts`)
- [x] T-272 [AC-7] [AC-65] Say a refused description of the form that makes a ticket right under the Description field, mark the field `aria-invalid` and tie it to the refusal by `aria-describedby`, as the Title is; nothing is sent (`W/tickets_page.ts`)

### U-13 The dialog that asks

Files: `apps/clubhouse-web/src/app/asking_dialog.ts`, `apps/clubhouse-web/src/app/remove_dialog.ts`, `apps/clubhouse-web/src/app/switch_off_dialog.ts`, `apps/clubhouse-web/src/app/people_page.ts`
Depends on: none

- [x] T-143 [R-20] [AC-60] Add `AskingDialog` and `askBefore`, copied from no file but made of what the three dialogs share: one dialog that is given the words of its title before the name, the name, whether the name is shown as an identifier, the sentences after the name and the confirming word, opened as an `alertdialog` described by its sentences, and closing with true where the confirming button was pressed (`W/asking_dialog.ts`)
- [x] T-144 [R-20] [AC-60] Keep in `remove_dialog.ts` its words and `askBeforeRemoving(dialog, named)`, which opens `AskingDialog` through `askBefore`; the file's own component goes (`W/remove_dialog.ts`)
- [x] T-145 [R-20] [AC-60] Keep in `switch_off_dialog.ts` its words and `askBeforeSwitchingOff(dialog, name)`, which opens `AskingDialog` through `askBefore` with the name not shown as an identifier; the file's own component goes (`W/switch_off_dialog.ts`)
- [x] T-146 [R-20] [AC-60] Hold the open dialog of the People page as a `MatDialogRef<AskingDialog, boolean>`, since `askBeforeSwitchingOff` now gives that (`W/people_page.ts`)

### U-7 A ticket's page

Files: `apps/clubhouse-web/src/app/ticket_page.ts`, `apps/clubhouse-web/src/app/delete_ticket_dialog.ts`, `apps/clubhouse-web/src/app/run_rows.ts`
Depends on: U-5, U-6, U-13

- [x] T-75 [AC-59] [AC-62] Add the ticket's page: key, title, state, assignee, project, who made it and when, and the description through `WrittenText` (`W/ticket_page.ts`)
- [x] T-76 [AC-30] Say beside an assignee the project no longer names that they are no longer in the project (`W/ticket_page.ts`)
- [x] T-77 [AC-36] Show the runs on the ticket with `RunRows`, with their repository, or say that there are none yet (`W/ticket_page.ts`)
- [x] T-78 [AC-58] Show an editor a form of title, description and state, sent with the version read (`W/ticket_page.ts`)
- [x] T-79 [AC-24] [AC-65] Say, where a change is refused with 409, that somebody changed the ticket meanwhile, keeping what was typed and offering to load it again (`W/ticket_page.ts`)
- [x] T-80 [AC-58] Show an editor a chooser of the assignee from the project's people, read with `project`, with "Nobody" first (`W/ticket_page.ts`)
- [x] T-81 [AC-61] Show an editor "Add a run", which lists the runs `addableRuns` gives and adds the one chosen (`W/ticket_page.ts`)
- [x] T-82 [AC-61] Show an editor a "Remove" button beside each run, named for its run (`W/ticket_page.ts`)
- [x] T-83 [AC-59] Show the reader no form, chooser or button that changes anything (`W/ticket_page.ts`)
- [x] T-84 [AC-60] Add the dialog that names the ticket and asks before deleting, as `remove_dialog.ts` asks (`W/delete_ticket_dialog.ts`)
- [x] T-85 [AC-60] Show an administrator "Delete", which asks through that dialog, deletes, and goes to the Tickets page (`W/ticket_page.ts`)
- [x] T-147 [R-20] [AC-60] Keep in `delete_ticket_dialog.ts` its words and `askBeforeDeleting(dialog, key)`, which opens `AskingDialog` through `askBefore`; the file's own component goes (`W/delete_ticket_dialog.ts`)
- [x] T-148 [R-20] [AC-60] Hold the open dialog of the ticket's page as a `MatDialogRef<AskingDialog, boolean>`, since `askBeforeDeleting` now gives that (`W/ticket_page.ts`)
- [x] T-149 [R-1] [AC-30] Take `NO_LONGER_IN_THE_PROJECT` from `ticket_words.ts` in place of the page's own (`W/ticket_page.ts`)
- [x] T-150 [R-14] [AC-58] Take `DESCRIPTION_ROWS` from `ticket_words.ts` in place of the page's own (`W/ticket_page.ts`)
- [x] T-151 [R-15] [AC-58] [AC-59] Call `mayChangeTickets` for `editor` in place of the rule written out (`W/ticket_page.ts`)
- [x] T-152 [R-12] [AC-24] [AC-58] Keep Save disabled after a save until the ticket loaded again has landed, so that no second Save is sent with the version just used (`W/ticket_page.ts`)
- [x] T-153 [R-12] [AC-58] [AC-65] Give the form, when the ticket loaded again after a save lands, its new version alone, so that what was typed meanwhile is not overwritten; "Load the ticket again" goes on filling every field (`W/ticket_page.ts`)
- [x] T-154 [R-13] [AC-65] Say, where the ticket cannot be loaded again after a save, an assignment, an added run or a removed run that was made, that the change was made and the ticket could not be loaded again, as `projects_page.ts` says with `MADE_NOT_LOADED_AGAIN` (`W/ticket_page.ts`)
- [x] T-155 [R-33] [AC-61] Give the template of the "Change" cell the type of its row, by a directive with `ngTemplateContextGuard` that is generic over the row it is told of; `runs_page.ts` and `checkout_page.ts`, which give no such template, stay as they are (`W/run_rows.ts`)
- [x] T-156 [R-33] [AC-61] Put that directive on the `#removal` template, so that `removeRun` is given the run with its checkout, without the lookup among `rows()` and its branch nothing reaches (`W/ticket_page.ts`)
- [x] T-157 [R-19] [AC-61] Drop `export` from `RunRowContext`, which no other file imports (`W/run_rows.ts`)
- [x] T-158 [R-37] [AC-61] Give the list of runs that can be added an id, which "Add a run" names with `aria-controls` (`W/ticket_page.ts`)
- [x] T-159 [R-38] [AC-58] Disable the assignee's chooser while `changing()` (`W/ticket_page.ts`)
- [x] T-160 [R-39] [AC-29] [AC-65] Put the chooser back to the ticket's assignee where an assignment is refused, the alert saying why, so that the same person can be chosen again (`W/ticket_page.ts`)
- [x] T-161 [R-40] [AC-60] Check `this.destroyed.destroyed` again when the deletion is answered, before going to the Tickets page (`W/ticket_page.ts`)
- [x] T-162 [R-41] [AC-65] Say in the alert, where the project's people fail to load, that it is the people an assignee is chosen from that could not be loaded (`W/ticket_page.ts`)
- [x] T-163 [R-41] [AC-65] Offer "Try again" beside that alert, which asks for the project's people again (`W/ticket_page.ts`)
- [x] T-164 [R-41] [AC-65] Say in the alert, where the runs that can be added fail to load, that it is those runs that could not be loaded (`W/ticket_page.ts`)
- [x] T-165 [R-45] [AC-62] Tell `WrittenText` that an editor of the ticket wrote a description, in place of "the agent or developer" (`W/ticket_page.ts`)
- [x] T-209 [R-50] [AC-24] Keep what a save sent, its version, title, description and state, until the ticket loaded after it lands, through a load that fails and "Try again" (`W/ticket_page.ts`)
- [x] T-210 [R-50] [AC-24] [AC-58] Give the form the version of the ticket loaded after a save only where that version is exactly the one sent plus one and its title, description and state are those sent (`W/ticket_page.ts`)
- [x] T-211 [R-50] [AC-24] [AC-65] Leave the form its version otherwise, say that somebody changed the ticket meanwhile and offer "Load the ticket again", as for a 409, keeping what was typed (`W/ticket_page.ts`)
- [x] T-212 [R-51] [AC-58] Mark the assignee's chooser `aria-disabled` while `changing()` in place of the `disabled` attribute, so that it keeps the keyboard's focus through its own assignment, made or refused, as the page's buttons keep theirs with `disabledInteractive` (`W/ticket_page.ts`)
- [x] T-213 [R-51] [AC-58] Put a choice made in the chooser while another change is on its way back to what it held, sending nothing (`W/ticket_page.ts`)
- [x] T-214 [R-59] [AC-58] Give the focus, once the project's people have come after "Try again", to the assignee's chooser in place of the page's heading, by an effect of the page’s own, which leaves the chooser in the order of the Tab key (`W/ticket_page.ts`)
- [x] T-215 [R-60] [AC-65] Hold a change as on its way until the ticket read again after it has landed or failed, so that no control changes a ticket that is being read again and the page never shows the ticket as it was before a change it made: a load in progress is never replaced by another, so the note of a change is cleared by the load that follows it (`W/ticket_page.ts`)
- [x] T-216 [R-61] [AC-61] Say in the comment of `RunChange` the condition its guard rests on and cannot check: it is to be told the same rows as the table it stands beside is given (`W/run_rows.ts`)
- [x] T-217 [R-62] [AC-41] [AC-61] Ask for the runs that can be added again (`this.addable.reload()`) after a removal that was made, so that an open list offers the run just removed (`W/ticket_page.ts`)
- [x] T-234 [R-69] [R-72] [AC-58] Make the "Try again" of the project's people of that function, in place of the page's own mark and effect, so that a second try that failed leaves nothing that gives the focus to the chooser later (`W/ticket_page.ts`)
- [x] T-235 [R-74] [AC-58] Say in the status of the assignee's form, where a choice was put back because a change was on its way, that the assignee was not changed and why (`W/ticket_page.ts`)
- [x] T-236 [R-75] [AC-65] Make the comment of `changedMeanwhile` say both cases it holds: a save the server refused as made on an old version, and a ticket read after a save that is not as that save left it (`W/ticket_page.ts`)
- [x] T-246 [R-78] [AC-58] Keep the status of a choice of assignee that was put back until the next change is asked for or another ticket is shown, in words that stay true afterwards ("The assignee was not changed, because another change was being made. Choose again."), in place of taking it away when the page stops being busy (`W/ticket_page.ts`)
- [x] T-249 [R-84] [AC-58] Word the status of a choice put back so that it is true where an earlier choice is on its way: "That choice was not sent, because another change was being made. Choose again." (`W/ticket_page.ts`)
- [x] T-252 [R-96] [AC-60] Take the class `danger`, which draws nothing on an outlined button, off the "Delete" of a ticket's page (`W/ticket_page.ts`)
- [x] T-260 [AC-65] Say a refused "Add" right under the "Add a run" button, above the list of runs that can be added, and leave the focus on the "Add" that was pressed (`W/ticket_page.ts`)
- [x] T-261 [AC-58] [AC-61] Say in a status what was done after an assignment ("The ticket was given to <address>." or "The ticket is given to nobody now."), after a run was added ("The run <id> was added.") and after one was removed ("The run <id> was removed."), each until the next change (`W/ticket_page.ts`)
- [x] T-262 [AC-61] Give the focus, after a run was removed, to the "Remove" of the row that took its place, to the last row's where it was the last, and to "Add a run" where no run is left (`W/ticket_page.ts`)
- [x] T-263 [AC-65] Mark the Title field of a ticket's form `aria-invalid="true"` while its refusal is shown, tie it to that message with `aria-describedby`, and show the refusal of a title right under the Title field (`W/ticket_page.ts`)
- [x] T-264 [AC-61] Leave a gap between "Add a run" with its status and the table under it, as between the other parts of the page (`W/ticket_page.ts`)
- [x] T-266 [R-112] [AC-61] Keep the place of a removed run with the ticket it was removed from, so that it is forgotten where another ticket is shown, also while the ticket is being read again, and no focus moves on the other ticket (`W/ticket_page.ts`)
- [x] T-273 [AC-23] [AC-65] Say a refused description of a ticket's editor right under the Description field, marked and tied as the Title is; nothing is sent (`W/ticket_page.ts`)
- [x] T-274 [R-117] [AC-61] A failed read of a ticket no longer shown leaves the place of a run just removed on the ticket now shown alone, so that the focus still goes to the row at that place (`W/ticket_page.ts`)
- [x] T-267 [R-113] [AC-65] Give the focus back to a refused "Add" only where the focus is still on it or nobody holds it, leaving a person who went on to another control there (`W/ticket_page.ts`)

### U-8 Wiring the pages

Files: `apps/clubhouse-web/src/app/routes.ts`, `apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/app/run_page.ts`, `apps/clubhouse-web/src/styles.scss`
Depends on: U-6, U-7

- [x] T-86 [AC-54] Add the routes of the Tickets page and of a ticket's page, in the Tickets area, the second titled by its key (`W/routes.ts`)
- [x] T-87 [AC-63] Add a link to the project's tickets on the project's page (`W/project_page.ts`)
- [x] T-88 [AC-64] Show on a run's page the tickets it is on, each linking to its page, and nothing where there are none (`W/run_page.ts`)
- [x] T-89 [AC-54] [AC-58] Add what the two pages need of the shared styles and no page has yet: the state of a ticket, and a field of several lines (`apps/clubhouse-web/src/styles.scss`)
- [x] T-166 [R-20] [AC-60] Hold the open dialog of the project's page as a `MatDialogRef<AskingDialog, boolean>`, since `askBeforeRemoving` now gives that (`W/project_page.ts`)
- [x] T-167 [R-44] [R-18] [AC-56] [AC-58] Set Material's `select-option-text-color` to `var(--ink)` in a `mat.form-field-overrides`, so that a chooser's choices take their colour from what the stylesheet says (`apps/clubhouse-web/src/styles.scss`)
- [x] T-237 [R-74] [AC-58] Show a chooser marked `aria-disabled` dimmed as a field that is not available, in the tone the theme gives one (`apps/clubhouse-web/src/styles.scss`)

### U-9 lilcaddie: a run names a ticket

Files: `packages/core/src/engine/named_ticket.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/runs.ts`, `packages/core/src/engine/status.ts`, `packages/core/src/engine/describe.ts`, `packages/core/src/forward/kept_fields.ts`, `packages/core/src/forward/README.md`, `packages/core/src/index.ts`, `packages/core/src/engine/attach.ts`, `packages/core/src/engine/cases.ts`, `packages/core/src/engine/README.md`, `packages/core/src/project/beside.ts`
Depends on: none

- [x] T-90 [AC-49] Add `ticketKeyIn`, which gives a text of the form `T-` and a whole number from 1 to 999,999,999 without a leading zero, and throws a `LilCaddieError` that says what a key looks like for any other (`packages/core/src/engine/named_ticket.ts`)
- [x] T-91 [AC-50] Add `namedTicket`, which reads the key back from a run's `run.started`, as `startCommit` reads the commit (`packages/core/src/engine/named_ticket.ts`)
- [x] T-92 [AC-47] Add `ticket` to `StartRunOptions` (`packages/core/src/engine/context.ts`)
- [x] T-93 [AC-47] [AC-49] Check the key with `ticketKeyIn` in `beginRun` before anything is written, and put it in the payload of `run.started` only where one was given (`packages/core/src/engine/runs.ts`)
- [x] T-94 [AC-50] Give the key a run names in the status's view (`packages/core/src/engine/status.ts`)
- [x] T-95 [AC-50] Write a line `**Ticket:**` under the goal where the run names one (`packages/core/src/engine/describe.ts`)
- [x] T-96 [AC-48] Add `ticket` to the fields `run.started` keeps at `results` (`packages/core/src/forward/kept_fields.ts`)
- [x] T-97 [AC-48] Say in the folder's README that the key leaves at `results`, and why (`packages/core/src/forward/README.md`)
- [x] T-253 [R-107] [AC-48] Make the comment on `ticket` say that the key is checked where a run starts on this machine, and that a record made from a bundle taken in keeps the field as that bundle wrote it (`packages/core/src/forward/kept_fields.ts`)
- [x] T-254 [R-107] [AC-48] Say the same in the folder's README where it says why the key leaves (`packages/core/src/forward/README.md`)
- [x] T-98 [AC-49] Export `ticketKeyIn` for the command line and the MCP server (`packages/core/src/index.ts`)
- [x] T-168 [R-25] [AC-50] Add `runStartPayload(conn, runId)`, which gives the parsed payload of a run's first `run.started` as `unknown`, or null where the run has none (`packages/core/src/engine/context.ts`)
- [x] T-169 [R-25] [AC-50] Read the start through `runStartPayload` in `runEntryTree`, which keeps only its own schema (`packages/core/src/engine/context.ts`)
- [x] T-170 [R-25] [AC-50] Read the start through `runStartPayload` in `startCommit`, which keeps only its own schema (`packages/core/src/engine/attach.ts`)
- [x] T-171 [R-25] [AC-50] Read the start through `runStartPayload` in `commitAtStart`, which keeps only its own schema (`packages/core/src/engine/cases.ts`)
- [x] T-172 [R-25] [AC-50] Read the start through `runStartPayload` in `namedTicket`, which keeps only its own schema (`packages/core/src/engine/named_ticket.ts`)
- [x] T-173 [R-21] [R-23] [AC-47] Add `ticket` to `BesideOptions`, which `startBeside` of the command line and `startRunBeside` of the MCP server are given; both callers are in U-10 (`packages/core/src/project/beside.ts`)
- [x] T-174 [R-21] [R-23] [AC-49] Check a key given to `startRunBeside` with `ticketKeyIn` at its top, before the checkout is made, so that a text of another form makes no folder, no branch and no run (`packages/core/src/project/beside.ts`)
- [x] T-175 [R-21] [AC-47] Pass the key to `session.engine.startRun` in `startRunBeside` (`packages/core/src/project/beside.ts`)
- [x] T-176 [R-26] [AC-49] Take the export of `namedTicket` and `ticketKeyIn` out of the package's index, since nothing outside `@lilcaddie/core` imports either (`packages/core/src/index.ts`)
- [x] T-177 [R-46] [AC-50] Add a row for `named_ticket.ts` to the table of files in the folder's README: the form of a ticket's key (`ticketKeyIn`) and the key a run names, read back from its `run.started` (`namedTicket`) (`packages/core/src/engine/README.md`)
- [x] T-218 [R-52] [AC-49] Hold beside `TICKET_KEY` one named sentence of what a key looks like: `T-` and a whole number from 1 to 999999999 with no leading zero (`packages/core/src/engine/named_ticket.ts`)
- [x] T-219 [R-52] [AC-49] Make the hint of `ticketKeyIn` of that sentence, in place of the same words written out (`packages/core/src/engine/named_ticket.ts`)
- [x] T-220 [R-52] [AC-49] Export that one name from the package's index for the MCP server, and nothing else of `named_ticket.ts` (`packages/core/src/index.ts`)
- [x] T-238 [R-76] [AC-49] Make the comment of `TICKET_KEY_FORM` say what is made of it, the hint and what `loop_start` says of `ticket`, and that the guide's row for `start` writes the same words out, held to it by a test (`packages/core/src/engine/named_ticket.ts`)

### U-10 lilcaddie: the command line and the MCP server

Files: `apps/cli/src/commands/run.ts`, `apps/mcp/src/server.ts`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `apps/cli/src/json.ts`, `docs/GUIDE.md`
Depends on: U-9

- [x] T-99 [AC-47] [AC-49] Take `--ticket <key>` in `start`, name it in the usage, and pass it to `startRun` (`apps/cli/src/commands/run.ts`)
- [x] T-100 [AC-47] [AC-49] Take `ticket` in `loop_start`, described with its form, and pass it to `startRun` (`apps/mcp/src/server.ts`)
- [x] T-101 [AC-47] Say in the guide's list of commands what `--ticket` does (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-102 [AC-47] Write the guide's page out again with `pnpm --filter @lilcaddie/viewer docs:site`, never by hand (`site/docs.html`)
- [x] T-178 [R-21] [AC-47] Pass the key of `--ticket` to `startBeside` where `start` is given `--worktree` (`apps/cli/src/commands/run.ts`)
- [x] T-179 [R-21] [R-23] [AC-47] Delete the refusal of `--ticket` given with `--worktree` (`apps/cli/src/commands/run.ts`)
- [x] T-180 [R-21] [AC-47] Take `ticket` in `startApart` of `loop_start`, passed to `startRunBeside` (`apps/mcp/src/server.ts`)
- [x] T-181 [R-21] [R-23] [AC-47] Delete the refusal of `ticket` given with `worktree` (`apps/mcp/src/server.ts`)
- [x] T-182 [R-21] [AC-47] Take "It is not taken together with `worktree`" out of what `loop_start` says of `ticket` (`apps/mcp/src/server.ts`)
- [x] T-183 [R-21] [AC-47] Take the clause that `--ticket` is not taken together with `--worktree` out of the guide's row for `start` (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-184 [R-21] [AC-47] Write the guide's page out again with `pnpm --filter @lilcaddie/viewer docs:site`, never by hand (`site/docs.html`)
- [x] T-185 [R-24] [AC-50] Add `ticket: view.ticket` to the `run` of `statusJson`, so that `lilcaddie status --json` shows the key or null (`apps/cli/src/json.ts`)
- [x] T-186 [R-29] [AC-47] Add `[--ticket <key>]` to the manual's row for `lilcaddie start`, with what it does in the words `commands.ts` uses (`docs/GUIDE.md`)
- [x] T-187 [R-29] [AC-47] Add "with `ticket`, …" to the manual's row for `loop_start`, in the words `commands.ts` uses (`docs/GUIDE.md`)
- [x] T-221 [R-52] [AC-47] [AC-49] Make what `loop_start` says of `ticket` of that sentence of `@lilcaddie/core`, in place of the form written out again (`apps/mcp/src/server.ts`)
- [x] T-222 [R-67] [AC-48] Add the key of the ticket a run was started with to the manual's list of what leaves at `results` (`docs/GUIDE.md`)
- [x] T-223 [R-67] [AC-48] Add the key of the ticket a run was started with to the guide's list of things that leave at `results` that a person may not expect, with the number the list is introduced by (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-224 [R-67] [AC-48] Write the guide's page out again with `pnpm --filter @lilcaddie/viewer docs:site`, never by hand (`site/docs.html`)
- [x] T-239 [R-76] [AC-48] [AC-49] Keep in the guide's row for `start` the words of `TICKET_KEY_FORM` written out, which `docs.test.ts` holds to the engine's sentence: the guide's sections are bundled for a browser, where nothing of `@lilcaddie/core` can be imported (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-240 [R-77] [AC-48] Say in the guide's list of what leaves at `results` "what `--ticket`, or `ticket` of `loop_start`, named", as the manual does (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-241 [R-76] [R-77] [AC-48] Write the guide's page out again with `pnpm --filter @lilcaddie/viewer docs:site`, never by hand (`site/docs.html`)

### U-11 Documents

Files: `apps/clubhouse-api/README.md`, `docs/products/clubhouse-control-plane/scope.md`, `apps/clubhouse-web/README.md`, `docs/features/clubhouse-tickets/contract.md`, `docs/features/clubhouse-tickets/architecture.md`
Depends on: none

- [x] T-103 [AC-1] [AC-25] [AC-34] [AC-42] Add a section "Tickets" to the server's README: who may do what, how a run comes to be on a ticket, the limits, and what the record of use gains (`apps/clubhouse-api/README.md`)
- [x] T-104 [AC-1] Say in the product's scope that tickets are built, with the date of the owner's request, where it lists them as left out (`docs/products/clubhouse-control-plane/scope.md`)
- [x] T-188 [R-3] [AC-5] [AC-7] Say in the server README's row of limits what a description may hold: any character but a control character, with a line break, written with a carriage return before it or without, and a tab allowed (`apps/clubhouse-api/README.md`)
- [x] T-189 [R-5] [AC-39] [AC-45] Say in the server README that the 200 runs of a ticket are those it shows, so that the runs of a repository its project lists no longer do not count (`apps/clubhouse-api/README.md`)
- [x] T-190 [R-31] [AC-49] Say in the server README that a key is `T-` and a whole number from 1 to 999,999,999, for the server as for lilcaddie (`apps/clubhouse-api/README.md`)
- [x] T-191 [R-32] [AC-16] [AC-30] Say in the server README what the reader's key is given of a ticket's project: its id and name, and whether it names the assignee (`apps/clubhouse-api/README.md`)
- [x] T-192 [R-10] [AC-53] Name Tickets in the page README's navigation, and among the pages that have a Help (`apps/clubhouse-web/README.md`)
- [x] T-193 [R-10] [R-36] [AC-54] [AC-63] [AC-64] Add "Tickets", with its Help, and "A ticket" under "The pages" of the page README, with the link to a project's tickets on a project's page and the tickets on a run's page (`apps/clubhouse-web/README.md`)
- [x] T-194 [R-10] [AC-54] Add `ticket_words.ts`, `tickets_page.ts`, `ticket_page.ts`, `delete_ticket_dialog.ts` and `asking_dialog.ts` under "Where things are" of the page README, with the two new pages among the addresses `addresses.ts` builds (`apps/clubhouse-web/README.md`)
- [x] T-195 [R-10] [AC-36] [AC-62] Correct what the page README says of `run_rows.ts` (on a ticket's page too, with a "Change" column), of `written_text.ts` (a ticket's description too) and of the dialogs (three, made of one) (`apps/clubhouse-web/README.md`)
- [x] T-196 [R-26] [AC-49] Say in the contract that `ticketKeyIn` and `namedTicket` stay inside `@lilcaddie/core`, where it says they are exported (`docs/features/clubhouse-tickets/contract.md`)
- [x] T-197 [R-31] [AC-49] Say in the contract that the server reads a key in the same form as lilcaddie (`docs/features/clubhouse-tickets/contract.md`)
- [x] T-225 [R-56] [AC-9] Say in step 3 of the architecture's data flow that `make` locks the project's row with `for no key update`, where it says `select … for update` (`docs/features/clubhouse-tickets/architecture.md`)
- [x] T-226 [R-56] [AC-39] [AC-43] Say in steps 12 and 14 of the architecture's data flow that the 200 counts the ticket's runs of repositories its project lists now (`docs/features/clubhouse-tickets/architecture.md`)
- [x] T-227 [R-56] [AC-36] Name `run/HeldRun.kt` and `run/ListedRun.kt` in the architecture's "Components" and "File placement", and say under "Components" that `RecordStore.kt` and `RecordRoutes.kt` gave their shapes of a run to them (`docs/features/clubhouse-tickets/architecture.md`)
- [x] T-228 [R-66] [AC-49] Say in the architecture that `packages/core/src/index.ts` exports of `named_ticket.ts` only what a key looks like, and under "File placement" that `named_ticket.ts` is used by `engine` and by `project/beside.ts`, where the two lines say the index exports the file for the command line and the MCP server (`docs/features/clubhouse-tickets/architecture.md`)
- [x] T-229 [R-66] [AC-47] [AC-50] Add `packages/core/src/project/beside.ts`, `packages/core/src/engine/attach.ts`, `packages/core/src/engine/cases.ts`, `apps/cli/src/json.ts` and `docs/GUIDE.md` to the architecture's list of lilcaddie's components, each with what changed in it (`docs/features/clubhouse-tickets/architecture.md`)
- [x] T-242 [R-68] [AC-6] Say in the server's README that the space separators around a title are not kept (`apps/clubhouse-api/README.md`)
- [x] T-243 [R-68] [R-69] [R-74] [AC-58] Say in the page's README what a title loses at its ends, what asking again for a part of a page does and where it is held, that a choice of assignee made while a change is on its way is put back and said so, and that each key press on the closed chooser assigns at once (`apps/clubhouse-web/README.md`)
- [x] T-247 [R-78] [R-80] [AC-58] Say in the page's README how long the status of a choice put back stands and its words, and that asking again for a part of a page moves the focus only where nobody holds it (`apps/clubhouse-web/README.md`)
- [x] T-250 [R-84] [R-85] [AC-56] Give the page's README the new words of that status, and say that a ticket made while the list is read is shown once the list is read again (`apps/clubhouse-web/README.md`)
- [x] T-251 [R-83] [AC-41] Say in step 11 of the architecture's data flow that the runs already on the ticket are left out before each checkout's 50 newest are taken (`docs/features/clubhouse-tickets/architecture.md`)
- [x] T-265 [AC-65] Say in the page's README what T-255 to T-264 changed: the page's own refusal of a title, where each refusal and each status is said, where the focus goes after a removal, and the link to the form (`apps/clubhouse-web/README.md`)
- [x] T-269 [R-113] [R-114] [AC-65] Say in the page's README that the focus goes back to a refused "Add" only where nobody took it elsewhere, and what the link "Make a ticket" does where it is opened anew (`apps/clubhouse-web/README.md`)
- [x] T-275 [AC-65] Say in the page's README that a description is checked by the page as a title is and where its refusal is said (`apps/clubhouse-web/README.md`)
- [x] T-244 [R-73] [AC-36] Name under the architecture's "Components" `http/Names.kt` with `charactersOf`, the two files of `access` that count with it, and `record/RecordCheck.kt` and `record/RepeatCheck.kt` (`docs/features/clubhouse-tickets/architecture.md`)
