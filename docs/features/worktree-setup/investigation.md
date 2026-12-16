# A new worktree is ready to work in — investigation

## How it works today

**Making a worktree.** `addWorktree(root, branch, folder)` in
`packages/core/src/orchestrator/worktree.ts:902` refuses from the sandbox
(`commandRunner() !== undefined`), accepts only branches matching
`work/w_…` or `run/<name>` (`WORK_BRANCH`, `RUN_BRANCH`, lines 896-897),
puts the folder beside the repository, and runs
`git worktree add -q -b <branch> <target>` through `gitWrite`. It returns
`{ok, path, branch}` or `{ok: false, problem}` and runs nothing else. A test
(`packages/core/src/work/work.test.ts:328`) holds that making the checkout
runs no hook of the repository.

It has exactly two callers:

1. **`Engine.startWork`** (`packages/core/src/engine/engine.ts:590`), behind
   `lilcaddie work start` (`apps/cli/src/commands/work.ts:194`, `humanOnly:
true`). It calls `assertHuman`, claims the work (folder name as the
   claimant), calls `addWorktree` for `work/<id>`, and on failure releases
   the claim and throws `E_INVALID_INPUT`. It does **not** check trust and
   does **not** copy lilcaddie's definitions into the new checkout.
2. **`startRunBeside`** (`packages/core/src/project/beside.ts:55`), reached
   by `startBeside` (human-only, from `lilcaddie start --worktree` in
   `apps/cli/src/commands/run.ts:56`) and directly, with no human check, by
   the MCP tool `loop_start` with `worktree` (`apps/mcp/src/server.ts:196`).
   It validates the name, goal and loop, checks `trustProblem` when
   `requireTrust` is set, calls `addWorktree` for `run/<name>`, then
   `copyDefinitions` (`packages/core/src/project/tune.ts:248`) copies
   `DEFINITION_PATHS` into the new checkout, opens a project there and
   starts the run in the **new checkout's own store**
   (`resolveStoreFile`: `<root>/.lilcaddie/state/lilcaddie.db`,
   `packages/core/src/project/locate.ts:46`). If anything after
   `addWorktree` throws, it removes the worktree and branch
   (`removeWorktree`), and if that fails too, throws `leftBehind`.

**Trust.** `readDefinitions` (`packages/core/src/project/trust.ts`) hashes
every file under `loops/`, `gates/`, `artifacts/`, `skills/`, `commands/`,
`gate-tests/` and the files `config.json`, `orchestrator.json`,
`approvers.json` in `.lilcaddie/`. `trustProblem(root)` compares that digest
with `~/.lilcaddie/trusted.json`; a worktree of a trusted repository with
the same digest is vouched for (`vouchedFor`), so a beside checkout with
copied definitions needs no new `trust`. Any change to `config.json`
changes the digest.

**What a person sees before trusting.** `whatWouldRun(project, definitions)`
in `packages/core/src/project/would_run.ts` lists each `command` gate,
observed-evidence command, custom gate, the orchestrator, and skill/command
files. It lists nothing from `config.json`.

**The config file.** `configSchema` in `packages/core/src/project/project.ts:52`
is a `z.strictObject` with `policy`, `invariants`, `record`, `work`,
`checkout`, `guard`, `memory`; unknown fields are refused. `loadProject`
(line 333) parses it with `safeParse` and calls `invalid(label, error, hint)`
on failure, then copies each part into the `Project`. `definitionJsonSchema('config')`
(line 144) emits its JSON Schema from the same zod schema.

**Running a command.** `execCommandHere(root, command, options, marks)` in
`packages/core/src/loop/gates.ts:335` spawns with `shell: true`, captures
stdout and stderr together, cuts the kept output to its tail
(`OUTPUT_KEEP_CHARS`), kills the process tree on timeout
(`killProcessTree`, line 271) and returns `{code, timedOut, output}`;
`options.timeoutMs` defaults to `DEFAULT_GATE_TIMEOUT_MS`, `options.signal`
stops it. `execCommand` sends it to the sandbox's runner instead when one is
set.

**Landing.** `landBranches` in `packages/core/src/project/landing.ts:160`
refuses inside an agent process or the sandbox (`E_HUMAN_ONLY`), checks
trust, makes a scratch worktree (`addScratchWorktree`), and when
`options.prepare` is set runs it once with `execCommandHere(scratch.path, …)`
(line 263); a non-zero code returns outcome `prepare-failed`, which
`apps/cli/src/commands/land.ts:42` explains. `--prepare` is a single string.

**Status.** `loop_status` (`apps/mcp/src/server.ts:254`) builds
`engine.status()` (`packages/core/src/engine/status.ts`, a `RunStatusView`
from `packages/core/src/engine/context.ts:292`) and renders it with
`describeStatus` (`packages/core/src/engine/describe.ts:277`). When
`view.drift` is set on a live run, it prints "cannot continue", the reason,
and "Stop and tell the user …" in place of the phase.

**The record.** `EVENT_KINDS` in `packages/core/src/store/ledger.ts:17` is the
closed list of event kinds; there is no event for a worktree being made.
`work.claimed` is written by `claimWork` (`packages/core/src/work/work.ts`).

## Relevant code

