# A new worktree is ready to work in — architecture

## Approach

The repository states its preparation in a new optional `worktree` section
of `.lilcaddie/config.json`, parsed by the existing `configSchema` and so
already inside the trust digest. One new module in `packages/core/src/project/`,
`prepare.ts`, does the preparing: it copies the named ignored files, runs
the commands one by one with the existing `execCommandHere` under one shared
time limit, and appends one `checkout.prepared` event to the new checkout's
own store. The places that make checkouts call it: `startRunBeside` for
runs, a new `startWorkCheckout` beside it for work (the engine stays free of
file work, as the project folder's README requires), and `landBranches`
uses the stated commands when `--prepare` is not given. The status view
reads the last `checkout.prepared` event and, while it says not ready,
`describeStatus` tells the agent to stop and report.

## Components

- `packages/core/src/project/project.ts` — `configSchema` gains `worktree`; `Project` gains `preparation`. Changed.
- `packages/core/src/project/prepare.ts` — `prepareCheckout` (copy, run, record) and `runPreparation` (the commands alone, for landing). New.
- `packages/core/src/project/work_checkout.ts` — `startWorkCheckout`: trust, `engine.startWork`, `copyDefinitions`, `prepareCheckout`. New.
- `packages/core/src/project/beside.ts` — prepares before starting the run; `Beside` gains `prepared` and `runId` becomes nullable. Changed. Its callers (`apps/cli/src/commands/run.ts`, `apps/mcp/src/server.ts`) change with it, in units that depend on it.
- `packages/core/src/project/landing.ts` — falls back to `runPreparation`. Changed; `Landing` keeps the same outcomes.
- `packages/core/src/project/would_run.ts` — lists preparation commands. Changed.
- `packages/core/src/store/ledger.ts` — `checkout.prepared` in `EVENT_KINDS`. Changed.
- `packages/core/src/engine/context.ts`, `status.ts`, `describe.ts` — `notReady` in the status view and its text. Changed.
- `packages/core/src/index.ts` — exports `startWorkCheckout` and the `Prepared` type. Changed.
- `apps/cli/src/commands/work.ts`, `run.ts`, `land.ts` — print the outcome. Changed.
- `apps/mcp/src/server.ts` — the `loop_start` answer for a run apart carries the outcome. Changed.
- `docs/GUIDE.md` — the section, the three commands. Changed.

## File placement

- `packages/core/src/project/prepare.ts` — used by: `project/` only (beside, work_checkout, landing). Kind: source. Role: does one step to a checkout on disk. Copies: `packages/core/src/project/beside.ts`, beside it, lower case with underscores; its test `prepare.test.ts` beside it like `beside.test.ts`.
- `packages/core/src/project/work_checkout.ts` — used by: `apps/cli` through `packages/core/src/index.ts`. Kind: source. Role: makes a checkout of its own for one purpose, as `beside.ts` does for runs. Copies: `packages/core/src/project/beside.ts`; its test `work_checkout.test.ts` beside it.

## Data flow

1. A person runs `lilcaddie work start <id>` (or `start --worktree`, or an
   agent calls `loop_start` with `worktree`). The CLI or MCP server calls
   `startWorkCheckout` or `startRunBeside`.
2. `loadProject` parses `.lilcaddie/config.json`: `configSchema` is the one
   place that checks the statement's types, counts (10 commands, 1,000
   characters each, 20 paths, 1 to 60 minutes) and that each copy path is
   relative and stays inside the repository. A bad statement throws before
   anything is made.
