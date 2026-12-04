# The run's record travels with its commits — investigation

## How it works today

A run's record leaves its machine only as a **bundle**, a file a person asks
for. `exportBundle` in `packages/core/src/engine/bundle.ts` reads every event
of one run from the ledger, leaving out `activity.recorded`, with the run's
row and the ledger's head, in the format `lilcaddie.bundle/1`.
`parseBundle` checks a text against `bundleSchema`. `verifyBundle` recomputes
each event's hash, checks order and that each event belongs to the run,
checks that the bundle's status agrees with its events (`run.completed`), and
for each event of a kind a person makes (`HUMAN_EVENT_KINDS`) asks
`signatureProblem` (`packages/core/src/engine/signing.ts`) whether an
approver in the project's definitions signed it. Where the project enrolls no
approver an unsigned event is counted and is not a problem. The command line
has `bundle export`, `bundle verify` (exit 2 when it does not hold) and
`bundle import` (`apps/cli/src/commands/bundle.ts`); the file it reads is
bounded by `MAX_BUNDLE_BYTES`, 32 megabytes.

A run records the commit it started at: `startRun` in
`packages/core/src/engine/runs.ts` puts `headCommit(ctx.root)` in the
`run.started` event. Nothing records the commits made during a run, and no
commit says which run it belongs to.

lilcaddie asks git questions and almost never writes with it.
`packages/core/src/orchestrator/worktree.ts` holds the rules: every call is
made with `SAFE_GIT_OPTIONS` (no fsmonitor, `core.hooksPath` pointed at the
null device), with `gitEnv()` (no `GIT_*` variable passed on) and filter
overrides from `git_filters.ts`; `gitHere` refuses anything `isGitQuestion`
does not allow, and that list is `ls-files`, `diff`, `rev-parse` and
`worktree list`. The one write is `addWorktree`, for `lilcaddie work start`,
which is human-only and checks its branch name against a pattern first.
`git_copy.ts` runs git for the sandbox's copy with its own `git` helper.
Inside the sandbox, git questions go to a runner on the host
(`commandRunner`, `gitOnRunner`), and `addWorktree` refuses there.

lilcaddie installs nothing into `.git/hooks`. Its own hooks are harness
hooks (`packages/harness/src/install.ts`, `lilcaddie hooks install`,
human-only). The sandbox mounts git's hooks read-only because they run on
the host later (`docs/ROADMAP.md` §2).

`lilcaddie ci` (`apps/cli/src/commands/ci.ts`, `judgeChange` in core) judges
a change from the repository alone, with the base branch's gates, and says
of gates that read a run's record: "Not judged here … a CI job does not have"
it.

A command is kept to a person with `humanOnly: true` on its `Command`
(`apps/cli/src/command.ts`); the command line refuses it inside an agent's
process.

## Relevant code

- `packages/core/src/engine/bundle.ts` — `exportBundle`, `parseBundle`, `verifyBundle`, `MAX_BUNDLE_BYTES`, `BundleVerdict`: the record and its check, to be reused whole.
- `packages/core/src/engine/bundle.test.ts` — how a bundle is tested: a real store, a run driven to completion, a signed approval.
- `packages/core/src/engine/signing.ts` — `signatureProblem`: what "signed by an enrolled approver" means.
- `packages/core/src/engine/engine.ts` — `exportBundle`, `verifyBundle`, `importBundle` as engine methods; where new operations are added.
- `packages/core/src/engine/runs.ts` — `startRun`, the `headCommit` in `run.started`.
- `packages/core/src/store/ledger.ts` — `EVENT_KINDS`, `appendEvent`, `queryEvents`.
- `packages/core/src/orchestrator/worktree.ts` — `SAFE_GIT_OPTIONS`, `gitEnv`, `gitHere`, `isGitQuestion`, `headCommit`, `addWorktree`: how git is called, and the only write.
- `packages/core/src/orchestrator/git_filters.ts` — `filterOverrides`, which every git call passes.
- `packages/core/src/orchestrator/worktree_safety.test.ts` — the tests that hold git calls to their rules.
- `packages/core/src/loop/remote_exec.ts` — `commandRunner`: whether git is on this machine or behind the sandbox's runner.
- `apps/cli/src/commands/bundle.ts` — `bundle export`, `bundle verify`: the closest commands, with `verdictJson` and `printVerdict`.
- `apps/cli/src/commands/ci.ts` — where a pull request is judged today.
- `apps/cli/src/commands/work.ts` — `work start`: a human-only command that writes with git.
- `apps/cli/src/command.ts` — `humanOnly`, `EXIT_NOT_YET`, `required`, `text`.
- `apps/cli/src/json.ts` — `JSON_KINDS`, `printJson`, `agentText`.
- `packages/shared/src` — `resolveProgram`, `truncate`, `oneLine`, `lf`, `sha256`, `canonicalJson`.
- `docs/GUIDE.md`, `packages/viewer/src/docs/sections/*.ts`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `apps/cli/src/commands/README.md` — where commands and the design are described.

## Constraints

- (a) Source is grouped by the part of the product it serves: `packages/core/src/engine/bundle.ts`, `packages/core/src/orchestrator/worktree.ts`.
- (b) A test sits beside the code it tests: `packages/core/src/engine/bundle.test.ts`; command-line tests are `apps/cli/src/cli_<name>.test.ts`, such as `apps/cli/src/cli_ci.test.ts`.
- (c) Files are lower case with underscores, tests end `.test.ts`: `git_copy.ts`, `worktree_safety.test.ts`.
- (d) Code shared across packages lives in `packages/shared/src`; `core` exports through `packages/core/src/index.ts`.
- (e) `core` imports `shared` only; `harness` imports `core`; apps import packages (`AGENTS.md`).
- Every state change is one transaction, an event with its projection; `events` is never updated (rule D8). A new event kind does not change the table.
- Git is run with the safe options, no inherited `GIT_*` variables and the filter overrides, with a timeout and a buffer limit; a program is found with `resolveProgram`; nothing is run through a shell. A test that needs git takes it from `@lilcaddie/testing` and calls `allowLongTests()` (rule T5).
- Text read back from git (a commit message, a blob) is outside data and is parsed, never trusted (rule D1); a record read from git is bounded before it is read whole (rule D10).
- A git write is a person's: the one that exists is human-only and refuses in the sandbox.
- A hook must fail open (rule D12).
- Adding a dependency needs the owner's yes; none is needed for git plumbing.

## Unknowns

- **Whether a git hook is acceptable at all.** Adding a line to each commit's message without the agent's cooperation needs git's own commit-message hook, and lilcaddie has so far kept out of `.git/hooks` and treats what is there as something that runs on the host unasked. This is a design choice for the architecture phase, and one the owner should see.
- How a squash or a rebase on a code host treats the line in a message was not tried; the spec already calls a rewritten commit `unnamed`.
- Whether git's hook is run for commits made by every harness and client (some pass `--no-verify`, which skips some hooks but not the one that prepares a message) was read in git's documentation only, in the research phase.
- Inside the sandbox git writes do not exist; attaching there was not considered.
- `signatureProblem` was read by its signature only; its body was not opened.
