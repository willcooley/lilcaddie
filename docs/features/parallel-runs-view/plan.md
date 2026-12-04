# Parallel runs, seen in one place — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1 to AC-16 sit on `applicationsView`, a new route in `server.ts` and `Overview`; AC-17 to AC-25 sit on `addWorktree`, `startRun` and the `start` command. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. The watcher's cost is bounded by T-9; a half-made checkout is undone by T-4. No conflicts.
- research.md against investigation.md: the recommended option, OPT-1, widens the watcher `server.ts` already has and adds no dependency. OPT-2, OPT-3 and OPT-4 are not planned. No conflicts.
- One thing the investigation left unread and this plan settles by reading: `WORK_BRANCH` in `packages/core/src/orchestrator/worktree.ts` allows `work/w_<id>` only, so a checkout made for a run needs a branch pattern of its own (T-1).
- Unknowns carried forward: what reading many records' heads costs is not measured; T-9 bounds how many are read and how often, and the tests count the reads.

## Approach

The engine first (U-1): making a checkout for a run, giving it the
definitions, starting the run, and undoing all of it when a step fails.
The command (U-2) is a thin layer over that. The viewer's server (U-3) is
independent of both: a list of live runs built from what
`applicationsView` already gathers, a route for it, and a watcher that
notices a change in any checkout. The page (U-4) draws that list, and the
documents (U-5) come last because they describe what the others built.
U-1 and U-3 can be built at the same time; U-2 needs U-1, U-4 needs U-3,
and U-5 needs U-2 and U-4.

## Work units

### U-1 A run in a checkout of its own

Files: `packages/core/src/orchestrator/worktree.ts`, `packages/core/src/project/beside.ts`, `packages/core/src/project/tune.ts`, `packages/core/src/work/work.ts`, `packages/core/src/index.ts`
Depends on: none

