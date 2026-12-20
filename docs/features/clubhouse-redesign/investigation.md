# Clubhouse page redesign — investigation

## How it works today

**The page's frame.** `apps/clubhouse-web/src/app/app.ts` (`App`) draws a header with the product name and, once somebody is known, a loose row holding a Projects link (administrators only, `administrator()`), the caller's name (`name()`) and a Sign out button (`signOut()`, which calls `ClubhouseApi.signOut` and then loads `/` anew). There is no navigation bar and no mark of the current page. `pageShown()` moves the focus to the new page's `h1` on every navigation after the first. A problem with signing out shows as an alert above the page.

**Addresses.** `src/app/routes.ts` maps `''` to `CheckoutsPage` (title "Checkouts"), `checkouts/:checkout` to `CheckoutPage`, `checkouts/:checkout/runs/:run` to `RunPage`, `projects` to `ProjectsPage`, `projects/:project` to `ProjectPage`, `sign-in` to `SignInPage` (shown only in place of another page, `inPlaceOfAnotherPage`), and everything else back to `''`. There is no `repositories` or `runs` address.

**Pages.**

- `checkouts_page.ts` (`CheckoutsPage`) opens with a paragraph defining a checkout, lists each repository (`h2`) with a table of its checkouts (link, level, last record, revoked note), pages with `ShowMore` and `joined()`, explains how to link a first checkout when the list is empty (`@empty`, with a role switch), and, for an administrator, always shows the "Make a link code" form below.
- `projects_page.ts` (`ProjectsPage`) has a "Way back" link to `/`, a paragraph defining a project, the `keysShowEverything` note, a table of projects with counts of repositories and people, and an always-open form to make a project, which announces "… was made." in a status line.
- `project_page.ts` (`ProjectPage`) lists a project's repositories and people, each row with a Remove button that opens `RemoveDialog` (`remove_dialog.ts`), with always-open add forms.
- `checkout_page.ts` lists one checkout's runs (state, mark, time) and the refusals; administrators revoke it there.
- `run_page.ts` (`RunPage`) opens with "Way back" links, the heading, then a `dl` of kind of work, state and time received, then the trust mark with Check again, then the goal and the phases. The outcome (state) is the second fact of a definition list, not a sentence.

**Calling the server.** `clubhouse_api.ts` (`ClubhouseApi`) is the only file that calls the server. Every answer is parsed with zod (`CHECKOUT_LIST`, `PROJECT_LIST`, `PROJECT`, `RUN_LIST`, `RUN`, …). `ask()` sends a person without a session to the sign-in page in place of the page (AC-39 today). `PROJECT_LIST` is `{projects: [{id, name, repositories: count, people: count}]}`.

**The server.**

- `access/AccessRules.kt` names every address and who may call it. `PROJECTS` (`/api/projects`, `/api/projects/**`) is `hasAuthority(ADMINISTRATOR)`: a member and the reader key get 403 from `NotAllowed`, which records the refusal. `READ` (`/api/checkouts`, `/api/checkouts/*/runs`, `/api/checkouts/*/runs/*`) is open to every signed-in role. `PAGE` lists the page's own addresses (`/`, `/checkouts/**`, `/projects/**`, files); any other address is `denyAll`.
- `install/PageRoutes.kt` serves `index.html` at `/`, `/index.html`, `/checkouts/**` and `/projects/**` only.
- `project/ProjectRoutes.kt`: `GET /api/projects` gives `ProjectList(store.list())`; `GET /api/projects/{project}` gives `ProjectView` or `NO_SUCH_PROJECT` (404, "No project is held under this id."). Changes lock the projects table and record use.
- `project/ProjectStore.kt`: `list()` reads every project with counted sub-selects, ordered by name, at most `MOST_PROJECTS` (200); `find()` reads names of repositories and addresses of people.
- `access/Caller.kt`: `seenBy` is the member's email address, null for administrator and reader. `checkout/CheckoutStore.kt` limits a member's checkouts with `IN_A_PROJECT_OF_THEIRS` (a join of `project_repositories` and `project_people` on `email = :seenBy`), read on every lookup.
- `record/RecordRoutes.kt` `GET /api/checkouts/{checkout}/runs` checks the checkout is seen (`checkouts.find(checkout, caller.seenBy)`, 404 otherwise), then pages `records.runs(checkout, place, PAGE_SIZE + 1)` with `pageOf`; an `after` that does not parse is `NO_SUCH_PAGE` (400).
- `record/RecordStore.kt` `runs()` reads one checkout's runs by `(received_at, id) <` the place, newest first. `runs.state` holds the run's status as lilcaddie sent it (`record.run.status`: one of `RUN_STATUSES` in `packages/core/src/store/schema.ts`: active, paused, escalated, completed, failed, aborted). `runs.mark` holds verified, signed or not verified.
- `http/Paging.kt`: `PAGE_SIZE = 100`, `pageOf`.