- `packages/core/src/project/project.ts` — `configSchema`, `loadProject`, `Project`: where a preparation statement would be parsed and carried.
- `packages/core/src/project/trust.ts` — `readDefinitions`, `trustProblem`, `DEFINITION_PATHS`: already cover `config.json` (AC-2, AC-3, AC-39).
- `packages/core/src/project/would_run.ts` — `whatWouldRun`: lists what trusting runs (AC-1).
- `packages/core/src/orchestrator/worktree.ts` — `addWorktree`, `removeWorktree`, `addScratchWorktree`, `gitHere` (read-only git, for check-ignore): making the checkout and asking whether a file is ignored (AC-23).
- `packages/core/src/engine/engine.ts` — `startWork`: first place preparation runs (AC-12).
- `packages/core/src/project/beside.ts` — `startRunBeside`: second place (AC-13); its clean-up-on-throw must not remove a checkout whose preparation failed (AC-26).
- `packages/core/src/project/tune.ts` — `copyDefinitions`: the existing "copy files into a new checkout" step.
- `packages/core/src/loop/gates.ts` — `execCommandHere`, `killProcessTree`, `ExecResult`, `DEFAULT_GATE_TIMEOUT_MS`: running each command with a time limit (AC-14, AC-25, AC-29).
- `packages/core/src/project/landing.ts` — `LandingOptions.prepare`, `landBranches`: AC-35 to AC-37.
- `apps/cli/src/commands/land.ts`, `apps/cli/src/commands/work.ts`, `apps/cli/src/commands/run.ts` — what the person is shown (AC-16, AC-20, AC-28).
- `apps/mcp/src/server.ts` — `startApart`: the agent-reachable path to `startRunBeside`.
- `packages/core/src/engine/status.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/describe.ts` — `RunStatusView`, `describeStatus`: where "not ready, stop and report" would appear (AC-31, AC-32).
- `packages/core/src/store/ledger.ts` — `EVENT_KINDS`, `appendEvent`: how a preparation would be recorded (AC-17 to AC-19, AC-27, AC-30).
- `packages/shared` — `isInside` (used by `assertCwdInside`), `walkFiles`, `nowIso`, `LilCaddieError`: path checks and errors to reuse (AC-8).
- Tests: `packages/core/src/project/beside.test.ts`, `beside_cleanup.test.ts`, `landing.test.ts`, `project.test.ts`, `trust.test.ts`, `packages/core/src/work/work.test.ts` — real git repositories in temporary folders; `vi.stubEnv('CLAUDECODE', '1')` for the human-only refusals.
- Docs: `docs/GUIDE.md` (the config reference, `work start`, `start --worktree`, `land --prepare`), and the generated config JSON Schema.

## Constraints

- **Layout.** (a) Source is grouped by the part of the product it serves:
  `packages/core/src/project/landing.ts`, `packages/core/src/work/work.ts`.
  (b) A test sits beside its code as `<name>.test.ts`:
  `packages/core/src/project/beside.test.ts`,
  `packages/core/src/work/work.test.ts`. (c) File names are lower case with
  underscores: `would_run.ts`, `beside_cleanup.test.ts`. (d) Code used by
  more than one package lives in `packages/shared/src`
  (`packages/shared/src/redact.ts`), and inside core under a shared folder
  such as `packages/core/src/loop/gates.ts` for command running. (e) `core`
  imports `shared`, never the reverse; `apps/cli` and `apps/mcp` import
  `@lilcaddie/core`; packages never import apps.
- Repository rules (AGENTS.md, docs/ENGINEERING.md): parse outside data
  with zod, never cast; one transaction per state change, ledger event plus
  projection; `nowIso()`/`newId()`; errors are `LilCaddieError` with a hint;
  no secret written down (R-40, so command output and copied contents stay
  out of the record); changing the `events` table needs the owner's yes; a
  new event kind prints as raw text in the viewer (memory note).
- The config is `strictObject`: a new section must be added to the schema,
  and its JSON Schema follows from it.
- Making a checkout runs no repository hook today, on purpose (test at
  `work.test.ts:328`); preparation commands are a separate, trusted thing.
- `addWorktree` already refuses from the sandbox, so AC-38 holds for both
  paths as long as preparation runs after it.
- `startRunBeside` can be called by an agent through MCP; `startWork` and
  `landBranches` cannot.

## Unknowns

- **Where a work checkout's lilcaddie lives.** `startWork` copies no
  definitions and checks no trust, while the CLI tells the person "Its loops
  and gates are the ones you agreed to here, so it does not ask for
  `lilcaddie trust` again" (`apps/cli/src/commands/work.ts:211`). In this
  repository `.lilcaddie/` is ignored by git, so a `work/` checkout has no
  `.lilcaddie/` at all and `findProjectRoot` would not find one there. The
  message and the code disagree for repositories that ignore `.lilcaddie/`;
  I did not run `lilcaddie start` in a work checkout to see which happens.
  This decides where "not ready" can be recorded and read for AC-31/AC-32
  in a work checkout.
- **Which store holds the preparation record.** A beside run lives in the
  new checkout's store; a work item lives in the main store. Not decided
  here.
- Whether `gitHere` already permits `check-ignore` (a memory note says it
  was added for the note-drift check); not opened.
- How the viewer shows an `activity.recorded` or other existing event's
  extra payload; not checked.
- The exact value of `DEFAULT_GATE_TIMEOUT_MS` and whether
  `execCommandHere`'s child environment (`childEnv`) suits install commands;
  not read.
