# Land the branches finished work came back on — investigation

## How it works today

Finished work reaches the repository as branches and stops there.
`lilcaddie run --from-queue` (`apps/cli/src/commands/sandbox.ts`) takes
accepted work from the queue oldest first, drives each piece on a copy of
the repository in the sandbox, and fetches what the piece committed back as
a branch named `sandbox/<work id>`; a piece whose run completed is marked
done. `lilcaddie work start` makes a worktree on a branch `work/<work id>`
for a person or an agent to work in (`addWorktree` in
`packages/core/src/orchestrator/worktree.ts`). Nothing merges either kind.
A work item (`packages/core/src/work/work.ts`) holds no branch name; the
branch is a naming convention from its id.

A change can already be judged from the repository alone. `judgeChange` in
`packages/core/src/project/ci.ts`, behind `lilcaddie ci`, loads the project
in a folder, refuses unless the folder's definitions are trusted or
`trustBase` is passed, compares the definition files with a base ref
(`changedFromRef`) and returns `definitions-changed` without running
anything when they differ, and otherwise evaluates the gates of one loop
that need no run (`command`, `file`, `grep`) with `evaluateGates`, giving a
`CiVerdict` with each gate's result. It refuses inside an agent's process.
It judges the folder it is given as it stands: it installs nothing.

Git is called under fixed rules (`SAFE_GIT_OPTIONS`, `gitEnv`,
`filterOverrides`, a timeout, no shell) and almost only to read: `gitHere`
allows `ls-files`, `diff`, `rev-parse` and `worktree list`. The writes that
exist are `addWorktree`, for `work start`, human-only and refused behind the
sandbox's runner, and the fetch that brings a sandbox copy's commits back
(`packages/core/src/orchestrator/git_copy.ts`). lilcaddie has never merged.

A copy or a fresh worktree has no installed dependencies: the roadmap says
of sandbox copies "dependencies are not provided (the run installs them…)".

## Relevant code

- `packages/core/src/project/ci.ts` — `judgeChange`, `CiVerdict`: judging a folder with a loop's repository-only gates, as a base defines them.
- `packages/core/src/orchestrator/worktree.ts` — `SAFE_GIT_OPTIONS`, `gitEnv`, `addWorktree`, `listGitWorktrees`, `changedFromRef`, `headCommit`: how git is called, and the one worktree lilcaddie makes.
- `packages/core/src/orchestrator/git_copy.ts` — its own `git` helper with writes for the sandbox's copy.
- `packages/core/src/orchestrator/git_filters.ts` — `filterOverrides`.
- `packages/core/src/orchestrator/worktree_safety.test.ts`, `git_copy.test.ts` — how git calls are tested, on real repositories.
- `packages/core/src/work/work.ts` — `listWork`, a work item's status and id.
- `apps/cli/src/commands/sandbox.ts` — `run --from-queue` and the `sandbox/<work id>` branches.
- `apps/cli/src/commands/work.ts` — `work start`, a human-only command that writes with git.
- `apps/cli/src/commands/ci.ts` — `lilcaddie ci`, `ciSummary`.
- `packages/core/src/loop/gates.ts` — `execCommandHere`, for a command that prepares a checkout.
- `apps/cli/src/json.ts` — `JSON_KINDS`, `printJson`.
- `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`.

## Constraints

- (a) Source is grouped by the part of the product: `packages/core/src/orchestrator/git_copy.ts`, `packages/core/src/project/ci.ts`.
- (b) A test sits beside its code; command-line tests are `apps/cli/src/cli_<name>.test.ts`.
- (c) Lower case with underscores; tests end `.test.ts`.
- (d) Shared code in `packages/shared/src`; `core` exports through `packages/core/src/index.ts`.
- (e) `core` imports `shared` only; apps import packages.
- Git is run with the safe options, no inherited `GIT_*` variables, filter overrides, a timeout and no shell; a ref name from outside is checked before it reaches git, and passed after `--end-of-options` or as a full ref.
- A git write is a person's: the ones that exist are human-only.
- Every resource taken is released on every path, with a test of the failure path (rule D2): here a worktree and a temporary branch.
- Every loop has a budget held in data (rule D10).
- A gate judged on a branch's say-so uses the base's definitions, never the branch's (`judgeChange`).
- Tests that run git take it from `@lilcaddie/testing` and call `allowLongTests()`.

## Unknowns

- **Whether the owner wants lilcaddie to merge at all**, even into a branch of its own in a scratch worktree. It has not done so before. Held as a decision in the architecture.
- Whether `judgeChange` can be pointed at a scratch worktree that the trust check does not know: a worktree whose definitions are exactly a trusted repository's and which git lists is not asked for trust again (`docs/ROADMAP.md` §5), and a scratch worktree made by `git worktree add` is listed. Not tried.
- How long the repository's gates take on a combination, and so how long a landing with a bisection takes: this repository's test run is about a minute and a half, so a dozen combinations is under half an hour.
- Dependencies in the scratch worktree: a command the person names would install them; whether that is enough for every project is not known.
- `git_copy.ts` beyond its `git` helper, and `trust.ts`, were not opened.
