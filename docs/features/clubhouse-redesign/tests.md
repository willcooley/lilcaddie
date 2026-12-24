# Clubhouse page redesign — tests

The page's tests run in Vitest with jsdom through `ng test`. They render the App or a page with its real routes and `ClubhouseApi`, and stand in only for the server, through `HttpTestingController`. They are the unit level: each one checks one page's behaviour without a server.

The server's tests are integration tests: Spring Boot with a real PostgreSQL in a container, reached over HTTP.

Every test compiles against today's code. They reach the new behaviour only through addresses, answers and the page's DOM, so each one fails because the behaviour is missing, never because an import fails.

## Unit

`apps/clubhouse-web/src/app/app.test.ts`, under "the navigation bar and the account menu":

- AC-1 — "offers an administrator a navigation bar with the links Projects, Repositories and Runs"; "shows a member a navigation bar with the links Projects, Repositories and Runs, and no "Sign out" in the header"
- AC-2 — "leaves the Projects link out of the navigation bar for the reader key"
- AC-3, AC-38 — "marks the link of the area the page belongs to as the current page, and no other: %s" (five addresses)
- AC-4 — "shows in the account menu the name the server gives for who is signed in, and Sign out"; "shows in the account menu the role where the server gives no name"; "says of the account button that it opens a menu, and whether the menu is open"
- AC-5 — the tests under "signing out from the account menu", among them "ends the session…" and "can be used by keyboard, the account menu with Sign out in it"
- AC-6 — "folds the navigation behind one button that says whether it is open, and opens it when pressed"
- AC-7 — "shows %s the Projects page at the home address" (an administrator, a member)
- AC-8 — "shows the reader key the Repositories page at the home address"
- AC-32 — "has exactly one main heading, the page's own: /runs"
- AC-39 — "shows the sign-in page at the next request, the list of runs"

`apps/clubhouse-web/src/app/projects_page.test.ts`:

- AC-21 — "shows each project with the names of its repositories, its number of people, and its latest runs, each run linking to that run's page"
- AC-22 — "shows on the entry of a project that needs attention the reason in words"
- AC-23 — "offers an administrator a Make a project button that opens the form for a name, with the focus in its field", and every make-project test, which now presses Make a project first
- AC-24 — "offers a member no way to make a project"
- AC-24, AC-35 — "says to a member in no project that they are in none yet…"
- AC-35 — "offers to make the first project where there is none, and lists none"
- AC-36 — "shows no paragraph defining a project above or within a list that has entries"
- AC-37 — "shows the page's explanation of a project when the help button…"
- AC-1 — "offers no way back to the checkouts, which the navigation bar leads to"

`apps/clubhouse-web/src/app/project_page.test.ts`:

- AC-25 — "shows its repositories, its people and its latest runs each under a heading of its own…"
- AC-26 — "shows the form of the section %s, with the focus in its field, when an administrator presses its Add button" (repositories, people)
- AC-27 — "offers Remove, and only Remove, in the menu on the row of %s" (a repository, a person), and every removal test, which now chooses Remove from the row's menu and returns focus to that menu's button
- AC-28 — "shows a member the project's repositories, people and latest runs, with no Add button and no row menu"
- AC-35 — "says where the project has no run yet what belongs there and what to do first"; "offers to add the first repository and the first person where the project has none, with no form open"
- AC-36 — "shows no paragraph defining a repository or a person above or within lists that have entries"
- AC-38 — "leads the way back to the projects, and no longer to all checkouts"

`apps/clubhouse-web/src/app/pages.test.ts`, the Repositories and checkout pages:

- AC-29 — "heads the page Repositories, and lists each repository with its checkouts beneath it…"
- AC-30 — "offers an administrator a Link a checkout button that asks for the repository", and every link-code test, which now presses Link a checkout first
- AC-31 — "shows %s the repositories with no Link a checkout button" (the reader key, a member)
- AC-35 — "says where no checkout is linked what belongs there and what to do first"
- AC-36 — "shows no paragraph defining a checkout above or within a list that has entries"; checkout page: "shows no paragraph defining a run above or within a list of runs that has entries, and still lists them"
- AC-37 — "shows the page's explanation of a checkout when the help button…"
- AC-38 — checkout page: "leads the way back to the Repositories page"

