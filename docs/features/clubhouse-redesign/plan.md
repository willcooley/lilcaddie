# Clubhouse page redesign — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1 to AC-8 and AC-38 in the page's frame and routes (`app.ts`, `routes.ts`) and the server's page addresses (`AccessRules.kt`, `PageRoutes.kt`); AC-9 to AC-16 in `ProjectRoutes.kt`, `ProjectStore.kt` and `AccessRules.kt`; AC-17 to AC-20 in `RecordRoutes.kt`, `RecordStore.kt`, `CheckoutStore.kt` and `AccessRules.kt`; AC-21 to AC-37 in the page's files; AC-39 in `ClubhouseApi.ask`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or a task. A member seeing too much: AC-10, AC-12, AC-18 and T-9, T-10, T-14. The rule written twice: T-14. The reader gaining projects: AC-14, T-2. Cost of the lists: T-8, T-15 (a fixed number of queries, bounded). `MatMenu` under the policy: verification. Old addresses: AC-38, T-4, T-5, T-38, T-44, T-55. Existing tests changing: the tests phase. No conflicts.
- research.md against investigation.md: the recommendation (plain links for navigation, `MatMenu` for menus of actions) uses only `@angular/material`, already a dependency, and the overlay `MatDialog` already uses under the policy. No conflicts.
- Unknowns carried forward: an index for runs across checkouts (impact.md, Data and migrations) does not block a criterion, since the spec sets no speed; the list is bounded to 101 rows a query and the time is measured in verification. If it is too slow, a migration is the owner's decision, since the spec rules migrations out. `MatMenu` under the policy is checked in verification.
- plan-audit.md F-1: the Runs page gains its help button (T-42), as `architecture.md` places `PageHelp` on it; the later tasks are renumbered.
- review.md, first review: each finding with no task below is dealt with as follows.
  - R-1: AC-19 is reworded, by the owner's choice, to a mark not in the form a page gives, which is what the code and the README do.
  - R-2: the time of `/api/runs` is measured in verification, as D-5 requires; an index, if one is needed, is a migration for the owner.
  - R-3, R-4, R-6, R-11, R-12, R-14: tests only, changed in the tests phase (`RunsEverywhereTest`, `HeldRuns`, `PageAddressesTest`, `ProjectsTest`).
  - R-5: the claim of a fixed number of queries is taken out of tests.md; no test counts queries.
  - R-21, R-22, R-24, R-36: tests only, changed in the tests phase (`app.test.ts`, `pages.test.ts`, `project_page.test.ts`, `projects_page.test.ts`, `clubhouse_api.test.ts`).
  - R-32: left as it is. The keys note says how this one server is set up, not what a term means.
  - For the tasks below: the new files `run/RunWords.kt` and `project/Membership.kt` join U-2, and `RecordCheck.kt` and `RepeatCheck.kt` join U-3, which now depends on U-2; the new page files join U-6, which now depends on U-5.
- review.md, second review: each finding with no task below is dealt with as follows.
  - R-38, R-39: tests only, added in the tests phase (`ProjectRunsTest`, `RecordCheckTest`).
  - R-40: tests.md now words AC-19's test as the reworded criterion does. The test keeps its name, since a test's name may not change after the tests phase, and every mark it lists is still refused. T-17 and `NO_SUCH_PAGE` are read under the reworded AC-19: a mark not in the form a page gives is not what a page gave.
  - R-42: test files only, changed in the tests phase (`HeldRuns`, `StoredRuns`, the shared helpers).
  - R-48, R-50: tests only, added in the tests phase (`clubhouse_api.test.ts`, `pages.test.ts`, `project_page.test.ts`).
  - R-43, R-46: architecture.md is corrected in the tests phase (its Approach, and D-7).
  - R-54: the decision is D-8 in architecture.md; the code is T-116 and T-121.
  - R-58: dealt with by T-132.
  - For the tasks below: `heading_focus.ts` joins U-6.
- review.md, third review: each finding with no task below is dealt with as follows.
  - R-59, R-60, R-68: tests only, added or corrected in the tests phase (`RecordCheckTest`, `ProjectRunsTest`, `RunsEverywhereTest`, `app.test.ts`).
  - R-61: test files only, changed in the tests phase (`testing/HeldRuns.kt`, `testing/StoredRuns.kt`).
  - R-62: architecture.md (its Approach, Components and Data flow) and the wording of T-105 are corrected in the tests phase.
  - R-65, R-69: left. An existing test may not be deleted or renamed after the tests phase; tests.md notes both.
  - For the tasks below: `sign_in_page.ts`, which no unit owned, joins U-6.
