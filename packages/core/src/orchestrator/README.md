# orchestrator

Routing rules: which loop comes next. The orchestrator does one thing, between
runs. It never does work, never calls a model and never guesses.

| Module           | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `routes.ts`      | The schema for `orchestrator.json`, `selectRoute`, `stateFingerprint`                                                                                                                                                                                                                                                                                                                                                                                                    |
| `worktree.ts`    | `worktreeFingerprint`, `worktreeState`, `changedSince`: the git working tree as a hash and as changes; `changeSince`: the text of the change since a commit, its files and a digest, for a reviewer; `quotedPath`: a path quoted as git quotes it; `listWorktreeFiles`, `changedWorktreeFiles`: its files; `listGitWorktrees`: its checkouts; `gitHere`, `SAFE_GIT_OPTIONS`: this machine's git, with the programs a repository's configuration could start switched off |
| `git_filters.ts` | `filterOverrides`: the settings that switch a repository's own git filters off; `inPlantedRepository`: whether git would take a folder's ordinary files for a repository                                                                                                                                                                                                                                                                                                 |
| `git_copy.ts`    | `copyRepository`, `takeBranch`: a clone for something untrusted to work in, and its commits fetched back as a new branch, without running git in the clone                                                                                                                                                                                                                                                                                                               |
| `git_record.ts`  | `commitsSince`, `writeRecord`, `readRecord`, `claimsIn`: a run's record kept as a git object under `refs/lilcaddie/runs/<run-id>`, and the runs a range of commits claim. The one write is refused from the sandbox                                                                                                                                                                                                                                                      |

These are rules only. Gathering the facts and moving the cursor is
`../engine/routing.ts`.

## How a route is chosen

```
Engine.route()
  │  a run is live?  → stay: routing happens only between runs
  │
  │  routingFacts(...)        outputs, artifacts, run outcomes of THIS epoch,
  │                           files, and stateless gates run on demand
  ▼
selectRoute(orchestrator, facts)
  │  routes are tried in order; the first whose `when` holds wins
  │  every route considered is kept in a trace: matched or not, and why
  ▼
  ├─ to: "<loop>"  → start that loop           (cursor: running, hops + 1)
  ├─ to: "$done"   → cursor: done
  ├─ to: "$halt"   → cursor: halted
  └─ no route      → cursor: halted
```

The move is one `cursor.moved` event carrying the whole trace, so "why did it
go to bugfix?" is answered from the ledger. `route --dry-run` returns the same
trace without moving anything.

## What a condition may read

| Condition                                    | True when                                        |
| -------------------------------------------- | ------------------------------------------------ |
| `{output: "triage.kind", equals: "bug"}`     | That loop recorded that output this epoch        |
| `{run: "bugfix", status: "completed"}`       | Such a run exists this epoch                     |
| `{last: "bugfix", status: "failed"}`         | The most recent run is that                      |
| `{artifact: "report"}`                       | It is rendered and unedited                      |
| `{file: "docs/adr/*.md"}`                    | A file matches                                   |
| `{gate: {type: "command", run: "npm test"}}` | That stateless gate passes                       |
| `{all: [...]}`, `{any: [...]}`, `{not: ...}` | Combinators                                      |
| `true` / `false`                             | Always / never. A route with no `when` is `true` |

Only recorded facts and the repository. That is what makes routing
deterministic: the same state always selects the same route.

## Stopping instead of looping

- **Epochs.** A cursor's epoch is one end-to-end piece of work. Facts are
  scoped to it, so last week's outputs do not steer today. `$done` and
  `$halt` end an epoch; `lilcaddie reset` begins the next.
- **No-progress halt.** Before taking a route the engine fingerprints the
  routable state (outputs, artifacts, working tree). The same route from the
  same fingerprint means nothing changed, so the cursor halts.
- **Hop budget.** `maxHops` (default 12) routes per epoch is the backstop.

Outside a git repository the working tree cannot be fingerprinted, and
`worktreeFingerprint` returns `null`. Callers must read that as "cannot tell",
never as "unchanged".

## Adding a condition

Add its schema to the condition union in `routes.ts`, its case to
`evaluateCondition` (exhaustive, so the compiler points at it), and whatever
it reads to `RoutingFacts`, which `../engine/routing.ts` then has to supply.
A condition must explain itself: the `why` in its trace is what a person
reads when a route surprises them.