`apps/clubhouse-web/src/app/pages.test.ts`, the Runs and run pages:

- AC-32 — "lists the runs the server gives, each with its repository, loop, outcome, mark and time received…"; "says why, and offers to try again: /runs"; "can be used by keyboard: /runs"
- AC-33 — "offers Show more where the server gives a mark for the next page, and adds the next page below"; "offers no Show more where the server gives no mark for a next page"
- AC-35 — "says where no run was received what belongs there and what to do first"
- AC-36 — "shows no paragraph defining a run above or within the list of runs that has entries"
- AC-37 — "shows the page's explanation of a run's outcome and mark when the help button…"
- AC-39 — "shows the sign-in page where the session was lost before the list of runs is asked for"
- AC-34 — run page: "states its outcome and its mark in one sentence directly under the page's heading: %s, %s" (six statuses); "states the outcome before the goal and the phases"
- AC-38 — run page: "leads the way back to the Runs page and to its checkout"

`apps/clubhouse-web/src/app/clubhouse_api.test.ts`:

- AC-9, AC-21 — "gives the projects the server lists, each with its repository names, its people, its latest runs and its reasons for attention"; "refuses a list of projects that counts a project's repositories and people where it should name them"
- AC-25 — "asks for one project at its own address…", which now expects `latestRuns` and `attention`

### Existing page tests whose expectations the spec changes

None was deleted or weakened. Each now compares the new exact value.

- **`app.test.ts`**
  - The Sign out button in the header became the Sign out item of the account menu (AC-4, AC-5).
  - A member is no longer refused the projects; the refusal test is now the reader key's (AC-2, AC-14).
  - The `/` row of "has exactly one main heading" is now `/repositories`, headed Repositories (AC-7, AC-8, AC-29).
  - Tests that opened `/` for checkouts open `/repositories`.
- **`pages.test.ts`**
  - The link-code tests press Link a checkout first (AC-30).
  - Button lists gain Help (AC-37).
  - The heading Checkouts became Repositories (AC-29).
  - Three tests also assert that there is no Link a checkout button (AC-31).
- **`projects_page.test.ts`**
  - Fixtures carry the new shape (AC-21).
  - The make-project tests press Make a project and submit with Make the project (AC-23).
  - A member's refusal became the reader key's (AC-14).
- **`project_page.test.ts`**
  - Add buttons come before typing (AC-26).
  - Remove is chosen from the row's menu (AC-27).
  - A member's refusal became the reader key's (AC-14).
- **`running_text.test.ts`**
  - The size tests of the "Sign out" text button now measure "Account" (AC-4, AC-5).
  - The repository hint test presses Link a checkout first (AC-30).

### Added or corrected after the first review

These tests were added or corrected after `review.md`. Each line gives the finding it answers.

- **`app.test.ts`**
  - R-21, AC-3: the table of areas gains `/checkouts/c1/runs/r_1` → Runs.
  - R-22, AC-6:
    - "marks the navigation as unfolded when the button that folds it is pressed";
    - "folds the navigation again when the button that folds it is pressed a second time".
  - R-37: "folds the unfolded navigation when another page is shown by a means other than its links".
  - R-23:
    - "shows the account menu inside the page's main landmark";
    - "shows the menu on a row of a project's page inside the page's main landmark".
  - R-18, AC-2: "shows only the links Repositories and Runs where the server fails every time to say who is signed in and the page's own request succeeds".
  - R-20, AC-7: "shows the Repositories page at the home address where the server fails every time to say who is signed in".
  - R-29: "asks who is signed in exactly once on the first load of the home address by an administrator".
