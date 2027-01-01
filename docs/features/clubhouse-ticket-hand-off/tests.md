# Handing a ticket to an agent — tests

`A/` is `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/`, `C/` is `packages/core/src/` and `W/` is `apps/clubhouse-web/src/app/`.

The tests that need a server to ask use `standInForClubhouse` of `packages/testing`, new here: a small HTTP server on this machine that answers as the test tells it. It stands in for another machine and holds no opinion of what is right.

## Unit

- AC-1, AC-6 `C/forward/messages.test.ts` — "names reading a ticket, the server, the checkout, the ticket and the time"
- AC-1, AC-11 `C/forward/read_ticket.test.ts` — "asks the linked server for the ticket by its key, signed for that server, checkout and time"
- AC-12 `C/forward/read_ticket.test.ts` — "gives the title as the goal, and the words, where no goal is given"; "takes … as none", for an empty goal and one of spaces
- AC-13 `C/forward/read_ticket.test.ts` — "keeps the goal that is given, and gives the words"
- AC-14 `C/forward/read_ticket.test.ts` — "is its words, with its start"
- AC-16 `C/forward/read_ticket.test.ts` — "says what the server said of it, and that a goal can be given"; "is one whose server cannot be reached"; "is refused where no goal is given, saying that it is not linked and that a goal can be given"
- AC-17 `C/forward/read_ticket.test.ts` — "leaves the goal that is given, with a warning that says why"
- AC-18 `C/forward/read_ticket.test.ts` — "starts with the goal given and no warning"
- AC-19 `C/forward/read_ticket.test.ts` — "is one the server does not answer for within 5 seconds"
- AC-20 `C/forward/read_ticket.test.ts` — "is one whose answer holds …", ten cases, two of them one past the longest title and description; "takes a title of 200 and a description of 10,000 characters, each written with two units"; "takes an empty description"
- AC-21 `C/forward/read_ticket.test.ts` — "is not asked for where the level is off"; "is not asked for where the repository names another server than the checkout is linked to"
- AC-22 `C/forward/read_ticket.test.ts` — "hold what it takes for a secret replaced, in the title, the goal and the description"
- AC-23 `C/forward/read_ticket.test.ts` — "hold no character a reader would not see, but every line break and tab"
- AC-25 `C/forward/read_ticket.test.ts` — "asks nothing where no ticket is named"
- AC-33 `C/forward/read_ticket.test.ts` — "stays out of its record at the level results, the key apart"
- AC-26, AC-27, AC-28 `C/engine/describe.test.ts` — "is shown in the status with its key, title and description, each line quoted, after whose words they are"; "says that it has no description where that is empty"; "is no longer shown once the run has ended"
- AC-28 `C/engine/describe.test.ts` — "marks every line of its words, whatever they hold"; "does not repeat its title as the goal, which says to read the words"
- AC-26, AC-29 `C/engine/describe.test.ts` — "is shown whole where its description is 1,000 characters long"; "is shown to the first 1,000 characters of a longer description, saying how long it is and how to read it all"; "leaves what is to be done now in a status of the longest words it shows"
- AC-26 `C/engine/describe.test.ts` — "is named as the goal of an ended run with how to read its words, which are quoted nowhere there" (R-1); "takes no room from the rest of the status, however long its words are" (R-2)
- AC-30, AC-27 `C/engine/describe.test.ts` — "is given whole when it is asked for, under the same sentence"
- AC-31 `C/engine/describe.test.ts` — "is said not to have been read …"; "is said to be named by no run …"; "is said to be none …"
- AC-32 `C/engine/describe.test.ts` — "shows the key of the ticket a run names, on the line after its goal", which was there and holds what must stay
- AC-34 `W/ticket_standing.test.ts` — "names the ticket by its key, and leaves nothing to fill in"
- AC-34 `W/hand_over_dialog.test.tsx` — "shows for … the command to run in a checkout, which names that ticket and no other"; "puts the command on the clipboard …"
- AC-35, AC-36 `W/hand_over_dialog.test.tsx` — "says where the command is run, what lilcaddie reads there, what to add where it cannot, and what happens to the ticket …"
- What the guide says: `packages/viewer/src/docs/docs.test.ts` — "says in the row for `start` that a linked checkout reads the ticket, and what happens where it cannot"; "says in the rows for `status` and `loop_status` how the whole ticket is read"