## Relevant code

- `apps/clubhouse-web/src/app/app.ts` — `App`: the header to become the navigation bar and account menu; `pageShown` focus.
- `apps/clubhouse-web/src/app/routes.ts` — `routes`: the home address, and new `repositories` and `runs` addresses.
- `apps/clubhouse-web/src/app/clubhouse_api.ts` — `ClubhouseApi`, `PROJECT_LIST`, `PROJECT`, `RUN_LIST`: new answers and their shapes go here only.
- `apps/clubhouse-web/src/app/checkouts_page.ts` — `CheckoutsPage`, `joined`, `WHAT_LEAVES`: becomes the Repositories page; the link-code form moves behind a Link a checkout button.
- `apps/clubhouse-web/src/app/projects_page.ts` — `ProjectsPage`, `keysShowEverything`, `projectsLimit`: the richer project entries and the Make a project button.
- `apps/clubhouse-web/src/app/project_page.ts` — `ProjectPage`: sections with Add buttons and row menus.
- `apps/clubhouse-web/src/app/remove_dialog.ts` — `RemoveDialog`: kept as it is, opened from the row menu.
- `apps/clubhouse-web/src/app/run_page.ts` — `RunPage`: outcome sentence under the heading.
- `apps/clubhouse-web/src/app/checkout_page.ts` — `CheckoutPage`: its run rows are the model for the Runs page's rows.
- `apps/clubhouse-web/src/app/show_more.ts` — `ShowMore`, `loadMore`: reused for the Runs page's Show more.
- `apps/clubhouse-web/src/app/trust_mark.ts` — `TrustMark`: the mark in words, reused on the Runs page and in the outcome.
- `apps/clubhouse-web/src/app/heading_focus.ts` — `focusOn`: reused where a form opens or Try again succeeds.
- `apps/clubhouse-web/src/styles.scss` — the shared styles the navigation bar and menus need.
- `apps/clubhouse-web/src/app/*.test.ts` — `app.test.ts`, `pages.test.ts`, `projects_page.test.ts`, `project_page.test.ts`, `running_text.test.ts`: how the page is tested (Vitest with jsdom and `HttpTestingController`).
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt` — `PROJECTS`, `READ`, `PAGE`: who may read projects, a new runs address, the new page addresses.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt` — serves the page at the new addresses.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt` and `ProjectStore.kt` — `list`, `find`, `ProjectCounts`, `ProjectView`, `NO_SUCH_PROJECT`, `MOST_PROJECTS`: what a project answer holds, and for whom.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt` — `IN_A_PROJECT_OF_THEIRS`, `seen`: the one rule for what a member sees, to be used again, not written twice.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt` and `RecordStore.kt` — `list`, `runs`, `SELECT_RUNS`, `heldRun`, `RunPlace`, `placeIn`, `placeText`, `NO_SUCH_PAGE`: the paging of runs to follow for a list across checkouts.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Paging.kt` — `PAGE_SIZE`, `pageOf`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Caller.kt` — `seenBy`, `role`.
- `apps/clubhouse-api/src/main/resources/db/migration/V1__checkouts_and_records.sql` — `runs_by_time` is an index on `(checkout_id, received_at desc, id desc)` only.
- `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/project/ProjectsTest.kt`, `checkout/SeeingTest.kt`, `record/LookingTest.kt`, `access/AccessTest.kt`, `testing/CompanyServerTest.kt` — how projects, what a member sees, reading runs and the access rules are tested.
- `apps/clubhouse-web/README.md` and `apps/clubhouse-api/README.md` — each page and address is described there.

## Constraints

- **Arrangement.** (a) The server's source is grouped by the part of the product it serves (`access/`, `checkout/`, `project/`, `record/`, `http/`), each with its own routes and store: `project/ProjectRoutes.kt`, `record/RecordRoutes.kt`. The page is one flat folder with one file per page or piece: `src/app/projects_page.ts`, `src/app/show_more.ts`. (b) Server tests mirror the main package under `src/test/kotlin/…`: `project/ProjectsTest.kt`, `record/LookingTest.kt`; page tests sit beside the code: `src/app/project_page.test.ts`, `src/app/show_more.test.ts`. (c) Kotlin files are PascalCase nouns (`ProjectStore.kt`, `CheckoutRoutes.kt`); page files are snake_case with `_page` for a page (`run_page.ts`, `remove_dialog.ts`). (d) Code several server packages use lives in `http/` or `access/` (`http/Paging.kt`, `access/RandomText.kt`); the page shares through small files in `src/app` (`heading_focus.ts`, `trust_mark.ts`). (e) `record` imports `checkout` (`RecordRoutes.kt` imports `NO_SUCH_PAGE`); `project` imports `access` and `http`, never `checkout` or `record` (a decision of an earlier run, recorded in memory: "project may not import checkout"). In the page, only `clubhouse_api.ts` calls the server.
- **One rule for what a member sees.** `IN_A_PROJECT_OF_THEIRS` in `CheckoutStore.kt` decides it, read on every lookup. A list of runs across checkouts and a member's projects have to use the same rule, not a second copy (ENGINEERING.md, one source of truth).
- **Exact answers in tests.** `ProjectsTest.kt` asserts the whole JSON of `GET /api/projects` (`{"projects":[{"id":…,"name":…,"repositories":2,"people":1}]}`). Adding fields to that answer changes what those tests expect.
- **Access is listed, not inferred.** A new address is refused to everyone (`anyRequest().denyAll()`) until `AccessRules.kt` names it; a new page address is not served until `PAGE` and `PageRoutes.kt` name it.
- **Content security policy.** The page runs under a strict policy with Trusted Types (`AccessRules.kt`, `CONTENT_SECURITY_POLICY`): only Angular's and Angular Material's own policies. Menus must come from Angular Material (already a dependency) or plain elements.
- **Repository rules.** `AGENTS.md` and `docs/ENGINEERING.md`: parse outside data (zod in the page), named exports, `readonly`, no new dependency without asking, never edit migrations V1–V4, Prettier owns formatting; `pnpm verify` needs JDK 25 and Docker for the server's tests.
- **Sizes.** At most 200 projects (`MOST_PROJECTS`), 200 repositories and 500 people a project, 100 rows to a page (`PAGE_SIZE`).

## Unknowns

- **An index for runs across checkouts.** The only index on `runs` starts with `checkout_id`. A list of every visible run ordered by time received, paged 100 at a time, would read and sort every run for each page without an index on `(received_at desc, id desc)`. Adding one is a new migration, which the spec's non-goals rule out ("no change to … the migrations"). How large `runs` grows in use is not known. To find out: measure the query on a database with many runs, or ask the owner whether an index-only migration is acceptable.
- **Whether the reader key may read the new runs list.** The spec says yes (every signed-in person, AC-17), as `READ` already lets the reader see every checkout's runs; I have not found anything that says otherwise.
- **Members' project answers.** Whether `/api/projects/{project}` for a member should hide the other people's addresses was not raised; the spec gives a member the same view as an administrator (AC-11). Not confirmed with the owner beyond the spec.
- **Angular Material's menu under the policy.** `MatMenu` uses an overlay like `MatDialog`, which works under the policy today (the Remove dialog); I have not run `MatMenu` there.
- **Today's test run.** The page's own tests were run to show the current behaviour (see the evidence); the server's were not run in this phase.
