# Clubhouse page redesign — architecture

## Approach

The server gains three read-only things inside the packages that already own them: `project` answers a member with the projects that name them, and gives every project its repository names, its people, its five latest runs and its reasons for attention; `record` answers `GET /api/runs`, the runs of every checkout the caller sees, paged as a checkout's runs are; and `access` names who may call each. What a member sees is decided by one rule, written once in `project/Membership.kt` and applied by `checkoutsSeenBy`, `projectsSeenBy` and `numberOfProjectsNaming`, which the checkouts, the runs list, the projects and the count of a member's projects use. The page keeps its shape (one file per page, `ClubhouseApi` the only caller of the server, zod for every answer, Angular Material for controls): `App` becomes a frame with a navigation bar of plain links and an account menu (`MatMenu`), the home address sends each role to its page, today's Checkouts page becomes the Repositories page, a Runs page is added, and the project and run pages are rearranged. Two small shared pieces are added: a run's outcome in words, and a help button for a page's explanation.

## Components

- `apps/clubhouse-api/.../access/AccessRules.kt` — who may call the new and widened addresses, and the page's new addresses. Changed.
- `apps/clubhouse-api/.../install/PageRoutes.kt` — serves the page's document at `/repositories` and `/runs`. Changed.
- `apps/clubhouse-api/.../project/ProjectStore.kt` — reads projects for a caller: all of them, or those naming a member, with names, people, latest runs and attention. Changed.
- `apps/clubhouse-api/.../project/ProjectRoutes.kt` — passes the caller to the store and answers in the new shapes. Changed.
- `apps/clubhouse-api/.../project/Membership.kt` — which checkouts and which projects a member sees, from one match of their email address: `checkoutsSeenBy` (formerly `IN_A_PROJECT_OF_THEIRS` in `CheckoutStore.kt`), `projectsSeenBy` and `numberOfProjectsNaming`, all `internal`. New.
- `apps/clubhouse-api/.../run/RunWords.kt` — the states a run is stored in and the mark `not verified`, written once for the records and the projects. New.
- `apps/clubhouse-api/.../time/ServerClock.kt` — gains, beside `stored`, `instantIn` and `instantOrNullIn`: the time in a column of a database row, the second where the column may hold none. The project and record stores read their times through `instantIn`; the checkout store reads the nullable `last_record_at` through `instantOrNullIn`. Changed.
- `apps/clubhouse-api/.../checkout/CheckoutStore.kt` — reads checkouts through `checkoutsSeenBy`. Changed.
- `apps/clubhouse-api/.../record/RecordCheck.kt`, `RepeatCheck.kt` — take the stored words from `RunWords.kt`. Changed.
- `apps/clubhouse-api/.../record/RecordStore.kt` — reads one page of runs across the checkouts a caller sees. Changed.
- `apps/clubhouse-api/.../record/RecordRoutes.kt` — `GET /api/runs`. Changed.
- `apps/clubhouse-web/src/app/clubhouse_api.ts` — parses the new answers; `runsEverywhere`. Changed.
- `apps/clubhouse-web/src/app/run_outcome.ts` — `outcomeOf`: a run's status and mark as one sentence. New.
- `apps/clubhouse-web/src/app/page_help.ts` — `PageHelp`: a help button that shows and hides a page's explanation. New.
- `apps/clubhouse-web/src/app/run_rows.ts` — `RunRows`: the table of runs the checkout page and the Runs page share, and `withMoreRuns`. New.
- `apps/clubhouse-web/src/app/addresses.ts` — the addresses of the page: the areas the navigation bar links (`AREAS`), and the address of a project's, a checkout's and a run's page (`projectPageOf`, `checkoutPageOf`, `runPageOf`) with the route paths they match. `routes.ts` builds its routes from it, and every link to one of those pages takes it. New.
- `apps/clubhouse-web/src/app/role_words.ts` — what the pages tell each role to do where it cannot do a thing itself. New.
- `apps/clubhouse-web/src/app/latest_runs.ts` — `LatestRuns`: a project's latest runs, each linking to its page. New.
- `apps/clubhouse-web/src/app/project_rules.ts` — whether projects limit what people see here, and whether the caller may change them. New.
- `apps/clubhouse-web/src/app/menu_shown_in.ts` — `MenuShownIn`: shows a menu's overlay inside a landmark. New.
- `apps/clubhouse-web/src/app/trust_mark.ts` — may show a mark's word without what it proves. Changed.
- `apps/clubhouse-web/src/app/projects_page.ts` — project entries, Make a project button, empty state. Changed.
- `apps/clubhouse-web/src/app/project_page.ts` — sections, Add buttons, row menus, latest runs. Changed.
- `apps/clubhouse-web/src/app/repositories_page.ts` — `RepositoriesPage`, from `checkouts_page.ts`, which is removed. New.
- `apps/clubhouse-web/src/app/checkouts_page.ts` — removed: its page moves to `repositories_page.ts`.
- `apps/clubhouse-web/src/app/checkout_page.ts` — way back to Repositories. Changed.
- `apps/clubhouse-web/src/app/runs_page.ts` — `RunsPage`: runs across checkouts with Show more. New.
- `apps/clubhouse-web/src/app/run_page.ts` — the outcome first. Changed.
- `apps/clubhouse-web/src/app/app.ts` — navigation bar and account menu. Changed.
- `apps/clubhouse-web/src/app/routes.ts` — home by role, new addresses, each address's area. Changed.
- `apps/clubhouse-web/src/styles.scss` — the frame, menus, project entries. Changed.
- `apps/clubhouse-api/README.md`, `apps/clubhouse-web/README.md` — what each address and page does. Changed.