- **`pages.test.ts`**
  - R-16, R-24, AC-36, checkout page:
    - "shows no paragraph defining a run above or within a list of runs that has entries, and still lists them", now with an exact empty list of paragraphs;
    - "gives its repository as a fact, as the run page gives its facts".
  - R-16, R-25, checkout page:
    - "heads its table of runs Run, Kind of work, Outcome, Mark and Received";
    - "gives in each row of its runs the run, its kind of work, its outcome in words, the word of its mark and when it was received".
  - R-17, checkout page: "explains no mark in its table of runs".
  - R-24, R-31, AC-32, Runs page:
    - "lists the runs the server gives, each with its repository, loop, outcome, mark and time received, and each linking to its run page", now cell for cell;
    - "heads its table Run, Repository, Kind of work, Outcome, Mark and Received".
  - R-17, Runs page: "explains no mark in its table".
  - R-19, AC-35, Runs page:
    - "says where no run was received what belongs there and what to do first";
    - "tells a member where no run was received how they get a checkout linked";
    - "tells the reader key where no run was received how they get a checkout linked".
  - R-34: "moves the focus to the page's heading where the list of runs loads after "Try again"".
  - R-30: "shows no code and an empty Repository field where Link a checkout is folded after a code was made and unfolded again".
  - R-27: seven run fixtures that used the state `stopped`, which the server never gives, now use `failed`.
- **`project_page.test.ts`**
  - R-19, AC-35: "tells a member, where the project has no run yet, to ask an administrator for a link code".
  - R-33, AC-37:
    - "explains what a repository and a person are in a project when the help button beside its heading is pressed";
    - the lists of buttons now start with Help.
  - R-24, AC-36: the test of the paragraphs above a list now expects exactly none.
- **`projects_page.test.ts`**
  - R-24, AC-21: each latest run's text is compared exactly.
- **`clubhouse_api.test.ts`**
  - R-27: "refuses a run in a state it does not know".
  - R-36, AC-17:
    - "refuses a list of the runs of every checkout that does not say whether a further page follows";
    - "refuses a list of projects that gives a reason for attention it does not know".
- **`running_text.test.ts`**
  - R-22, AC-6: "the navigation bar": below 36em the navigation is hidden unless it is unfolded.

## Integration

`apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/project/ProjectRunsTest.kt`:

- AC-9 — "lists a project with its five most recently received runs across its repositories' checkouts, newest first, leaving out the sixth"; "lists a project whose checkouts hold exactly five runs with all five, newest first"; "lists each project with the runs of its own repositories' checkouts only"; "lists 200 projects, each with its own repository, person, latest run and reasons" (the answer at the limit; it does not count the queries, so the number of queries is held by the code's review, not by a test)
- AC-11, AC-15 — "gives one project with its five latest runs and its reasons for attention"
- AC-15 — "gives a project whose checkout's latest run is escalated as waiting for a person"; "gives a project whose checkout's latest run failed as having a run that failed"
- AC-16 — "gives a project whose checkout's latest run is marked not verified as having a run that could not be verified"
- AC-15, AC-16 — "gives each reason for attention once, however many checkouts give it"; "gives no reason for attention where every checkout's latest run completed, verified, though earlier runs did not"

`.../project/MembersProjectsTest.kt`:

- AC-10 — "lists for a member only the projects that name them, as an administrator sees them"; "lists for a member the projects that name them in another letter case"; "lists no project for a member that no project names"
- AC-11 — "gives a member a project that names them as an administrator sees it"
- AC-13 — "refuses a member's changes to a project that does not name them with 403, changing nothing"
- AC-10, AC-12, AC-18 — "stops giving a person removed from a project that project and its runs from their next request"; "stops giving a project's members the runs of a repository removed from it from their next request" (the drift risk in impact.md)

`.../project/ProjectsTest.kt` (changed):

- AC-9 — "lists a project an administrator makes, with no repositories, people, runs or reasons for attention"; "lists projects by name, each with its own repository names and people's addresses"
- AC-12 — "refuses a member a project that does not name them with 404 and the words for one that does not exist, saying nothing of it"
- AC-11, AC-13 — the single-project answers in its other tests now carry `latestRuns` and `attention`; "refuses a member's changes to projects with 403…" still asserts 403 and unchanged data

`.../record/RunsEverywhereTest.kt`:

- AC-17 — "lists for an administrator the runs of every checkout, most recently received first"; "lists 100 runs to a page with a mark for the next, and the 101st on the next page"; "lists exactly 100 runs on one page with no mark for a next"; "lists no run where no checkout holds one"
- AC-18 — "leaves out for a member every run of a checkout whose repository is in none of their projects"; "lists for a member on the next page only the runs of their own projects' checkouts"; "lists no run for a member that no project names"
- AC-19 — "refuses with 400 a list of runs asked for after a mark no earlier page gave": every mark it sends is not in the form a page gives, which is what AC-19 refuses
- AC-20 — "refuses the list of runs and the list of projects to nobody signed in with 401, saying nothing of them"

`.../access/KeysWithoutCompanySignInTest.kt`:

- AC-14 — "refuses the reader's key one project with 403, saying nothing of it and recording which key asked for what", beside the unchanged refusal of the list
- AC-17 — "shows the reader's key the runs of every checkout, in no project or in one, most recently received first"

`.../access/UseRecordTest.kt` (changed):

- AC-10, AC-12 — the member's refused request in "records who was refused what with 403, and when" and "records at most 500 characters of what was asked for" is now a change (`POST`), since a member's reading is no longer refused.

`.../install/PageAddressesTest.kt`:

- AC-38 — "serves the page's document at the addresses of the Repositories and Runs pages, to anyone"; "serves the page's document at each address it had before, a checkout, a run and a project among them"

The test helpers in `.../testing/HeldRuns.kt` hold the data the server tests put in, written as `StoredRuns.kt` does.

### Server tests added or corrected after the first review

- **R-3, AC-18.** `RunsEverywhereTest`:
  - adds "lists once each of two runs of different checkouts received at the same time where the page ends between them";
  - adds `1772362800000.r_1` to the marks refused with 400 (AC-19).
- **R-6, AC-9, AC-17.** `RunsEverywhereTest`: "gives a run in a project's latest runs field for field as the list of runs gives it".
- **R-10, AC-9.** `ProjectRunsTest`: "lists a project's runs received at the same time by different checkouts in descending order of checkout, as the list of runs does".
- **R-7.** `PackageImportsTest`: "run holds files, and imports nothing of record, checkout, project or access".
- **R-4, R-11.** `HeldRuns.kt`:
  - every held run has a checked time of its own, 30 seconds after it was received, which each expected answer compares;
  - `COULD_NOT_BE_VERIFIED` and `heldRunIn` are renamed;
  - the helpers used only in this file are private.
- **R-12.** `PageAddressesTest` keeps the page's document in a JUnit `@TempDir`.
- **R-14.** `ProjectsTest`: the one-element list is inlined.

### One shape the two levels see differently

The page's tests give `GET /api/runs` a `role` beside `runs` and `next`. The server's tests expect no `role`. The page will parse that answer without requiring `role`. Both sets of tests then hold.

## End to end

None. The page's tests drive every page through its real routes and client, and the server's tests drive every address over HTTP. Verification checks the two together on a running server in Chrome, with screenshots.

### Added or corrected after the second review

- R-38, AC-11 `project/ProjectRunsTest.kt` — "keeps, of two runs tied at the fifth newest, the one of the checkout that comes last"
- R-39, AC-15 `record/RecordCheckTest.kt` — "accepts a run in each state whose last event gives that state", one case for each of active, paused, escalated, completed, failed and aborted.
- R-42: `testing/HeldRuns.kt`, `testing/StoredRuns.kt` and `testing/CompanyServerTest.kt` now hold `FIRST_RECEIVED`, `count`, `projects` and `said` once. The test classes use them, and no assertion changed.
- R-47, AC-1 `app.test.ts` — "asks who is signed in again on the next page shown once the server failed to say four times in a row, and links Projects once it names an administrator"
- R-57, AC-1 `app.test.ts` — "asks who is signed in three more times, after 250, 500 and 1000 ms, where the session is lost after an earlier round failed twice and then was answered"; "… where the session is lost after an earlier round used up its own"
- R-48, AC-39 `clubhouse_api.test.ts` — "makes one request for two calls made before the server answers, and gives both the same answer"
- R-50, AC-37 `pages.test.ts` — "moves the focus to the page's heading where the page loads after \"Try again\"", on the Runs page, the Repositories page, a checkout's page and a run's page
- R-52 `project_page.test.ts` — "moves the focus to the page's heading where the project loads after \"Try again\""
- R-55, AC-36 `projects_page.test.ts` and `project_page.test.ts`:
  - "says above the list only that everybody who signs in sees every checkout, on a server that takes keys"
  - "says in its help, on a server that takes keys, that projects limit what people see once company sign-in is set"
  - On a server that takes keys, the existing tests of the note now expect its one sentence.
- R-56, AC-27 `pages.test.ts` — "shows no refusal where Link a checkout is folded after a link code was refused and unfolded again"

### Added or corrected after the third review

- R-59, AC-15 `record/RecordCheckTest.kt` — "accepts a run in each state whose last event gives that state": each case now ends in `run.paused` and then the state's own event, so removing any state, `active` included, from the run states fails its case.
- R-60, AC-15 `project/ProjectRunsTest.kt` — "takes of two runs of one checkout received at the same time the one with the higher id as its latest"
- R-60, AC-17 `record/RunsEverywhereTest.kt` — "lists once each of two runs of one checkout received at the same time where the page ends between them, the higher id first". Dropping `runs.id desc` from the list's order fails it. Dropping any of the four `id desc` clauses in `ProjectStore` (the attention read, the latest-runs read and that read's two sorts) fails no test: PostgreSQL reads those runs through `runs_by_time (checkout_id, received_at desc, id desc)`, which already gives the higher id first, and a sort of so few rows keeps the order it is given. No test can tell the two apart while the planner reads them through `runs_by_time`; with index scans off, the attention read without its clause gives the lower id. The clauses stay, so the order does not rest on the database's choice of plan.
- R-61: `testing/StoredRuns.kt` now writes its run through `heldRunIn` of `testing/HeldRuns.kt`, which takes the digest. The insert into `runs` is written once, and no assertion changed.
- R-68, AC-1 `app.test.ts` — "asks who is signed in three more times, after 250, 500 and 1000 ms, where the next page shown starts a new round after an earlier round used up its own, and the new round's first asking fails"; "starts no new round of asking who is signed in on a page shown while the server is still being asked, so the round asks no more once its third asking again fails"; "does not ask who is signed in on the way to another page while the sign-in page is shown and the server names nobody, and asks once for the sign-in page shown in its place"
- R-65: `pages.test.ts` "moves the focus to the page's heading where the list of runs loads after Try again" and the `/runs` row of the test that follows it check the same thing. Both stay, since an existing test may not be deleted.
- R-69: `running_text.test.ts` "lets the name of the site and "Sign out" go onto two lines…" names Sign out, which is now in the Account menu. It keeps its name, since a test's name may not change after the tests phase.

