# The driver recovers from a stalled or failed round — investigation

## How it works today

`driveRun` in `packages/core/src/project/drive.ts` is the driver. It checks
its options (`roundCount`, `roundTime`, `driveWaits`), finds or starts the
run (`runToDrive`), and loops while rounds remain and the run is active. Each
turn it picks the first agent not in the set `out` that may do the current
phase (`mayDo`), and calls that agent's `round` with the repository's root,
the marks to put in the child's environment and `timeoutMs`. An agent is a
`DriveAgent`: a name and a `round` function returning a `DriveRoundResult`
(`ran`, `code`, `timedOut`, `output`). `shellAgent` makes one from a command
line by calling `execCommandHere`; `packages/harness/src/acp.ts` makes one
that speaks the Agent Client Protocol.

A round "worked" when `ran && code === 0 && !timedOut`. Only then are the
gates judged (`judgeRun`). Otherwise the agent is added to `out` and its name
to `failed`, with no second try. When every agent is in `out`: with `waits`
left, the driver calls `onWait`, sleeps `waitMinutes` (through `options.sleep`
where a test gives one) and clears `out`; with none left it ends with
`end: 'command'`. `onRound` is told each round's number, agent, exit code,
`timedOut`, status and phase. The result, `Drive`, carries `failed` (agent
names) and `waited`.

`execCommandHere` in `packages/core/src/loop/gates.ts` spawns the command
through a shell, captures a bounded tail of its output, and at `timeoutMs`
calls `killProcessTree(child)`, then after `KILL_GRACE_MS` resolves with
`TIMEOUT_EXIT_CODE` and `timedOut: true`. A command that cannot be spawned
resolves with `ran: false`. It takes no signal: nothing but its own timer can
stop it. `ExecOptions` holds `cwd` and `timeoutMs`.

The ACP agent has its own timer (`options.timeoutMs`) and ends its child with
`child.kill()`; it too takes no signal.

Quiet is noticed in one place, and only reported: `packages/core/src/project/watch.ts`
sends a `stalled` notice for an active run whose newest activity is older
than `stalledAfterMinutes`. It stops nothing.

The command line: `lilcaddie drive` (`apps/cli/src/commands/drive.ts`) reads
`--rounds`, `--round-timeout-ms`, `--waits` and `--wait-minutes` into its
settings, prints a line per round from `onRound` and per wait from `onWait`,
and ends with what `Drive.end` means; where `failed` is not empty it says the
work was "Handed on from …". The same file builds the argument list that
`lilcaddie run` (`apps/cli/src/commands/run.ts`) passes into the sandbox.

## Relevant code

- `packages/core/src/project/drive.ts` — `driveRun`, `DriveAgent`, `DriveRoundResult`, `DriveRoundContext`, `DriveRound`, `Drive`, `DriveOptions`, `driveWaits`, `shellAgent`: all of the behaviour to change.
- `packages/core/src/project/drive.test.ts` — 17 tests; agents are shell commands from `@lilcaddie/testing`, and `options.agents` and `options.sleep` let a test stand in for both.
- `packages/core/src/loop/gates.ts` — `execCommandHere`, `ExecOptions`, `ExecResult`, `killProcessTree`, `KILL_GRACE_MS`: where a running command is stopped.
- `packages/core/src/loop/gates.test.ts` — how the timeout's stop is tested.
- `packages/harness/src/acp.ts` — the second kind of agent, with its own stop.
- `packages/harness/src/acp.test.ts` — its tests.
- `packages/core/src/engine/engine.ts` — `activity()`, the newest entry of the record.
- `packages/core/src/project/watch.ts` — the existing reading of "nothing heard from".
- `apps/cli/src/commands/drive.ts` — the settings, the lines printed, the arguments for the sandbox.
- `apps/cli/src/commands/run.ts` — `lilcaddie run`, which starts the sandbox with those arguments.
- `apps/cli/src/cli_drive.test.ts`, `apps/cli/src/cli_drive_agents.test.ts` — command-line tests of driving.
- `apps/cli/src/command.ts` — `whole`, for a whole-number option.
- `packages/shared/src` — `nowIso`, `HOUR_MS`, `LilCaddieError`, `assertNever`.
- `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `packages/core/src/project/README.md` — where driving is described.

## Constraints

- (a) Source is grouped by the part of the product it serves: `packages/core/src/project/drive.ts`, `packages/core/src/loop/gates.ts`.
- (b) A test sits beside its code: `packages/core/src/project/drive.test.ts`; command-line tests are `apps/cli/src/cli_drive.test.ts`.
- (c) Lower case with underscores, tests end `.test.ts`: `log_activity.ts`, `cli_drive_agents.test.ts`.
- (d) Shared code lives in `packages/shared/src`; `core` exports through `packages/core/src/index.ts`.
- (e) `core` imports `shared` only; `harness` imports `core`; apps import packages.
- A closed set is an `as const` tuple with a derived type, and a switch over it ends in `assertNever` (rules G4, D4).
- Every retry and every loop has a budget held in data; every wait and subprocess has a time limit (rule D10). Time comes from `nowIso()` only (rule D9).
- A resource taken is released on every path, and the failure path is tested (rules D2, T3): a timer and a watcher are resources here.
- A test never launches `node` as a stand-in and takes shell commands from `@lilcaddie/testing`; a file whose tests run commands calls `allowLongTests()` (rule T5).
- `DriveRound`, `Drive` and `DriveAgent` are exported and used by `apps/cli` and `packages/harness`: a change to them names every user.
- Driving is refused outside the sandbox (`assertDrivable`); nothing here may loosen that.

## Unknowns

- What "recorded nothing" looks like for Codex, Gemini CLI and OpenCode under the driver: none has been driven. The driver's prompt tells an agent to use lilcaddie's commands, which are recorded, but how often is not known.
- Whether `killProcessTree` ends every process a harness starts on Linux inside the container was not tried here; the timeout path relies on it already.
- The body of `killProcessTree` and of the ACP agent's round were read only around the lines that stop the child.
