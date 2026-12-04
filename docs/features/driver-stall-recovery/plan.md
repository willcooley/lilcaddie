# The driver recovers from a stalled or failed round — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. The endings, the retry and the watch are in `driveRun`; stopping a command is in `execCommandHere` and the ACP agent; the options and the lines are in `apps/cli/src/commands/drive.ts`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or a task below, except the one impact.md says cannot be caught (other harnesses recording nothing), which T-24 writes down. No conflicts.
- research.md against investigation.md: the recommended option (OPT-1, by hand, Symphony's schedule) fits: `driveRun` has a loop, a budget and an injected `sleep`. No conflicts.
- Names: "ending" for how a round finished, "put aside" for what `out` does today, "stall time" and "retries" for the two options, as the spec has them.
- Unknowns carried forward: (1) what other harnesses record under the driver: untried, said in the documents; (2) `killProcessTree` on Linux in the container: relied on already by the timeout, and the verification phase tries a stall there.
- Review finding R-4 (the stalled round's line had no test): answered with a command-line test on the return to the tests phase; no code changes.
- Review finding R-9 (two tests that wait in real time), raised on the second review: Minor, left as the review recommends.
- Review findings R-6, R-7 and R-8 (two lines that overlap, the signal behind the sandbox's runner, a sentence in the impact analysis): Minor, left as the review recommends.

## Approach

Stopping a command by signal (U-1) comes first, because the watch for quiet
has nothing to act with until a round can be stopped. The driver (U-2)
depends on it. The ACP agent (U-3) and the command line (U-4) each depend on
the driver's new types and can be built at the same time. The documents
(U-5) are last.

## Work units

### U-1 Stopping a command by signal

Files: `packages/core/src/loop/gates.ts`, `packages/core/src/loop/gates.test.ts`
Depends on: none

- [x] T-1 [AC-6] [AC-7] Add `signal` to `ExecOptions`; in `execCommandHere`, on the signal firing, stop the command with `killProcessTree` as the timeout does, resolving with `timedOut: false` and a note that it was stopped; callers are `shellAgent` and every gate, none of which passes a signal today (`packages/core/src/loop/gates.ts`)
- [x] T-2 [AC-7] Remove the signal's listener when the command settles (`packages/core/src/loop/gates.ts`)
- [x] T-3 [AC-6] [AC-7] Test that a command is stopped by its signal and writes nothing after, that a signal already fired stops it at once, and that a command given no signal runs as before (`packages/core/src/loop/gates.test.ts`)

### U-2 The driver

Files: `packages/core/src/project/drive.ts`, `packages/core/src/project/drive.test.ts`, `packages/core/src/project/README.md`, `packages/core/src/engine/report.ts`, `packages/shared/src/env.ts`
Depends on: U-1

- [x] T-4 [AC-1] Add `DRIVE_ROUND_ENDINGS` as an `as const` tuple, with its type (`packages/core/src/project/drive.ts`)
- [x] T-5 [AC-2] [AC-3] [AC-4] [AC-5] Add `roundEnding`, giving one ending from a `DriveRoundResult` and whether the round was stopped for quiet (`packages/core/src/project/drive.ts`)
- [x] T-6 [AC-9] [AC-10] [AC-17] Add `driveRecovery`, checking the stall time (1 to 240 minutes, below the round's time) and the retries (0 to 10) as `driveWaits` checks its options (`packages/core/src/project/drive.ts`)
- [x] T-7 [AC-6] [AC-8] Add a `signal` to `DriveRoundContext`, passed by `shellAgent` to `execCommandHere`; users of the type are `shellAgent` and the ACP agent in `packages/harness/src/acp.ts`, changed in U-3 (`packages/core/src/project/drive.ts`)
- [x] T-8 [AC-6] In `driveRun`, while a round runs with a stall time set, compare `nowIso()` with the newest of `engine.activity({limit: 1})` and the round's start, and fire the signal when the stall time has passed (`packages/core/src/project/drive.ts`)
- [x] T-9 [AC-7] Clear the watch in a `finally` around the round (`packages/core/src/project/drive.ts`)
- [x] T-10 [AC-11] [AC-13] [AC-15] [AC-16] In `driveRun`, count each agent's failures in a row, starting the same agent again while they are within the retries set, and putting it aside when they are not (`packages/core/src/project/drive.ts`)
- [x] T-11 [AC-12] Add `retryWaitSeconds`, 10 doubling to at most 300, and wait that long through `options.sleep` before a retry (`packages/core/src/project/drive.ts`)
- [x] T-12 [AC-14] Put an agent aside without a retry after `not-started` (`packages/core/src/project/drive.ts`)
- [x] T-13 [AC-18] [AC-19] Count a retry as a round, and judge no gates after a round that did not work, as today (`packages/core/src/project/drive.ts`)
- [x] T-14 [AC-20] [AC-21] [AC-22] Add `ending` to `DriveRound`, `failures` (round, agent, ending) to `Drive`, and an `onRetry` option told the agent, the ending and the seconds; users are `apps/cli/src/commands/drive.ts`, changed in U-4 (`packages/core/src/project/drive.ts`)
- [x] T-15 [AC-1] [AC-2] [AC-3] [AC-4] [AC-5] [AC-6] [AC-8] [AC-9] [AC-10] [AC-11] [AC-12] [AC-13] [AC-14] [AC-15] [AC-16] [AC-17] [AC-18] [AC-19] [AC-20] [AC-21] [AC-22] Test the driver with stand-in agents and an injected sleep: each ending, the stop for quiet, the waits, the counts, the refusals, and that the watch does not outlive its round (`packages/core/src/project/drive.test.ts`)
- [x] T-16 [AC-11] Describe retries and the stall time in the folder's README (`packages/core/src/project/README.md`)
- [x] T-29 [R-1] Catch a failed read in the watch's callback and stop nothing for it (`packages/core/src/project/drive.ts`)
- [x] T-30 [R-2] Stop exporting the six names no other file imports (`packages/core/src/project/drive.ts`)
- [x] T-31 [R-3] Export `MINUTE_MS` beside `HOUR_MS`, import it in the driver and the report, and use it for the existing wait (`packages/shared/src/env.ts`, `packages/core/src/engine/report.ts`, `packages/core/src/project/drive.ts`)
- [x] T-32 [R-5] Clear the watch's interval when it fires (`packages/core/src/project/drive.ts`)

### U-3 The ACP agent

Files: `packages/harness/src/acp.ts`, `packages/harness/src/acp.test.ts`
Depends on: U-2

- [x] T-17 [AC-6] [AC-7] End the agent's child when the round's signal fires, as its own timer does (`packages/harness/src/acp.ts`)
- [x] T-18 [AC-7] Test that a round stopped by its signal ends and leaves no child (`packages/harness/src/acp.test.ts`)

### U-4 The command line

Files: `apps/cli/src/commands/drive.ts`, `apps/cli/src/cli_drive.test.ts`, `apps/cli/src/commands/README.md`
Depends on: U-2

- [x] T-19 [AC-9] [AC-17] Add `--retries <n>` and `--stall-minutes <n>` to the drive options, read with `whole` and checked by `driveRecovery` (`apps/cli/src/commands/drive.ts`)
- [x] T-20 [AC-23] Pass both in the arguments built for the sandbox, which `lilcaddie run` uses (`apps/cli/src/commands/drive.ts`)
- [x] T-21 [AC-20] [AC-21] [AC-22] Print each round's ending, each retry's wait, and at the end each failed round's agent and ending (`apps/cli/src/commands/drive.ts`)
- [x] T-22 [AC-9] [AC-10] [AC-17] [AC-21] [AC-22] [AC-23] Test the options, the refusals, the lines and the arguments (`apps/cli/src/cli_drive.test.ts`)
- [x] T-23 [AC-23] Add the options to the folder's README (`apps/cli/src/commands/README.md`)

### U-5 The documents

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`
Depends on: U-4

- [x] T-24 [AC-6] [AC-11] Describe the endings, retries and the stall time in the guide, with when a stall time misleads (`docs/GUIDE.md`)
- [x] T-25 [AC-23] Add the options to the viewer's guide (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-26 [AC-23] Regenerate the web guide (`site/docs.html`)
- [x] T-27 [AC-1] Describe the endings and the retry in the design (`docs/ARCHITECTURE.md`)
- [x] T-28 [AC-11] Record what is built and what is untried: a real harness stalled or retried, the other three harnesses (`docs/ROADMAP.md`)
