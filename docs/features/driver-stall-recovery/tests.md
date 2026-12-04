# The driver recovers from a stalled or failed round — tests

## Unit

The driver with stand-in agents and an injected sleep, on a real store
(`packages/core/src/project/drive.test.ts`), and the command runner
(`packages/core/src/loop/gates.test.ts`).

- AC-1, AC-2, AC-3, AC-4, AC-5, AC-20 `drive.test.ts` — "is "%s" for a round that finished that way" (worked, error, timed-out, not-started)
- AC-21 `drive.test.ts` — "is told for each round that did not work when the driving ends, and not for one that worked"
- AC-19 `drive.test.ts` — "judges no gates after a round that did not work"
- AC-11, AC-15 `drive.test.ts` — "starts the same agent again after an error, a timeout and a stall, up to the retries set"; "hands on to the next agent once the first has failed more times in a row than the retries"
- AC-12 `drive.test.ts` — "waits 10 seconds, then twice as long each time, and never more than 300"
- AC-22 `drive.test.ts` — "says so before each wait, with the agent, the ending and the seconds"
- AC-13 `drive.test.ts` — "counts an agent’s failures from zero again after a round that worked"
- AC-14 `drive.test.ts` — "is not made for an agent that could not be started"
- AC-16 `drive.test.ts` — "is not made where no retries are set: the agent is put aside after its first failure"
- AC-18 `drive.test.ts` — "counts against the limit on rounds like any other round"
- AC-17 `drive.test.ts` — "is refused for %s retries, naming the range, with no round started" (-1, 11, 1.5)
- AC-6 `drive.test.ts` — "is stopped once nothing has been recorded for the stall time, and ends as "stalled""; "is not stopped at one second short of the stall time"; "is not stopped while something was recorded within the stall time"
- AC-8 `drive.test.ts` — "is never stopped for quiet where no stall time is set"
- AC-7 `drive.test.ts` — "is no longer watched once it has returned"; "stops a real command, which does nothing after it is stopped"
- AC-9 `drive.test.ts` — "is refused for a stall time of %s minutes, naming the range, with no round started" (0, 241, 2.5)
- AC-10 `drive.test.ts` — "is refused where the stall time is not shorter than the time a round may take"; "is accepted where the stall time is one millisecond shorter than a round’s time"
- AC-6, AC-7 `gates.test.ts` — "is stopped when the signal fires, without being called timed out, and does nothing after"; "is stopped at once when the signal had already fired"

## Integration

- AC-6, AC-7 `packages/harness/src/acp.test.ts` — "ends an agent whose round is stopped by its signal, and does not call that running out of time"
- AC-11, AC-21, AC-22 `apps/cli/src/cli_drive.test.ts` — "tries a failed round again after a wait, says so, and names each round that did not work" (this one waits ten real seconds: the command line has no way to shorten a retry's wait)
- AC-9, AC-10, AC-17 `apps/cli/src/cli_drive.test.ts` — "refuses %j, saying why, and starts no run" (three sets of options)
- AC-23 `apps/cli/src/cli_drive.test.ts` — "passes retries and a stall time on to the driving inside the sandbox, and neither where none is set". This proves the arguments built for the sandbox, not a sandbox run (plan audit F-2).

Risks from the impact analysis that a test catches: the change to the
command runner is held by its existing tests, unchanged, and the two above;
a watch left running by "is no longer watched once it has returned";
retries with the existing hand-on by "hands on to the next agent …".

## End to end

None: no harness is driven and no container is started by a test. The
verification phase drives a stand-in agent in a real container.

On the return from the build: one existing test, "starts the command, judges the gates itself, and takes the run up again", compares the whole of what a watcher is told about a round, and that now includes the round's ending. Its expected value gained `ending: 'worked'`; nothing was removed from it. The impact analysis had said the new field would only add; this test is where that was wrong.

On the return from the code review (verdict: changes), two tests were added:

- AC-6 `packages/core/src/project/drive.test.ts` — "is not stopped, and the driving goes on, when the record cannot be read" (review finding R-1)
- AC-6, AC-20, AC-21 `apps/cli/src/cli_drive.test.ts` — "stops a round that has recorded nothing for the stall time, and says so" (review finding R-4; it takes about twenty real seconds, the watch's interval)
