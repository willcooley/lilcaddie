# Parallel runs, seen in one place — architecture

## Approach

The viewer already gathers every checkout of every application for its
Applications page, with the run going in each. The list of live runs is
that same gathering, kept to the checkouts whose run is live, ordered and
bounded, sent on a route of its own and drawn on the first page. The
server's watcher, which today reads one record's newest entry each second,
also reads the others', less often, and tells every open page when one
moves. Starting a run in a checkout of its own is `lilcaddie start` with
one more option: the engine makes a git worktree beside the repository,
gives it the repository's definitions, starts the run there, and takes the
worktree away again if any of that fails.

## Components

- `packages/viewer/src/live_runs.ts` — builds the list of live runs from `applicationsView`. New.
- `packages/viewer/src/api.ts` — the list's shape and its address. Changed.
- `packages/viewer/src/server.ts` — the route, and the watcher reading more records. Changed.
- `packages/viewer/src/index.ts` — exports. Changed.
- `packages/viewer/src/web/client.ts` — fetches the list. Changed.
- `packages/viewer/src/web/overview.tsx` — draws it. Changed.
- `packages/viewer/src/web/app.tsx` — hands it to the page. Changed.
- `packages/core/src/project/beside.ts` — starts a run in a checkout of its own. New.
- `packages/core/src/orchestrator/worktree.ts` — a branch form for such a checkout, and taking a checkout away. Changed. `addWorktree` accepts every branch it accepts today and one more form; its result and its failures are the kinds callers already handle.
- `packages/core/src/project/tune.ts` — exports the copying of definitions it already does. Changed.
- `packages/core/src/work/work.ts` — exports the limit on a goal's length. Changed.
- `apps/cli/src/commands/run.ts` — `start --worktree <name>`. Changed.

## File placement

- `packages/viewer/src/live_runs.ts` — used by: the viewer's server only. Kind: source. Role: builds one of the shapes the server sends. Copies: `packages/viewer/src/work.ts` and `packages/viewer/src/applications.ts`, beside them; its test is `packages/viewer/src/live_runs.test.ts`, as theirs are.
- `packages/core/src/project/beside.ts` — used by: `apps/cli` through `@lilcaddie/core`. Kind: source. Role: an operation on a project's folders that ends in a run, like `packages/core/src/project/replay.ts` and `packages/core/src/project/rehearse.ts`, beside them; its test is `packages/core/src/project/beside.test.ts`.

## Data flow

The list:

1. The page asks `GET /api/live`. The request arrives from outside: `server.ts` checks the key on every `/api/` path (`carriesKey`) and answers 401 with no run otherwise. That check is the one place that decides whether this caller may read. The route takes no input.
2. `liveRunsView(root)` calls `applicationsView(root)`, which reads at most 51 applications (`MAX_APPLICATIONS + 1`) and, for each, the checkouts git lists. Each record is opened read-only (`createStore: false`).
3. It keeps the items whose run is live, orders them (waiting on a person first, then newest `updatedAt`), keeps the first 50 (`MAX_LIVE_RUNS`) and counts the rest. Items that could not be read are returned apart.
4. The answer is cached with the other wide views (`lately`), and the cache is cleared when the watcher sees a change.
5. The page parses the answer with `liveRunsSchema` and draws it.

Learning of a change:

1. While at least one page watches, every `WIDE_POLL_MS` (3 s) the watcher reads the newest entry of each checkout that has a record, at most `MAX_WATCHED_CHECKOUTS` (50). Which checkouts those are is worked out again every `WIDE_LIST_MS` (9 s), since listing them asks git.
2. When any moves, or the set of checkouts changes, it clears the cached views and writes a `change` event to every watching page.
3. The page fetches again. From a run changing to the page showing it is at most 3 s plus one request for a checkout already known, within the 10 s of AC-8.

Starting a run in a checkout of its own:

1. A person types `lilcaddie start <loop> --goal <text> --worktree <name>`. The arguments arrive from outside. `apps/cli/src/commands/run.ts` refuses where nobody is at a terminal. `startBeside` is the one place that checks them: the name against `NAME_PATTERN`, the goal against `MAX_GOAL_CHARS` (2,000), the loop against the project's loops. It is also the one place that decides whether the caller may act: `assertHuman`, then `trustProblem` where trust is required.
2. `addWorktree(root, 'run/<name>', '<repository>.<name>')` makes the checkout. Git refuses a folder or a branch that exists, and a folder that is not a repository with a commit; nothing is made.
3. `copyDefinitions(root, checkout)` copies the folders and files `DEFINITION_PATHS` names: at most the repository's own definitions.
4. `openProject(checkout).engine.startRun(loop, {goal})` starts the run in the new checkout's own record. The record's write is one transaction, as every run's start is. No other caller can be in that folder: it was made a moment before.
5. If step 3 or 4 fails, `removeWorktree` takes the folder and the branch away, and the error is thrown on with its cause.
6. The command prints the folder, the branch and the run's id.

## Decisions

- **D-1** Use OPT-1: widen the watcher the server has, with no dependency. Why: it reads the one thing that says a run changed, and the viewer already trusts it. Reversible: yes; it is one function in `server.ts`.
- **D-2** Build the list from `applicationsView`, not from a second walk of the checkouts. Why: one place decides what a checkout is and what its run is, and the Applications page and the first page cannot then disagree. Reversible: yes.
- **D-3** The other checkouts are read every 3 s, not every second, and at most 50 of them. Why: the criterion allows 10 s, and the cost of reading many records each second is not measured. Reversible: yes; two constants.
- **D-4** Starting a run in a checkout of its own is an option of `start`, `--worktree <name>`, not a new command. Why: it is the same act with one more answer to "where", and the person already knows `start`. Reversible: yes, until people rely on the option's name; then it is a public interface.
- **D-5** The branch is `run/<name>` and the folder `<repository>.<name>`, beside the repository. Why: `work/…` branches belong to the queue, and `work start` already puts its folders beside the repository under that pattern. Reversible: yes.
- **D-6** The new checkout is given the definitions by copying them from the repository's folder, whether or not git tracks them. Why: this repository ignores `.lilcaddie/` in git, and a worktree then has none; where git does track them the copy changes nothing unless they were edited and not committed, and then the run starts under what the person has agreed to. Reversible: yes.
- **D-7** Only a person starts a run this way. Why: it makes a folder and a branch outside the repository's folder, which `work start` also keeps to a person. Reversible: yes.

## Alternatives rejected

- OPT-2, the `chokidar` package: rejected because it would be a new dependency for a question the record answers itself, and a file being written is a weaker signal than the record moving.
- OPT-3, Node's `fs.watch`: rejected because Node's own documentation says it is not consistent across platforms and is unavailable in some situations.
- OPT-4, the page asking on a timer: rejected because it fetches every checkout's view whether or not anything changed.