- review.md, fourth review: each finding with no task below is dealt with as follows.
  - R-71: a test only, corrected in the tests phase (`RunsEverywhereTest`).
  - R-72, R-77: tests.md now names the four `ProjectStore` clauses no test can tell apart, and the condition under which they are equivalent; the clauses stay.
  - R-73: architecture.md's data flow for the list of projects now says the work grows with the number of checkouts; verification times it.
  - R-80: architecture.md names `addresses.ts` in Components and File placement; the README follows in T-167.
  - For the tasks below: `time/WrittenTime.kt` joins U-2, and the new `addresses.ts` joins U-6.
- review.md, fifth review: each finding with no task below is dealt with as follows.
  - R-86: architecture.md's Components line and the wording of T-146 and T-151 now name `instantOrNullIn` and which store reads through which; corrected in the tests phase. The line names `ServerClock.kt`, where T-169 moves both.
  - R-88: tests only, added in the tests phase (`app.test.ts`).
  - R-96: architecture.md's data flow for the frame is corrected in the tests phase.
  - R-95: the sign-in address stays where it is written. The server connection (U-5) sits below `addresses.ts` (U-6) in this plan, so it cannot take it from there; the README says so (T-187).
  - For the tasks below: `time/ServerClock.kt` joins U-2.
- review.md, sixth review: no finding needs a change to the code.
  - R-99: tests only, added in the tests phase (`app.test.ts`); `app.ts` already restarts the minute on a later 429.
  - R-100: left. The timer cleared when the frame is destroyed would only set a field on a destroyed frame; no test is added for a release with nothing to lose.
  - R-101: left. `outcome(run)` is a lookup on two words that gives a string, so nothing is rebuilt that a link compares; R-89 was about the address, a new array on every check.
