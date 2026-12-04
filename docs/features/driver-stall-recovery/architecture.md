# The driver recovers from a stalled or failed round — architecture

## Approach

Everything stays in the driver's one loop. Each round now ends in a named
ending, worked out in one function from what the round returned and whether
the driver stopped it. Around each round the driver may keep a watch: a
timer that, at a short interval, compares the clock with the newest entry of
the record and fires an abort signal when the stall time has passed. The
signal is new in the round's context; the two kinds of agent stop their
command when it fires, the shell agent through `execCommandHere`, which
learns to take a signal and stops as it does at its timeout. After a round
that did not work, the driver either starts the same agent again after a
wait or puts it aside as it does today. No new file is added.

## Components

- `packages/core/src/loop/gates.ts` — `ExecOptions.signal`; `execCommandHere` stops on it. Changed. It accepts every input it accepts today, returns the same kinds of result and fails only as callers already handle; with no signal its behaviour is unchanged.
- `packages/core/src/project/drive.ts` — `DRIVE_ROUND_ENDINGS`, `roundEnding`, `driveRecovery`, `retryWaitSeconds`, the watch, the counts; `DriveRoundContext.signal`, `DriveRound.ending`, `Drive.failures`, `DriveOptions.retries`, `stallMinutes`, `onRetry`. Changed. Every field added is one a caller may ignore; `Drive.failed` stays.
- `packages/harness/src/acp.ts` — ends its child on the signal. Changed.
- `apps/cli/src/commands/drive.ts` — two options, three kinds of line, the sandbox's arguments. Changed.
- The tests beside each, and the documents. Changed.

## File placement

None: no new file.

## Data flow

1. A person runs `lilcaddie drive` or `lilcaddie run` with `--retries <n>` and `--stall-minutes <n>`. Both are outside data: `whole` in the command line checks each is a whole number, and `driveRecovery` in `drive.ts` is the one place that checks their ranges and that the stall time is below the round's time, before a run is started or found. Who may drive is decided where it is today, by `assertDrivable`.
2. `driveRun` picks an agent as today and starts its round with an `AbortSignal` in the context.
3. With a stall time set, a timer wakes every 15 seconds, or every stall time if that is shorter, and reads one row, the newest entry of the activity record. If neither it nor the round's start is within the stall time of `nowIso()`, the driver notes that it stopped the round and fires the signal. The timer is cleared in a `finally`, whether the round returns or throws. One read of one row per wake keeps the work bounded however long the round lasts.
4. The agent's command is stopped: the shell agent's by `killProcessTree`, the ACP agent's as at its own timeout. The round returns.
5. `roundEnding` gives the ending: `stalled` if the driver stopped it, else `not-started`, `timed-out`, `error` or `worked` from the result. Only `worked` is judged.
6. `onRound` is told, with the ending. A round that did not work is added to `failures`.
7. After `error`, `timed-out` or `stalled`: the agent's count of failures in a row goes up by one. If it is within the retries set, `onRetry` is told and the driver waits `retryWaitSeconds(count)` through `options.sleep`, then the loop turns again and picks the same agent, since it is not aside. Otherwise, and after `not-started`, the agent is put aside as today. After `worked` the agent's count is set to zero.
8. Every turn of the loop is a round against `rounds`, so the loop ends whatever the retries: at most 50 rounds, and at most 10 retries of at most 300 seconds each for one agent between two rounds that worked.
9. The driving is single: one process drives one run, so no two callers act on the same counts. The run itself is guarded as today by the engine's own transactions.

## Decisions

- **D-1** Use OPT-1: endings, the watch and the wait written by hand in the driver, with Symphony's schedule. Why: a retry here is another turn of a loop that also picks the agent, counts rounds and checks the run; the wait is one line. Reversible: yes.
- **D-2** Stop a round through an `AbortSignal` in the round's context, which each agent honours. Why: the driver cannot reach an agent's child, and a signal is what Node already has for this; `execCommandHere` gains one option and its timeout path is reused. Reversible: yes.
- **D-3** Both options are off unless given, and given per driving on the command line, not in `config.json`. Why: the spec's last promise is that nothing changes unasked; a stall time that suits one harness misleads with another, so it should not sit in a project's settings yet. Reversible: yes.
- **D-4** `not-started` is never retried. Why: a command that could not be started will not start on a second try, and waiting hides a wrong name. Reversible: yes.
- **D-5** Keep `Drive.failed` and add `Drive.failures` beside it. Why: the command line and tests read `failed` today. Reversible: yes; one could be dropped later.
- **D-6** The ending is told from how the round finished, never from what it printed. Why: output differs by harness and version, and a class read from text is a guess; Archon's classes follow the same rule. Reversible: yes.

## Alternatives rejected

- OPT-2, the `p-retry` package: rejected because it retries one promise, and here the thing retried is a turn of a loop with its own budget and choice of agent; it would add a dependency to save three lines.
- OPT-3, classes without retries: rejected because it does not meet AC-11 to AC-15, though its classes are what D-6 takes.
- A stall time in `config.json`: rejected under D-3.
- Judging the gates after a stalled round, in case the work was done: rejected because the spec keeps a failed round unjudged (AC-19); the next round's agent finds the work and the gates are judged after it.
