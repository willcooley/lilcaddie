# The driver recovers from a stalled or failed round — impact

## Files and modules touched

| File or module                                                                                                                | New, changed or removed                                                                                                                           | What depends on it                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/project/drive.ts`                                                                                          | changed: the endings, the retry and its wait, the watch for quiet, two options, more in `DriveRound` and `Drive`, a signal in `DriveRoundContext` | `apps/cli/src/commands/drive.ts`, `packages/harness/src/acp.ts`, `packages/core/src/project/replay.ts` and `tune.ts` if they drive, `packages/core/src/index.ts` |
| `packages/core/src/project/drive.test.ts`                                                                                     | changed: new tests                                                                                                                                | nothing                                                                                                                                                          |
| `packages/core/src/loop/gates.ts`                                                                                             | changed: `ExecOptions` takes a signal, and `execCommandHere` stops its command when it fires                                                      | every gate that runs a command, the driver's `shellAgent`, `observe`, `replay`                                                                                   |
| `packages/core/src/loop/gates.test.ts`                                                                                        | changed: tests of the signal                                                                                                                      | nothing                                                                                                                                                          |
| `packages/harness/src/acp.ts`                                                                                                 | changed: its agent stops its child when the signal fires                                                                                          | `apps/cli/src/commands/drive.ts`                                                                                                                                 |
| `packages/harness/src/acp.test.ts`                                                                                            | changed: a test of that                                                                                                                           | nothing                                                                                                                                                          |
| `apps/cli/src/commands/drive.ts`                                                                                              | changed: `--retries` and `--stall-minutes`, the lines printed, the arguments passed into the sandbox                                              | `apps/cli/src/commands/run.ts`, `apps/cli/src/cli_drive.test.ts`, `apps/cli/src/cli_drive_agents.test.ts`                                                        |
| `apps/cli/src/cli_drive.test.ts`                                                                                              | changed: new tests                                                                                                                                | nothing                                                                                                                                                          |
| `packages/core/src/project/README.md`, `apps/cli/src/commands/README.md`                                                      | changed                                                                                                                                           | readers                                                                                                                                                          |
| `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` | changed: the options, what is untried                                                                                                             | the web page; `lilcaddie ask`                                                                                                                                    |

## Behaviour that changes

With neither option given, a driving does what it does today: the existing
17 tests of `driveRun` are the proof and must pass unchanged. Two things a
caller could notice all the same:

- `onRound` is told one more field, the round's ending, and `Drive` carries
  the failed rounds with their endings beside the list of names it has now.
  Both only add.
- The last lines of `lilcaddie drive` name how each failed round ended, where
  today they say "ended with an error or ran out of time".

`execCommandHere` behaves as before for every caller that gives no signal.

## Risks

| Risk                                                                          | Likelihood | Effect                                                                 | How it will be caught                                                                                                                                                    |
| ----------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The change to `execCommandHere` alters how a gate's command is run or stopped | low        | gates misjudge                                                         | the existing `gates.test.ts` unchanged; new tests only add the signal                                                                                                    |
| A stopped round leaves the harness's processes running                        | medium     | two agents write to one checkout                                       | AC-7: a test that the stopped command's work stops (a file it would have written after the stop is not written); the stop is the same `killProcessTree` the timeout uses |
| The watch for quiet stops a harness that is working but records nothing       | medium     | work is thrown away and retried                                        | off unless set (AC-8); said in the guide; the stall time must be below the round's time (AC-10)                                                                          |
| Retries multiply cost without a person seeing it                              | medium     | tokens spent on rounds that keep failing                               | every retry is a round against the limit on rounds (AC-18); retries are 0 unless set, 10 at most; each wait is printed (AC-22)                                           |
| The watch's timer is left running after a round, or after a throw             | medium     | the process does not exit, or a later round is stopped by an old watch | the timer is cleared in a `finally`; a test that a driving whose agent throws ends, and that a second round is not stopped by the first's watch                          |
| A retry and the old wait-for-all interact badly                               | low        | a driving waits twice, or never ends                                   | tests of both set together; the loop still ends on rounds                                                                                                                |
| Other harnesses record nothing under the driver                               | unknown    | stall time unusable for them                                           | cannot be caught here; named as untried in the roadmap                                                                                                                   |

## Data and migrations

None. No table, no event kind, no setting in `config.json`: the options are
given on the command line for one driving.

## Rollback

Leave the two options out and a driving is as it was. To take the feature
out, revert the code; nothing is stored that would be left behind.