## Integration

The server with its database, in `A/record/TicketReadingsTest.kt`. They are here and not under Unit because a Kotlin test that names a function which does not exist stops every other test of the server from compiling.

- AC-1 — "gives a linked checkout the key, title and description of a ticket whose project lists its repository"; "gives the longest title and description a ticket holds, whole"
- AC-2 — "refuses a ticket of a project that does not list the checkout's repository in the words for one that does not exist"; "refuses a ticket once its project no longer lists the checkout's repository"
- AC-3 — "refuses a reading signed by another key than that of the checkout it names"; "… by a checkout that is not known"; "… by a checkout that was revoked"; "is of no use to a browser that is signed in and signs nothing"
- AC-4 — "refuses a reading signed for another server"; "does not put a refused reading among the refusals shown on the checkout's page"
- AC-5 — "takes a reading signed exactly 5 minutes from the server's time"; "refuses a reading signed more than 5 minutes from the server's time"
- AC-6 — "refuses what a checkout signed to send a record"; "refuses what a checkout signed to be linked"; "refuses a message of a reading that holds more than one has"
- AC-7 — "answers 60 readings of a checkout in a minute, refuses the next, and answers again a minute later"; "refuses an address that made 60 readings it could not prove in a minute, whoever asks next"; "counts readings apart from the records a checkout sends"
- AC-8 — "takes a body of 4 KiB, and refuses one of a byte more"
- AC-9 — "refuses a body that is not a message with its signature"; "refuses a signed reading that names no ticket's key"
- AC-10 — "leaves the ticket, its state, its runs and the record of use as they were"

lilcaddie's programs and a new checkout, against the stand-in:

- AC-11, AC-12, AC-14 `apps/cli/src/cli_start_ticket.test.ts` — "starts the run with the ticket’s title as its goal, and its words kept"
- AC-15 `apps/cli/src/cli_start_ticket.test.ts` — "prints the key and title of the ticket and the server it was read from"; "prints them where the run is started in a checkout beside this one"
- AC-16, AC-17 `apps/cli/src/cli_start_ticket.test.ts` — "warns that the ticket was not read, and starts with the goal given"; "starts nothing where the ticket was not read and no goal is given"; "starts nothing without a goal, and says that one can be given"
- AC-29 `apps/cli/src/cli_start_ticket.test.ts` — "says how to read all of a long description in words that name no tool" (R-3)
- AC-30, AC-31 `apps/cli/src/cli_start_ticket.test.ts` — "shows the whole ticket with status --ticket"; "says that the ticket was not read where it was not"; "is refused together with --json"
- AC-12, AC-16, AC-17, AC-27 `apps/mcp/src/loop_start_ticket.test.ts` — "starts with the ticket’s title as the goal and shows its words, quoted"; "starts with the goal given and says why the ticket was not read"; "starts nothing where the ticket was not read and no goal is given"
- AC-30, AC-31 `apps/mcp/src/loop_start_ticket.test.ts` — "gives the longest description a ticket has, …, whole when it is asked for"; "says that the ticket was not read where it was not"; "gives the status where it is false"
- AC-24, AC-16, AC-17 `C/project/beside.test.ts` — "is given the words of the ticket, read as the checkout it is started from"; "is refused where the ticket cannot be read and no goal is given, making no checkout and no branch"; "is started with the goal given and a warning where the ticket cannot be read"
- AC-34 `W/board_moves.test.ts`, `W/ticket_page.test.ts` — the dialog as each of the two pages opens it

## End to end

None: the verify phase runs lilcaddie against the real server. No test in the repository starts both.

## Tests that were there and changed

Five tests of the page held the command with `--goal "<what to build>"` in it: two in `board_moves.test.ts`, and those of `hand_over_dialog.test.tsx`, `ticket_page.test.ts` and `ticket_standing.test.ts` that name it. AC-34 takes that part out, so they hold the new command; what each checks is otherwise as it was. The test of what the dialog says holds the new sentences of AC-35 and AC-36. No test was removed or weakened.