3. If the preparation is not empty, `trustProblem(root)` is the one place
   that decides whether these commands may run; it is checked before the
   claim and before `addWorktree`, whoever the caller is. The human-only
   rule for `work start` stays where it is (`assertHuman` in
   `Engine.startWork`, the CLI's `humanOnly`).
4. `addWorktree` makes the checkout (it refuses inside the sandbox); the
   definitions are copied with `copyDefinitions`.
5. `prepareCheckout(root, checkout, preparation)` refuses when
   `commandRunner()` is set or `trustProblem` reports anything (a second
   check at the point of running). It copies each of at most 20 paths:
   `lstat` refuses folders and links, size above 1 MiB is refused,
   `ignoredPaths(root, paths)` (one git call) refuses tracked files, and a
   missing file is noted; each copy is `fs.copyFileSync` into a folder made
   with `mkdirSync({recursive: true})`. Then it runs at most 10 commands in
   order, each with `timeoutMs` set to what remains of the limit, stopping
   at the first non-zero code. Output is bounded by `execCommandHere`'s own
   tail; `prepareCheckout` keeps at most its last 20 lines in the returned
   result and nowhere else.
6. It opens the new checkout's store and appends one `checkout.prepared`
   event in one `store.write` transaction: `ready`, each command with its
   code and seconds, copied paths, not-copied paths with a reason word, and
   on failure the failed command and `timedOut`. No output and no file
   contents. The checkout's store is new and only this call writes to it at
   this moment, so there is no concurrent write; two `work start` calls on
   one item are already serialized by `claimWork`'s transaction and
   `addWorktree` refuses an existing folder.
7. `startRunBeside` starts the run only when the preparation is ready;
   otherwise it returns `runId: null` with the result and leaves the
   checkout. `startWorkCheckout` returns the result with the claim kept.
8. The CLI prints each command's seconds, each file not copied, and on
   failure the command, its code and its last lines. The MCP answer names
   the outcome and, on failure, the command and code only.
9. Later, an agent in that checkout calls `loop_status`. `engine.status()`
   reads the last `checkout.prepared` event (one indexed query by kind,
   newest first) and sets `notReady` when it says not ready and no
   `run.started` event follows it. `describeStatus` prints that the
   checkout is not ready, the failed command, and to stop and report.
10. `land` without `--prepare`: `runPreparation(scratch, preparation)` runs
    the commands only, with the same limit; a failure returns the existing
    `prepare-failed` outcome. Nothing is recorded, as today.

## Decisions

- **D-1** Use OPT-1: the statement in the trusted config, exact paths, run with what lilcaddie has; no dependency. Why: commands and copied files both sit under `lilcaddie trust`; the owner chose it over OPT-2 on 2026-12-16. Reversible: yes; `.worktreeinclude` could be read later as well.
- **D-2** Work-checkout preparation lives in `project/work_checkout.ts`, not in `Engine.startWork`. Why: `engine/` does not import `project/`, and the project folder is the one that knows where files live. Reversible: yes.
- **D-3** A new event kind `checkout.prepared`, in each checkout's own store; "not ready" lasts until a run is started there; a beside run whose preparation fails is not started, so `Beside.runId` becomes nullable. Why: each checkout already has its own store (owner's answer), and starting a run is the person's step after fixing it. Reversible: yes; the interfaces changed are internal to this repository's packages and both callers change with them.
- **D-4** One time limit for all commands together (default 15 minutes), passed to each command as the time left. Why: AC-29 measures the whole; `execCommandHere` already kills the process tree on timeout. Reversible: yes.
- **D-5** An MCP `loop_start` with `worktree` waits for preparation inside the call. Why: the smallest design; a background preparation is not asked for. Known limit: a client with a shorter tool timeout than the statement's limit gives up first; the checkout is still prepared and recorded. Reversible: yes.

## Alternatives rejected

- OPT-2, `.worktreeinclude` in gitignore syntax: rejected by the owner for now; it sits outside the trusted folder and its patterns can widen what is copied without a person agreeing. Can be added later beside OPT-1.
- OPT-3, worktrunk: an outside program a person must install, with an approval store of its own beside lilcaddie's trust.
- OPT-4, a git `post-checkout` hook: hooks live under `.git/hooks` and are not shared, and lilcaddie makes worktrees with the repository's hooks off on purpose (`packages/core/src/work/work.test.ts:328`).
- Recording in an `activity.recorded` payload: that event is a log of calls, read and pruned as such; a reader looking for preparations would have to search inside it.
- Preparing inside `Engine.startWork`: would make `engine/` import `project/`.