`ProjectStore.find` and `list` accept every input they accept today and add a caller; `RepositoriesPage` shows everything `CheckoutsPage` showed. The projects answer is changed in shape (D-4, one-way).

## File placement

- `apps/clubhouse-web/src/app/run_outcome.ts` — used by: the Runs page, the run page and the projects pages, all in `src/app`. Kind: source. Role: a small shared piece of the page that turns a record's value into words. Copies: `apps/clubhouse-web/src/app/trust_mark.ts`, beside it, which does the same for a mark.
- `apps/clubhouse-web/src/app/page_help.ts` — used by: the projects, repositories and runs pages, all in `src/app`. Kind: source. Role: a small shared component. Copies: `apps/clubhouse-web/src/app/show_more.ts`, beside it.
- `apps/clubhouse-web/src/app/repositories_page.ts` — used by: `routes.ts` only. Kind: source. Role: a page. Copies: `apps/clubhouse-web/src/app/checkouts_page.ts`, whose content it takes, named as `projects_page.ts` is.
- `apps/clubhouse-web/src/app/runs_page.ts` — used by: `routes.ts` only. Kind: source. Role: a page. Copies: `apps/clubhouse-web/src/app/checkout_page.ts`, whose list of runs it follows.

- `apps/clubhouse-web/src/app/run_rows.ts`, `latest_runs.ts`, `menu_shown_in.ts` — used by: two or more pages in `src/app`. Kind: source. Role: a small shared component. Copies: `apps/clubhouse-web/src/app/show_more.ts`, beside them.
- `apps/clubhouse-web/src/app/addresses.ts` — used by: `routes.ts`, the frame and the pages in `src/app`, which may not import `routes.ts` since it imports them. Kind: source. Role: shared rules of the page. Copies: `apps/clubhouse-web/src/app/project_rules.ts`, beside it.
- `apps/clubhouse-web/src/app/role_words.ts`, `project_rules.ts` — used by: two or more pages in `src/app`. Kind: source. Role: shared words and rules of the page. Copies: `apps/clubhouse-web/src/app/run_outcome.ts`, beside them.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/Membership.kt` — used by: `project`, `checkout` and `record`, which may import `project` (only `project` may not import them). Kind: source. Role: a rule of the stores. Copies: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`, beside it.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/run/RunWords.kt` — used by: `record` and `project`, which may not import each other in that direction; so it goes in a folder of its own below both, as the words of time do. Kind: source. Role: stored values. Copies: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/time/WrittenTime.kt`.

Their tests go beside them, as `*.test.ts` in `src/app`, as `show_more.test.ts` and `trust_mark.test.ts` do.

## Data flow

**The list of projects.**

1. The page's Projects page calls `ClubhouseApi.projects()`, which sends `GET /api/projects` with the session cookie.
2. `AccessRules` lets it through for an administrator or a member, refuses the reader key with 403 (recorded by `NotAllowed`), and answers 401 without a session. This is the one place that decides whether this caller may read projects at all.
3. `ProjectRoutes.list` passes `caller.seenBy` (null for an administrator) to `ProjectStore.list`. The store is the one place that decides which projects this caller may see: all, or those that name them, through `projectsSeenBy` in `Membership.kt`, which matches their email address in the same one place as `checkoutsSeenBy`.
4. `ProjectStore.list` runs in one read-only transaction at repeatable read, so its queries see one state: the projects (at most 200, ordered by name); the repositories of those projects (at most 200 each); their people (at most 500 each); each project's five latest runs, by a lateral join over the checkouts of its repositories using `runs_by_time`; and the latest run of each checkout of those repositories, for attention. Five queries, whatever the number of projects. The projects, repositories and people are bounded by the limits the store already keeps, and so is the answer; the checkouts of a repository are not, and the latest-runs and attention reads visit each checkout of every listed repository once through `runs_by_time`, so the work grows with the number of checkouts. Verification times `GET /api/projects` with many checkouts a repository.
5. Attention is worked out in the store from those latest runs: status `escalated` gives "a run is waiting for a person", `failed` gives "a run failed", mark `not verified` gives "a run could not be verified"; each reason at most once a project.
6. The answer is JSON; the page parses it with zod (`PROJECT_LIST`) before anything is shown, and shows a refusal in words where it does not parse.

**One project.**

1. `GET /api/projects/{project}`: the id comes from the address; `AccessRules` lets an administrator or a member through.
2. `ProjectStore.find(project, seenBy)` reads the project only where the caller may see it, in the same query that finds it, so a member asking for another's project gets the same `NO_SUCH_PROJECT` 404 as for none. The id is passed as a parameter, never joined into the text.
3. It adds the five latest runs and the reasons, as in the list.