- [x] T-1 [AC-17] Let `addWorktree` take a branch of the form `run/<name>` as well as `WORK_BRANCH` (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-2 [AC-24] Add `removeWorktree`, which takes a checkout and its branch away again (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-3 [AC-18] Export the copying of `DEFINITION_PATHS` from one checkout to another, which `overlayDefinitions` does today, as `copyDefinitions` (`packages/core/src/project/tune.ts`)
- [x] T-4 [AC-17] [AC-18] [AC-19] [AC-20] Add `startBeside`: call `addWorktree`, `copyDefinitions`, then `openProject(...).engine.startRun` in the new checkout, returning its folder, branch and run id; on any failure after the checkout is made, call `removeWorktree` (`packages/core/src/project/beside.ts`)
- [x] T-5 [AC-21] Refuse in `startBeside` with `assertHuman` before anything is made (`packages/core/src/project/beside.ts`)
- [x] T-6 [AC-22] Refuse in `startBeside` where `trustProblem` names a problem and trust is required, before anything is made (`packages/core/src/project/beside.ts`)
- [x] T-7 [AC-23] Export `MAX_GOAL_CHARS` (`packages/core/src/work/work.ts`)
- [x] T-8 [AC-23] [AC-25] Refuse in `startBeside` a goal longer than `MAX_GOAL_CHARS`, a name that is not `NAME_PATTERN`, and a loop the project has not got, before anything is made; pass on `addWorktree`'s refusal where the folder is not a git repository with a commit (`packages/core/src/project/beside.ts`)
- [x] T-9 [AC-17] Export `beside.ts` from the package (`packages/core/src/index.ts`)
- [x] T-37 [R-1] Open the new checkout under the same trust requirement the repository met, held by the test the review asked for (`packages/core/src/project/beside.ts`)
- [x] T-38 [R-2] Where the clean-up fails too, still say why the run was not started, and name the folder and the branch that were left and how to remove them (`packages/core/src/project/beside.ts`)
- [x] T-43 [R-6] Nothing to change in the code: the lint errors were in the test written for R-2 and were put right there (`packages/core/src/project/beside.ts`)

### U-2 The command

Files: `apps/cli/src/commands/run.ts`
Depends on: U-1

- [x] T-10 [AC-17] [AC-19] Give `start` an option `--worktree <name>` that calls `startBeside` in place of `engine.startRun` (`apps/cli/src/commands/run.ts`)
- [x] T-11 [AC-20] Print the new checkout's folder, its branch and the run's id (`apps/cli/src/commands/run.ts`)
- [x] T-12 [AC-21] Refuse `start --worktree` where nobody is at a terminal, as `--force` is refused (`apps/cli/src/commands/run.ts`)
- [x] T-39 [R-5] Keep the summary of `start` to one sentence for each option (`apps/cli/src/commands/run.ts`)

### U-3 The list of live runs, on the server

Files: `packages/viewer/src/api.ts`, `packages/viewer/src/live_runs.ts`, `packages/viewer/src/server.ts`, `packages/viewer/src/index.ts`
Depends on: none

- [x] T-13 [AC-3] [AC-4] [AC-5] Add `liveRunsSchema` and `API.live`: each entry holds the application's name, the checkout's id, branch and folder, and the run as `runSchema` has it (`packages/viewer/src/api.ts`)
- [x] T-14 [AC-1] [AC-2] Add `liveRunsView`, which takes every `WorkItemView` with a live run out of `applicationsView` (`packages/viewer/src/live_runs.ts`)
- [x] T-15 [AC-6] Order the entries in `liveRunsView`: runs that wait on a person first, then by `updatedAt`, newest first (`packages/viewer/src/live_runs.ts`)
- [x] T-16 [AC-7] Mark each entry in `liveRunsView` that waits on a person, with the folder to act in (`packages/viewer/src/live_runs.ts`)
- [x] T-17 [AC-10] [AC-11] List in `liveRunsView` each checkout whose `project` is `unreadable`, and each application with a `problem`, apart from the runs (`packages/viewer/src/live_runs.ts`)
- [x] T-18 [AC-12] [AC-13] Keep at most `MAX_LIVE_RUNS` (50) entries in `liveRunsView`, and count the rest (`packages/viewer/src/live_runs.ts`)
- [x] T-19 [AC-14] [AC-15] Answer `API.live` after the key check every `/api/` path has, with `liveRunsView` (`packages/viewer/src/server.ts`)
- [x] T-20 [AC-8] Have the watcher read the record head of every checkout `liveRunsView` could list, at most `MAX_WATCHED_CHECKOUTS`, every `WIDE_POLL_MS`, while a page is watching (`packages/viewer/src/server.ts`)
- [x] T-21 [AC-8] Send every watching page a `change` event when any of those heads moves, and forget the views `lately` keeps (`packages/viewer/src/server.ts`)
- [x] T-22 [AC-1] Export `liveRunsView` from the package (`packages/viewer/src/index.ts`)
- [x] T-40 [R-3] Announce a change in a checkout to the pages looking at other checkouts only; its own pages were told by the watcher that looks each second (`packages/viewer/src/server.ts`)
- [x] T-41 [R-4] Have the watcher leave out a worktree git calls prunable, as the list does; it keeps asking git and the disk only, because the applications view opens every record and takes seconds (`packages/viewer/src/server.ts`)
- [x] T-42 [AC-1] Build the list from the applications view the server already keeps, so that one refresh reads every record once (`packages/viewer/src/live_runs.ts`, `packages/viewer/src/server.ts`)
- [x] T-46 [AC-8] Notice a checkout made a moment ago within one look: list again when git's own folder of worktrees changes, and keep looking at a listed checkout that has no record yet (`packages/viewer/src/server.ts`)
- [x] T-47 [AC-8] Keep what was read of each checkout until its record's newest entry changes, so that a change in one does not have every other opened and asked of git again (`packages/viewer/src/work.ts`, `packages/viewer/src/applications.ts`, `packages/viewer/src/server.ts`; the first two are outside this plan's units, changed at the owner's word after verification)

### U-4 The first page

Files: `packages/viewer/src/web/client.ts`, `packages/viewer/src/web/overview.tsx`, `packages/viewer/src/web/app.tsx`
Depends on: U-3

- [x] T-23 [AC-8] Fetch `API.live` in `refreshWide`, parsed with `liveRunsSchema` (`packages/viewer/src/web/client.ts`)
- [x] T-24 [AC-1] [AC-2] Pass the list to `Overview` (`packages/viewer/src/web/app.tsx`)
- [x] T-25 [AC-3] [AC-4] [AC-5] Draw one row for each entry with `Row`, `StandingMark`, `standingOf`, `statusWords`, `runTitle` and `whereabouts` (`packages/viewer/src/web/overview.tsx`)
- [x] T-26 [AC-7] Show on a row that waits on a person the folder to act in (`packages/viewer/src/web/overview.tsx`)
- [x] T-27 [AC-16] Link each row with `addressOf` to the run's page under its checkout (`packages/viewer/src/web/overview.tsx`)
- [x] T-28 [AC-9] Say with `Empty` that nothing is going now where the list is empty (`packages/viewer/src/web/overview.tsx`)
- [x] T-29 [AC-11] Name with `Notice` each checkout that was not read (`packages/viewer/src/web/overview.tsx`)
- [x] T-30 [AC-13] Say how many live runs are not listed (`packages/viewer/src/web/overview.tsx`)
- [x] T-44 [R-7] Have the heading say that it speaks of this checkout, and how many runs wait on the person in the others, wherever any does (`packages/viewer/src/web/overview.tsx`)
- [x] T-45 [R-8] Let the side bar's "Go to…" button be named by what it shows, with the longer words as its description and its shortcut declared (`packages/viewer/src/web/app.tsx`)
- [x] T-48 [AC-8] Ask for the list of live runs first and show it as soon as it answers, without waiting for the heavier views (`packages/viewer/src/web/client.ts`)

### U-5 The documents

Files: `docs/GUIDE.md`, `packages/viewer/README.md`, `packages/viewer/src/docs/sections/commands.ts`, `packages/viewer/src/docs/sections/use.ts`, `site/docs.html`
Depends on: U-2, U-4

- [x] T-31 [AC-17] Describe `lilcaddie start --worktree` in the guide's command table (`docs/GUIDE.md`)
- [x] T-32 [AC-1] Describe the list of live runs on the Now page (`docs/GUIDE.md`)
- [x] T-33 [AC-1] Describe the list in the viewer's table of pages (`packages/viewer/README.md`)
- [x] T-34 [AC-17] Add `start --worktree` to the guide's command data (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-35 [AC-1] Add the list to the guide's description of the Now page (`packages/viewer/src/docs/sections/use.ts`)
- [x] T-36 [AC-17] Regenerate the site's guide with `pnpm --filter @lilcaddie/viewer docs:site` (`site/docs.html`)