### Added or corrected after the fourth review

- R-71, AC-19 `record/RunsEverywhereTest.kt` — "refuses with 400 a list of runs asked for after a mark no earlier page gave": the marks now include five with the three parts this list gives, each with one part out of its form (a time of 16 and of 20 digits, a checkout with an encoded space, a fourth part, a letter before the time). Matching only part of the mark, loosening the checkout part, or loosening the time part (which answers 500 for 20 digits) now fails it. They pass already, since the code refuses them; the test now pins it.
- R-72, R-77, AC-15, AC-17: no test. The line for R-60 above now names all four `ProjectStore` clauses that survive and the condition under which they do. A test that forced a bounded sort over ties would rest on the planner's choice as much as the clauses do.
- R-78, AC-1 `app.test.ts` — "does not ask who is signed in on the next page shown where the server said to wait, with status 429"; "does not ask who is signed in on the next page shown where the server answered in another shape than agreed". Both fail today: the frame asks again on the next page shown.

### Added or corrected after the fifth review

- R-87, AC-1 `app.test.ts` — "does not ask who is signed in on a page shown 59,999 ms after the server said to wait, with status 429"; "asks who is signed in once on a page shown a minute after the server said to wait, with status 429". The second fails today, since a 429 stops the asking on pages shown for good.
- R-88, AC-39 `app.test.ts` — "asks who is signed in once where the session is lost after the server said to wait, with status 429"; "asks who is signed in once where the session is lost after the server answered in another shape than agreed". Both pass today and pin it: an early return on a 429 or an answer in another shape, in the effect that asks when a session is lost, fails them.

### Added or corrected after the sixth review

- R-99, AC-1 `app.test.ts` — "does not ask who is signed in on a page shown 31 s after the server said again to wait, with status 429, for a session lost and gained"; "asks who is signed in once on a page shown a minute after the server said again to wait, with status 429, for a session lost and gained". Both pass, since the code restarts the minute already; the first fails where `waitAsTold` stops clearing the minute that runs, which was seen by making that change and restoring it.