- Names: one thing, one name. "Repositories" is the page that lists repositories with their checkouts (today's "Checkouts" page); "Runs" is the list across checkouts; "attention" is a project's list of reasons; "outcome" is a run's status in words. The page file `checkouts_page.ts` becomes `repositories_page.ts` so that its name says what it shows.

## Approach

The server comes first, in three units that share no file and can be built at the same time: the access rules and page addresses (U-1), the projects (U-2) and the runs across checkouts (U-3); the server's README (U-4) follows them. The page's client for the new answers (U-5) and two small shared pieces, a run's outcome in words and a page's help (U-6), have no dependencies and can be built beside the server. The three groups of pages (U-7 projects, U-8 repositories, U-9 runs) then go in parallel on top of U-5 and U-6. The frame, the routes and the shared styles (U-10) come after the pages they route to, and the page's README (U-11) last. So U-1, U-2, U-3, U-5 and U-6 can start at once, then U-4, U-7, U-8 and U-9, then U-10, then U-11.

## Work units

### U-1 Server access rules and page addresses

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`
Depends on: none

- [x] T-1 [AC-10] [AC-11] Let an administrator or a member read `GET /api/projects` and `GET /api/projects/*` (`AccessRules.kt`)
- [x] T-2 [AC-13] [AC-14] Keep every other project address, and every project address for the reader key, refused with 403 (`AccessRules.kt`)
- [x] T-3 [AC-17] [AC-20] Let every signed-in role read `GET /api/runs`, and nobody without a session (`AccessRules.kt`)
- [x] T-4 [AC-38] Add `/repositories` and `/runs` to the page's own addresses that anyone may load (`AccessRules.kt`)
- [x] T-5 [AC-38] Serve the page's document at `/repositories` and `/runs` (`PageRoutes.kt`)

### U-2 Server projects

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/Membership.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/run/RunWords.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/time/WrittenTime.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/time/ServerClock.kt`
Depends on: none

- [x] T-6 [AC-9] Give each project in the list its repository names and its people's addresses (`ProjectStore.kt`)
- [x] T-7 [AC-9] [AC-11] Give each project, in the list and alone, its five most recently received runs across the checkouts of its repositories, newest first (`ProjectStore.kt`)
- [x] T-8 [AC-9] Read the whole list in a fixed number of queries, not one per project (`ProjectStore.kt`)
- [x] T-9 [AC-10] List only the projects that name the caller where the caller is a member (`ProjectStore.kt`)
- [x] T-10 [AC-12] Give a member `NO_SUCH_PROJECT` for a project that does not name them (`ProjectStore.kt`)
- [x] T-11 [AC-15] [AC-16] Give each project its reasons for attention from the latest run of each checkout of its repositories (`ProjectStore.kt`)
- [x] T-12 [AC-10] [AC-11] [AC-12] Pass the caller's `seenBy` from `list` and `find` to the store (`ProjectRoutes.kt`)
- [x] T-13 [AC-9] Answer the list and one project in their new shapes (`ProjectRoutes.kt`)
- [x] T-57 [R-7] Add `RunWords.kt`, holding once the states a run is stored in and the mark `not verified` (`run/RunWords.kt`)
- [x] T-58 [R-7] Give attention from `ESCALATED`, `FAILED` and `NOT_VERIFIED` of `RunWords.kt`, dropping the private copies (`ProjectStore.kt`)
- [x] T-59 [R-8] [R-9] Add `Membership.kt`: one email match, and the `internal` reads `checkoutsSeenBy` and `projectsSeenBy` built on it (`project/Membership.kt`)
- [x] T-60 [R-8] Read projects through `projectsSeenBy`, dropping `NAMES_THEM` and the private `seen` (`ProjectStore.kt`)
- [x] T-61 [R-10] Order a project's latest runs as `/api/runs` orders them: received, checkout, run, each newest first (`ProjectStore.kt`)
- [x] T-62 [R-13] Take `seenBy` with no default value in `list` and `find` (`ProjectStore.kt`)
- [x] T-63 [R-15] Name the column the list of projects is ordered by (`ProjectStore.kt`)
- [x] T-104 [R-44] Rename the private helper `seenBy` to `limitedTo` and give `NAMES_THEM` a KDoc line (`Membership.kt`)
- [x] T-105 [R-41] Add an internal function counting the projects that name an email, built on `IS_THEIRS` (`Membership.kt`)
- [x] T-106 [R-45] Add `ACTIVE`, used by `RUN_STATES` (`RunWords.kt`)
- [x] T-146 [R-74] Add `instantIn(row, column)`, the time in a column of a database row, and `instantOrNullIn` for a column that may hold none, beside `WRITTEN_TIME` (`WrittenTime.kt`)
- [x] T-147 [R-74] Read every time from a row through `instantIn`, dropping `writtenTimeIn`'s own read (`ProjectStore.kt`)
- [x] T-148 [R-75] Read the id and name of the projects for `list` and `find` through one private helper (`ProjectStore.kt`)
- [x] T-149 [R-76] Wrap the two long SQL texts as the file's other queries are wrapped (`ProjectStore.kt`)
- [x] T-169 [R-85] Add `instantIn` and `instantOrNullIn` beside `stored`, where a time is written to and read from the database (`ServerClock.kt`)
- [x] T-170 [R-85] Take `instantIn` and `instantOrNullIn` out, now in `ServerClock.kt`, with any import they alone used (`WrittenTime.kt`)
- [x] T-171 [R-84] Write the column list of a project once, as `SELECT_PROJECTS`, and build `list`'s and `find`'s queries from it (`ProjectStore.kt`)

### U-3 Server runs across checkouts

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordCheck.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`
Depends on: U-2

- [x] T-14 [AC-18] Make `IN_A_PROJECT_OF_THEIRS` the one rule the records store can use as well (`CheckoutStore.kt`)
- [x] T-15 [AC-17] [AC-18] Read at most a page and one of the runs of every checkout a caller sees, newest first, after a place (`RecordStore.kt`)
- [x] T-16 [AC-17] Answer `GET /api/runs` with the runs, each with its checkout and repository, and the next place, using `pageOf` (`RecordRoutes.kt`)
- [x] T-17 [AC-19] Refuse an `after` that is not a place an earlier page gave with `NO_SUCH_PAGE` (`RecordRoutes.kt`)
- [x] T-64 [R-7] Build the states a record may give from `RUN_STATES` (`RecordCheck.kt`)
- [x] T-65 [R-7] Mark a run not verified with `NOT_VERIFIED` of `RunWords.kt`, dropping the private copy (`RepeatCheck.kt`)
- [x] T-66 [R-8] [R-9] Read checkouts through `checkoutsSeenBy`, removing the public `seen` and `IN_A_PROJECT_OF_THEIRS` (`CheckoutStore.kt`)
- [x] T-67 [R-8] Read the runs across checkouts through `checkoutsSeenBy` (`RecordStore.kt`)
- [x] T-107 [R-41] Take `seenBy` in `find` and `list` with no default (`CheckoutStore.kt`)
- [x] T-108 [R-41] Build `projectsOf` on the function of `Membership.kt` (`CheckoutStore.kt`)
- [x] T-109 [R-45] Use `ACTIVE` for `RUN_STARTED` (`RecordCheck.kt`)
- [x] T-150 [R-74] Read every time from a row through `instantIn`, in place of `timeIn` (`RecordStore.kt`)
- [x] T-151 [R-74] Read the nullable `last_record_at` through `instantOrNullIn` (`CheckoutStore.kt`)

### U-4 Server README

Files: `apps/clubhouse-api/README.md`
Depends on: U-1, U-2, U-3

- [x] T-18 [AC-9] [AC-17] Describe the richer project answers, who may read them, and `GET /api/runs` (`apps/clubhouse-api/README.md`)
- [x] T-68 [R-8] Correct every line that says where what a member sees is decided (`apps/clubhouse-api/README.md`) — no line names where it is decided; the README describes only what a member sees, which is unchanged

### U-5 Page's client for the new answers

Files: `apps/clubhouse-web/src/app/clubhouse_api.ts`
Depends on: none

- [x] T-19 [AC-21] [AC-25] Parse the projects list and one project in their new shapes (`clubhouse_api.ts`)
- [x] T-20 [AC-32] [AC-33] Add `runsEverywhere(after?)`, parsing the runs across checkouts (`clubhouse_api.ts`)
- [x] T-21 [AC-39] Ask the new address through `ask`, so a lost session shows the sign-in page (`clubhouse_api.ts`)
- [x] T-69 [R-27] Add `STATES`, parsing every run's state as one of them (`clubhouse_api.ts`)
- [x] T-70 [R-20] Export `isServerProblem`, true for the error the client throws for any failed request (`clubhouse_api.ts`)
- [x] T-71 [R-29] Share one `/api/session` request while one is in flight (`clubhouse_api.ts`)
- [x] T-72 [R-35] Stop exporting `ProjectMade` and `Caller` (`clubhouse_api.ts`)
- [x] T-110 [R-53] Export `Role` from `ROLES`, and no longer export `STATES` (`clubhouse_api.ts`)
- [x] T-189 [R-87] Export `isToldToWait`, whether the server said to wait with status 429, beside `isNotToBeAskedAgain` (`apps/clubhouse-web/src/app/clubhouse_api.ts`)

### U-6 Shared pieces: outcome, help, run rows and words

Files: `apps/clubhouse-web/src/app/run_outcome.ts`, `apps/clubhouse-web/src/app/page_help.ts`, `apps/clubhouse-web/src/app/trust_mark.ts`, `apps/clubhouse-web/src/app/run_rows.ts`, `apps/clubhouse-web/src/app/role_words.ts`, `apps/clubhouse-web/src/app/latest_runs.ts`, `apps/clubhouse-web/src/app/project_rules.ts`, `apps/clubhouse-web/src/app/menu_shown_in.ts`, `apps/clubhouse-web/src/app/heading_focus.ts`, `apps/clubhouse-web/src/app/sign_in_page.ts`, `apps/clubhouse-web/src/app/addresses.ts`
Depends on: U-5

- [x] T-22 [AC-34] Add `outcomeOf`, saying a run's status and mark in one sentence of words (`run_outcome.ts`)
- [x] T-23 [AC-37] Add `PageHelp`, a help button beside a heading that shows and hides its explanation (`page_help.ts`)
- [x] T-73 [R-27] Key the outcome words by `State` (`run_outcome.ts`)
- [x] T-74 [R-17] Give `TrustMark` an input `explained`, true by default, that leaves out what the mark proves when false (`trust_mark.ts`)
- [x] T-75 [R-26] [R-31] Add `RunRows`: Run, Repository where asked, Kind of work, Outcome, the mark's word, Received (`run_rows.ts`)
- [x] T-76 [R-26] Add `withMoreRuns`, adding a further page of runs to those shown (`run_rows.ts`)
- [x] T-77 [R-19] [R-27] Add `role_words.ts`: how each role gets a link code, and what somebody in no project is told (`role_words.ts`)
- [x] T-78 [R-28] Put `LatestRuns` in a file of its own (`latest_runs.ts`)
- [x] T-79 [R-28] Put `mayChangeProjects`, `keysShowEverything` and `projectsLimit` in a file of their own (`project_rules.ts`)
- [x] T-80 [R-23] Add `MenuShownIn`, putting a menu's overlay inside a landmark through the public `getContainerElement` only (`menu_shown_in.ts`)
- [x] T-111 [R-49] Add the Try again handler that moves the focus to the heading once the reload resolves (`heading_focus.ts`)
- [x] T-112 [R-49] Let `focusOn` pass focus options on (`heading_focus.ts`)
- [x] T-113 [R-51] Add `runPageOf` (`run_rows.ts`)
- [x] T-114 [R-51] Use `runPageOf` (`latest_runs.ts`)
- [x] T-115 [R-53] Use `Role`, and add `howToLink` (`role_words.ts`)
- [x] T-116 [R-54] Default the landmark to the host's nearest `main`, and correct the comment (`menu_shown_in.ts`)
- [x] T-117 [R-55] Give the keys note as the fact alone, and the limits sentence on its own (`project_rules.ts`)
- [x] T-136 [R-64] Stop exporting `ASK_FOR_A_LINK_CODE` (`role_words.ts`)
- [x] T-137 [R-67] Let `howToLink` take a role not yet known, and give it a member's words (`role_words.ts`)
- [x] T-138 [R-66] Add `checkoutPageOf`, and build `runPageOf` on it (`run_rows.ts`)
- [x] T-139 [R-63] Use `tryAgainFocusing` for Try again, dropping the page's own copy (`sign_in_page.ts`)
- [x] T-152 [R-79] Add `addresses.ts`, holding `AREAS` and the address of a project's, a checkout's and a run's page with the route paths they match (`addresses.ts`)
- [x] T-153 [R-79] Take `checkoutPageOf` and `runPageOf` out, now given by `addresses.ts` (`run_rows.ts`)
- [x] T-154 [R-79] Take `runPageOf` from `addresses.ts` (`latest_runs.ts`)
- [x] T-155 [R-83] Declare `pageHeading` and `tryAgain` among the fields, above `refusalRead` (`sign_in_page.ts`)
- [x] T-172 [R-90] Export the names of the route parameters, and build the route paths from them (`addresses.ts`)
- [x] T-173 [R-94] Declare the three areas by name, and build `AREAS` from them in the bar's order (`addresses.ts`)
- [x] T-174 [R-97] Say that each area holds the route path of its own page (`addresses.ts`)
- [x] T-175 [R-89] Work out each run's address once, when the runs are given, not in the template (`latest_runs.ts`)

### U-7 Projects pages

Files: `apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/project_page.ts`
Depends on: U-5, U-6

- [x] T-24 [AC-21] Show each project with its repositories, its number of people and its latest runs linking to their pages (`projects_page.ts`)
- [x] T-25 [AC-22] Show a project's reasons for attention in words on its entry (`projects_page.ts`)
- [x] T-26 [AC-23] Open the make-project form from a Make a project button, for an administrator (`projects_page.ts`)
- [x] T-27 [AC-24] Offer a member no way to make a project (`projects_page.ts`)
- [x] T-28 [AC-35] [AC-36] [AC-37] Move the definition of a project into the empty state and the page's help (`projects_page.ts`)
- [x] T-29 [AC-25] Show a project's repositories, people and latest runs under headings of their own (`project_page.ts`)
- [x] T-30 [AC-26] Open each section's add form from its Add button, with the focus in its field (`project_page.ts`)
- [x] T-31 [AC-27] Offer Remove from a menu on each row, opening `RemoveDialog` as today (`project_page.ts`)
- [x] T-32 [AC-28] Show a member no Add button and no row menu (`project_page.ts`)
- [x] T-33 [AC-35] Say what belongs in each empty section and what to do first (`project_page.ts`)
- [x] T-81 [R-28] Use `LatestRuns` and the project rules from their own files, removing them here (`projects_page.ts`)
- [x] T-82 [R-27] Tell somebody in no project with the words of `role_words.ts` (`projects_page.ts`)
- [x] T-83 [R-28] Use `LatestRuns` and the project rules from their own files (`project_page.ts`)
- [x] T-84 [R-19] Say the empty Latest runs text for the caller's role (`project_page.ts`)
- [x] T-85 [R-23] Show each row menu inside `main` with `MenuShownIn` (`project_page.ts`)
- [x] T-86 [R-33] Put `PageHelp` beside the project page's heading, saying what a repository and a person are in a project (`project_page.ts`)
- [x] T-87 [R-35] Remove the stray `&ngsp;` after the Latest runs heading (`project_page.ts`)
- [x] T-118 [R-49] Use the Try again handler of `heading_focus.ts` (`projects_page.ts`)
- [x] T-119 [R-52] Use the Try again handler of `heading_focus.ts` (`project_page.ts`)
- [x] T-120 [R-53] Say how to link with `howToLink` (`project_page.ts`)
- [x] T-121 [R-54] Give the row menus no landmark, removing the document query (`project_page.ts`)
- [x] T-122 [R-55] Put the limits sentence in Help where the server takes keys (`projects_page.ts`)
- [x] T-123 [R-55] Put the limits sentence in Help where the server takes keys (`project_page.ts`)
- [x] T-140 [R-67] Give `howToLink` the role as it is known, dropping the page's own default (`project_page.ts`)
- [x] T-156 [R-79] Link each project with `projectPageOf` (`projects_page.ts`)
- [x] T-157 [R-79] Build the way back to All projects from the Projects area of `addresses.ts` (`project_page.ts`)
- [x] T-176 [R-90] Read the project's parameter by the name `addresses.ts` gives (`project_page.ts`)
- [x] T-177 [R-93] Work out each project's attention, repositories and people once per list, in `asRow` (`projects_page.ts`)

### U-8 Repositories page

Files: `apps/clubhouse-web/src/app/checkouts_page.ts`, `apps/clubhouse-web/src/app/repositories_page.ts`, `apps/clubhouse-web/src/app/checkout_page.ts`
Depends on: U-5, U-6

- [x] T-34 [AC-29] Move `CheckoutsPage` to `RepositoriesPage` in `repositories_page.ts`, headed Repositories, each repository with its checkouts beneath it (`checkouts_page.ts`, `repositories_page.ts`)
- [x] T-35 [AC-30] Open the link-code form from a Link a checkout button, for an administrator (`repositories_page.ts`)
- [x] T-36 [AC-31] Show no Link a checkout button to anyone else (`repositories_page.ts`)
- [x] T-37 [AC-35] [AC-36] [AC-37] Move the definition of a checkout into the empty state and the page's help (`repositories_page.ts`)
- [x] T-38 [AC-36] [AC-38] Replace the checkout page's "All checkouts" way back with a link to Repositories, keeping its content (`checkout_page.ts`)
- [x] T-88 [R-16] Show the checkout's repository as a fact, with no paragraph above its runs (`checkout_page.ts`)
- [x] T-89 [R-25] [R-26] List the checkout's runs with `RunRows` and add pages with `withMoreRuns` (`checkout_page.ts`)
- [x] T-90 [R-34] Move the focus to the heading when Try again succeeds (`checkout_page.ts`)
- [x] T-91 [R-19] [R-27] Take the link-code step and the in-no-project sentence from `role_words.ts` (`repositories_page.ts`)
- [x] T-92 [R-30] Clear the shown code and the repository field when Link a checkout is folded (`repositories_page.ts`)
- [x] T-93 [R-34] Move the focus to the heading when Try again succeeds (`repositories_page.ts`)
- [x] T-124 [R-49] Use the Try again handler of `heading_focus.ts` (`repositories_page.ts`)
- [x] T-125 [R-49] Use the Try again handler of `heading_focus.ts` (`checkout_page.ts`)
- [x] T-126 [R-51] Use `runPageOf` (`checkout_page.ts`)
- [x] T-127 [R-56] Clear a refusal shown when Link a checkout is folded (`repositories_page.ts`)
- [x] T-141 [R-66] Link each checkout with `checkoutPageOf` (`repositories_page.ts`)
- [x] T-158 [R-79] Take `runPageOf` from `addresses.ts`, and build the way back to Repositories from its area (`checkout_page.ts`)
- [x] T-159 [R-79] Take `checkoutPageOf` from `addresses.ts` (`repositories_page.ts`)
- [x] T-160 [R-81] Work out each checkout's address once per list, as the run tables do, not in the template (`repositories_page.ts`)
- [x] T-178 [R-90] Read the checkout's parameter by the name `addresses.ts` gives (`checkout_page.ts`)
- [x] T-179 [R-98] Import `./addresses.js` in its place among the relative imports (`repositories_page.ts`)

### U-9 Runs pages

Files: `apps/clubhouse-web/src/app/runs_page.ts`, `apps/clubhouse-web/src/app/run_page.ts`
Depends on: U-5, U-6

- [x] T-39 [AC-32] Add `RunsPage`, listing the runs with repository, loop, outcome, mark and time, each linking to its run (`runs_page.ts`)
- [x] T-40 [AC-33] Add Show more to the Runs page with `ShowMore` and `loadMore` (`runs_page.ts`)
- [x] T-41 [AC-35] Say on the Runs page what belongs there when there is no run (`runs_page.ts`)
- [x] T-42 [AC-37] Put `PageHelp` beside the Runs page's heading, explaining a run's outcome and its mark (`runs_page.ts`)
- [x] T-43 [AC-34] State the run's outcome with `outcomeOf` directly under the run page's heading (`run_page.ts`)
- [x] T-44 [AC-38] Replace the run page's "All checkouts" way back with links to Runs and to its checkout (`run_page.ts`)
- [x] T-94 [R-26] [R-31] List the runs with `RunRows`, with their repository, and add pages with `withMoreRuns` (`runs_page.ts`)
- [x] T-95 [R-19] Say the empty Runs text for the caller's role (`runs_page.ts`)
- [x] T-96 [R-34] Move the focus to the heading when Try again succeeds (`runs_page.ts`)
- [x] T-97 [R-34] Move the focus to the heading when Try again succeeds (`run_page.ts`)
- [x] T-128 [R-49] Use the Try again handler of `heading_focus.ts` (`runs_page.ts`)
- [x] T-129 [R-49] Use the Try again handler of `heading_focus.ts` (`run_page.ts`)
- [x] T-130 [R-51] Use `runPageOf` (`runs_page.ts`)
- [x] T-131 [R-53] Say how to link with `howToLink` (`runs_page.ts`)
- [x] T-142 [R-67] Give `howToLink` the role as it is known, dropping the page's own default (`runs_page.ts`)
- [x] T-143 [R-66] Link back to the checkout with `checkoutPageOf` (`run_page.ts`)
- [x] T-161 [R-79] Take `runPageOf` from `addresses.ts` (`runs_page.ts`)
- [x] T-162 [R-79] Take `checkoutPageOf` from `addresses.ts`, and build the way back to Runs from its area (`run_page.ts`)
- [x] T-180 [R-90] Read the checkout's and the run's parameters by the names `addresses.ts` gives (`run_page.ts`)
- [x] T-188 [R-89] Give each run its address through `withRunPage` of `run_rows.ts`, in place of a copy of it (`runs_page.ts`)

### U-10 Frame, routes and styles

Files: `apps/clubhouse-web/src/app/app.ts`, `apps/clubhouse-web/src/app/routes.ts`, `apps/clubhouse-web/src/styles.scss`
Depends on: U-7, U-8, U-9

- [x] T-45 [AC-1] Draw a navigation bar of Projects, Repositories and Runs for a signed-in person (`app.ts`)
- [x] T-46 [AC-2] Leave Projects out of the navigation bar for the reader key (`app.ts`)
- [x] T-47 [AC-3] Mark the link of the current area as the current page (`app.ts`)
- [x] T-48 [AC-4] Put who is signed in at the top of an account menu (`app.ts`)
- [x] T-49 [AC-5] Move Sign out into the account menu (`app.ts`)
- [x] T-50 [AC-6] Fold the navigation behind one button at narrow widths (`app.ts`)
- [x] T-51 [AC-1] [AC-6] Style the navigation bar, the account menu and the folded navigation (`styles.scss`)
- [x] T-52 [AC-21] [AC-25] Style the project entries and sections (`styles.scss`)
- [x] T-53 [AC-7] [AC-8] Send the home address to Projects, or to Repositories for the reader key (`routes.ts`)
- [x] T-54 [AC-29] [AC-32] Add the `repositories` and `runs` addresses (`routes.ts`)
- [x] T-55 [AC-3] [AC-38] Mark each address with the area it belongs to, keeping the checkout, run and project addresses (`routes.ts`)
- [x] T-98 [R-18] Link Projects only for a caller known to be an administrator or a member (`app.ts`)
- [x] T-99 [R-23] Use `MenuShownIn` from its own file, removing the overrides of `_createContainer` (`app.ts`)
- [x] T-100 [R-29] Ask who is signed in again only when a session is lost, or gained while no caller is known (`app.ts`)
- [x] T-101 [R-37] Fold the navigation on every `NavigationEnd` (`app.ts`)
- [x] T-102 [R-20] Catch only a server problem in the home guard, and rethrow anything else (`routes.ts`)
- [x] T-132 [R-47] Ask again on a `NavigationEnd` while a session is held, no caller is known and no request is in flight (`app.ts`)
- [x] T-133 [R-57] Reset the count of retries when a new round of asking starts (`app.ts`)
- [x] T-134 [R-49] Focus the shown page's heading with `focusOn` (`app.ts`)
- [x] T-163 [R-79] Build the routes from `AREAS` and the route paths of `addresses.ts`, keeping no list of its own (`routes.ts`)
- [x] T-164 [R-79] Take `AREAS` from `addresses.ts` (`app.ts`)
- [x] T-165 [R-78] Start no asking on a page shown once the server said not to be asked again (a 429, or an answer in another shape), and say so where the frame's asking is described (`app.ts`)
- [x] T-166 [R-82] Write the rule for `header.frame, .listed li` as one block (`styles.scss`)
- [x] T-181 [R-90] Read the checkout's and the run's parameters by the names `addresses.ts` gives (`routes.ts`)
- [x] T-182 [R-87] Start a new round of asking on a page shown once a minute has passed since a 429, and say so where the frame's asking is described (`app.ts`)
- [x] T-183 [R-91] Say where the frame's asking is described that the home guard's own asking, and a session gained on a first load, may ask again straight after a 429; correct the comment on the first asking (`app.ts`)
- [x] T-184 [R-92] Work out each area's address once, in the `areas` computed (`app.ts`)

### U-11 Page README

Files: `apps/clubhouse-web/README.md`
Depends on: U-10

- [x] T-56 [AC-1] [AC-29] [AC-32] Describe the navigation, the home page by role and each page as it now is (`apps/clubhouse-web/README.md`)
- [x] T-103 [R-26] [R-28] [R-35] Describe the new shared files, and make the line on `trust_mark` say what it does (`apps/clubhouse-web/README.md`)
- [x] T-135 [R-47] [R-55] Say that the frame asks again on the next page, and where the keys note's second sentence now is (`apps/clubhouse-web/README.md`)
- [x] T-144 [R-63] Say that the sign-in page's Try again uses `heading_focus.ts` too (`apps/clubhouse-web/README.md`)
- [x] T-145 [R-70] Wrap the long line on the run's page at 80 characters (`apps/clubhouse-web/README.md`)
- [x] T-167 [R-80] Say that `addresses.ts` gives the areas and every page's address, and that each link to a page takes it (`apps/clubhouse-web/README.md`)
- [x] T-168 [R-78] Say that the frame does not ask again on the next page once the server said to wait or answered in another shape (`apps/clubhouse-web/README.md`)
- [x] T-185 [R-87] Say that a 429 stops the asking on pages shown for a minute, and an answer in another shape for good (`apps/clubhouse-web/README.md`)
- [x] T-186 [R-91] Say that the home guard's own asking, and a session gained on a first load, may ask again straight after a 429 (`apps/clubhouse-web/README.md`)
- [x] T-187 [R-95] Say that `addresses.ts` builds the address of every page but sign-in, which the server connection and the routes write (`apps/clubhouse-web/README.md`)