**The list of runs.**

1. The Runs page calls `ClubhouseApi.runsEverywhere(after?)`: `GET /api/runs?after=…`.
2. `AccessRules` lets any signed-in role through; 401 without a session.
3. `RecordRoutes` checks `after` with `placeEverywhereIn`, a parser of its own for the three-part form `<millis>.<checkout>.<run>` (`RUN_EVERYWHERE_PLACE_FORM`); one that does not parse is `NO_SUCH_PAGE` (400) before the store is read. Its length is bounded by the server's request limits.
4. `RecordStore.runsEverywhere(seenBy, place, PAGE_SIZE + 1)` reads at most 101 rows: runs joined to their checkouts, limited by `checkoutsSeenBy` where `seenBy` is not null, ordered by received time and then checkout and run id, after the place. This is the one place that decides which runs this caller sees.
5. `pageOf` keeps 100 and gives the next place; the page parses the answer with zod and adds a next page below with `loadMore`.

**The frame.**

1. `App` asks `ClubhouseApi.session()` who is signed in, as today; one request is shared while one is in flight, and it is asked again when a session is lost, or gained while no caller is known, and on each page shown while a session is held and nobody is named. A failed asking is tried again three times, after 250, 500 and 1000 ms. An answer in another shape than agreed stops the asking on pages shown; a 429 stops it until a minute has passed. A session lost or gained is asked about whatever the last answer was. The navigation bar shows Projects only to a caller known to be an administrator or a member.
2. Each route names its area in `data`; `App` reads the active route's area and marks that link with `aria-current="page"`.
3. The home address's guard awaits the session's role (a failed request leaves it on the Repositories page; any other error is thrown): the reader key goes to `/repositories`, anyone else to `/projects`. Where nobody is signed in, the page asked for a session shows the sign-in page in its place, as today.

Everything here only reads, so no two callers can change the same record through it; the existing changes keep their lock (`lockAgainstChanges`).

## Decisions

- **D-1** Use OPT-1 for the navigation bar: a `nav` landmark of plain links with `aria-current`, folded behind one disclosure button at narrow widths. Why: site navigation is built from links and disclosures, not the `menu` role, by the WAI-ARIA Authoring Practices; no dependency. Reversible: yes (two-way).
- **D-2** Use OPT-2, Angular Material's `MatMenu`, for the account menu and the row menus. Why: they are menus of actions; it is already a dependency, styled to match, and its overlay works under the policy. Reversible: yes (two-way).
- **D-3** An administrator reads every project, a member only those that name them (404 for others), the reader key none. Why: the owner chose read-only endpoints; 404 says nothing of a project the member is not in. Reversible: no (one-way): what a member was shown cannot be unshown. Waiting for the owner's approval.
- **D-4** Change the answer of `GET /api/projects` to carry names, people, latest runs and attention in place of the counts, and add runs and attention to one project's answer. Why: the page is its only caller and ships with the server; one list, not two. Reversible: no (one-way): a change to an interface. Waiting for the owner's approval.
- **D-5** Read the runs across checkouts with one bounded query and no new index; measure its time in verification. Why: the spec rules migrations out and sets no speed. Reversible: yes (two-way).
- **D-6** A guard on the home address sends each role to its page. Why: the role is known only from the server; one page per address. Reversible: yes (two-way).
- **D-7** Keep the shape of a run in the answer in two places: a project's latest runs (`ProjectStore.kt`) and the runs across checkouts (`RecordRoutes.kt`). Why: `project` may not import `record`, and a shared type would need a third package for six fields. A field-for-field test in `RunsEverywhereTest` keeps the two the same. Reversible: yes (two-way).
- **D-8** Show every `MatMenu` inside the page's `main` landmark with `MenuShownIn`. It gives each trigger its own `OverlayContainer`, which overrides only the public `getContainerElement`, and the landmark defaults to the trigger's nearest `main`. Dialogs are left where Material puts them. Why: a menu outside every landmark is content a screen reader cannot place, and the protected `_createContainer` could break on a library upgrade. A modal dialog inside `main` would hide only the header. Reversible: yes (two-way).

## Alternatives rejected

- OPT-1 for the account and row menus: rejected because they are menus of actions, and focus return and Escape would be ours to write and test when `MatMenu` already does them.
- OPT-2 for the navigation bar: rejected because `MatMenu` gives `role="menu"`, which the Authoring Practices keep for actions, not site navigation.
- OPT-3, the CDK menu: rejected because it is unstyled, so it would look apart from the rest of the page, and `MatMenu` is built on the same overlay.
- OPT-4, `@angular/aria`: rejected because it is a new dependency, which needs the owner's agreement, with far fewer users, for patterns already covered.
- A second address for project summaries: rejected because two lists of projects would have to be kept alike.
- A V5 migration adding an index for runs by time: rejected for now because the spec rules migrations out; it is the owner's to agree if the measured time is too long.
