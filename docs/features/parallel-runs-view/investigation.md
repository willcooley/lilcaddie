# Parallel runs, seen in one place — investigation

## How it works today

**What the first page shows.** `Overview` in
`packages/viewer/src/web/overview.tsx` is the Now page. It is given
`state.runs` and lists those with `live` set under "Working now", and what
waits under "Waiting on you". `state` comes from `/api/state`, which
`packages/viewer/src/server.ts` answers with `stateView(engine, checkout)`
(`packages/viewer/src/snapshot.ts`) for one checkout: the one the viewer
was started in, or the one named by the `checkout` query parameter
(`CHECKOUT_PARAM` in `packages/viewer/src/api.ts`). So the first page holds
one checkout's runs.

**What already gathers every checkout.** `applicationsView(started)` in
`packages/viewer/src/applications.ts` walks the folder the viewer was
started in and each path in the person's `applications.json`
(`readApplications`), at most 51 of them (`MAX_APPLICATIONS + 1`), and for
each calls `workView(root, started, null, started)` from
`packages/viewer/src/work.ts`. `workView` lists the repository's checkouts
with `listGitWorktrees` (`packages/core/src/orchestrator/worktree.ts`) and
builds one `WorkItemView` per checkout in `itemView`: its id
(`checkoutId`), path, branch, whether it has a record (`projectState`:
`absent`, `unused`, `ready`), and, where it does, `run`: the checkout's
live run, or failing that its latest, taken from `stateView`. A record that
cannot be opened gives `project: 'unreadable'` and the reason in `problem`.
A run carries `status`, `live`, `phase`, `phaseIndex`, `phases`, `goal`,
`loop` and `updatedAt` (`runSchema` in `api.ts`). The Applications page
(`packages/viewer/src/web/apps_page.tsx`) draws this, and links a run with
`addressOf(scopeOf(item), '#/runs/<id>')`, which opens the run's page with
that checkout's record.

**How the page learns of a change.** `useViewer` in
`packages/viewer/src/web/client.ts` opens one `EventSource` on
`/api/changes` for the checkout being looked at. The server
(`server.ts`, the `setInterval` at `POLL_MS` = 1 s) reads that checkout's
ledger head with `openRecord(...).ledgerHead()` and writes a `change` event
when it moves. On an event the page calls `refresh` and `refreshWide`;
`refreshWide` fetches `/api/applications` among others. The server keeps
the applications view for 8 s (`lately`, `CHECKOUTS_FRESH_MS`). So a run
starting in another checkout reaches the page only when something is next
recorded in the checkout being looked at.

**Who may read.** Every path under `/api/` is refused with status 401 and
`{error}` unless the request carries the viewer's key
(`carriesKey` in `server.ts`).

**Starting a run in a checkout of its own.** `lilcaddie work start
<work-id>` (`apps/cli/src/commands/work.ts`, `humanOnly`) calls
`Engine.startWork` (`packages/core/src/engine/engine.ts`), which asserts a
person (`assertHuman`), claims a queued piece of work, and calls
`addWorktree(root, 'work/<id>', '<repository>.<id>')`
(`packages/core/src/orchestrator/worktree.ts`): `git worktree add -q -b
<branch> <folder beside the repository>`, refused where the folder exists
or the branch is not of the form `WORK_BRANCH` allows. It starts no run:
the command prints "There: lilcaddie start …". `lilcaddie start`
(`apps/cli/src/commands/run.ts`) starts a run in the folder it is typed in.
A worktree whose definitions equal a trusted repository's, and which that
repository's git lists, is not asked for trust again (`vouchedFor` in
`packages/core/src/project/trust.ts`).

**Where that falls short, seen today.** This repository ignores
`.lilcaddie/` in git (`.gitignore`, line 13), so a new worktree has no
definitions and `lilcaddie start` there answers "No .lilcaddie directory
found". This run's own worktree was given them by copying the folders by
hand.

## Relevant code

- `packages/viewer/src/applications.ts` — `applicationsView`,
  `readableRoots`, `canonical`: already gathers every checkout of every
  application; the list of live runs can be drawn from it.
- `packages/viewer/src/work.ts` — `workView`, `itemView`, `checkoutId`,
  `resolveCheckout`: one item per checkout, with its run and its problem.
- `packages/viewer/src/api.ts` — `runSchema`, `workItemSchema`,
  `applicationsSchema`, `API`, `CHECKOUT_PARAM`: the shapes sent; a new
  shape for the list would be declared here.
- `packages/viewer/src/server.ts` — the `/api/applications` route, `lately`,
  the `/api/changes` watcher and `carriesKey`: where a route is added and
  where a change elsewhere would have to be noticed.
- `packages/viewer/src/web/client.ts` — `useViewer`, `refreshWide`,
  `addressOf`: where the page fetches and how it links to another checkout.
- `packages/viewer/src/web/overview.tsx` — `Overview`, `RunRow`,
  `homeSentence`: the first page.
- `packages/viewer/src/web/apps_page.tsx` — `standingOf`, `STANDING_TONE`,
  `whereabouts`, `scopeOf`: how a run in another checkout is drawn and
  linked today; to reuse, not write again.
- `packages/viewer/src/web/kit.tsx` — `Section`, `RowList`, `Row`,
  `StandingMark`, `Empty`, `Notice`: the page's building blocks.
- `packages/viewer/src/web/app.tsx` — passes `applications` to the pages.
- `packages/viewer/src/applications.test.ts`,
  `packages/viewer/src/work.test.ts`, `packages/viewer/src/server.test.ts` —
  how this area is tested: real git repositories in a temporary folder, a
  real store, a real server on port 0.
- `packages/core/src/orchestrator/worktree.ts` — `addWorktree`,
  `listGitWorktrees`, `WORK_BRANCH`: making a checkout.
- `packages/core/src/engine/engine.ts` — `startWork`, `startRun`.
- `packages/core/src/project/trust.ts` — `DEFINITION_PATHS`,
  `readDefinitions`, `trustProblem`, `vouchedFor`: what the definitions
  are, and when a worktree is trusted without asking.
- `packages/core/src/project/tune.ts` — `overlayDefinitions` copies the
  folders in `DEFINITION_PATHS` from one checkout into another; the same
  need.
- `packages/core/src/engine/context.ts` — `assertHuman`.
- `apps/cli/src/commands/run.ts` — the `start` command.
- `apps/cli/src/commands/work.ts` — `work start`: the nearest existing
  command, and how it is declared `humanOnly`.
- `apps/cli/src/cli_work.test.ts`, `packages/core/src/work/` tests — how
  making a worktree is tested.
- `docs/GUIDE.md`, `packages/viewer/README.md`,
  `packages/viewer/src/docs/sections/` — where the Now page and the
  commands are described.

## Constraints

- (a) Source is grouped by the part of the product it serves, then by
  role inside the engine: `packages/viewer/src/work.ts`,
  `packages/core/src/orchestrator/worktree.ts`.
- (b) A test sits beside the code it tests: `packages/viewer/src/work.ts`
  and `packages/viewer/src/work.test.ts`; `apps/cli/src/commands/work.ts`
  is tested from `apps/cli/src/cli_work.test.ts`.
- (c) File names are `lower_snake_case` with `.test.ts` for tests:
  `apps_page.tsx`, `git_copy.ts`.
- (d) Code used by more than one package lives in the lowest package both
  can import: `packages/shared/src/glob.ts`, `packages/core/src/index.ts`.
- (e) `shared` imports nothing of the repository; `core` imports `shared`;
  `harness` and `viewer` import `core`; `apps/cli` imports packages;
  packages never import apps (`docs/ENGINEERING.md` R2). The page
  (`packages/viewer/src/web/`) imports `../api.js` only, never the server.
- Shapes sent to the page are zod schemas in `api.ts`, and the page parses
  with them (D1, R1).
- The viewer changes nothing: it opens stores with `createStore: false`
  and actor `viewer`.
- Lists are bounded and named (D10, R4): `MAX_APPLICATIONS`,
  `MAX_QUEUE_SHOWN`.
- `addWorktree` refuses from a sandbox that sends its commands to the
  machine (`commandRunner()`), and takes only branches `WORK_BRANCH`
  allows.
- A person-only command is declared `humanOnly`, and the engine function
  asserts it too (`assertHuman`).
- `site/docs.html` is generated from `packages/viewer/src/docs`; never
  edited by hand (`AGENTS.md`).

## Unknowns

- How long `applicationsView` takes with many checkouts: each one opens a
  store and asks git for changed files. Not measured. It would take a
  repository with twenty worktrees and a timer.
- Whether the 1 s watcher can read every checkout's ledger head each
  second without cost that shows. Not measured.
- What `WORK_BRANCH` allows beyond `work/<id>`: its pattern was not read.
- How the page is laid out at a phone's width with a longer list: needs a
  browser.
