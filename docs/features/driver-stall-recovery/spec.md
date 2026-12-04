# The driver recovers from a stalled or failed round — specification

## Summary

Each round of a driving ends in one of five named ways. A person can set a
stall time, after which a round that has recorded nothing is stopped, and a
number of retries, so that a round that failed in a way that may pass is
started again with the same agent after a growing wait. With neither set,
a driving behaves as it does today.

Words used here: a **round** is one start of an agent's command on the run;
an **ending** is how a round finished; an agent is **put aside** when the
driving stops starting it, as happens today after any round that did not
work.

## Acceptance criteria

- **AC-1** WHEN a round finishes THE SYSTEM SHALL give it exactly one ending from `worked`, `not-started`, `error`, `timed-out`, `stalled`.
- **AC-2** WHEN a round's command was started, ended with exit code 0 and was not stopped THE SYSTEM SHALL give it the ending `worked`.
- **AC-3** WHEN a round's command could not be started THE SYSTEM SHALL give it the ending `not-started`.
- **AC-4** WHEN a round's command ended with an exit code other than 0 and was not stopped THE SYSTEM SHALL give it the ending `error`.
- **AC-5** WHEN a round's command was stopped because the round's time ran out THE SYSTEM SHALL give it the ending `timed-out`.
- **AC-6** WHEN a stall time is set and nothing has been recorded in the record for that long while a round is running THE SYSTEM SHALL stop the round's command and give the round the ending `stalled`.
- **AC-7** WHEN a round is stopped as `stalled` THE SYSTEM SHALL leave no process of that round's command running.
- **AC-8** WHEN no stall time is set THE SYSTEM SHALL stop no round for being quiet.
- **AC-9** IF the stall time given is not a whole number of minutes from 1 to 240 THEN THE SYSTEM SHALL refuse the driving, naming the range, with no round started.
- **AC-10** IF the stall time given is not shorter than the time one round may take THEN THE SYSTEM SHALL refuse the driving, saying so, with no round started.
- **AC-11** WHEN retries are set and a round ends `error`, `timed-out` or `stalled` THE SYSTEM SHALL start the same agent again after a wait, unless that agent has already failed that many times in a row.
- **AC-12** WHEN the system waits before a retry THE SYSTEM SHALL wait 10 seconds after an agent's first failure in a row and twice as long after each further one, and never more than 300 seconds.
- **AC-13** WHEN an agent's round ends `worked` THE SYSTEM SHALL count that agent's failures in a row from zero again.
- **AC-14** WHEN a round ends `not-started` THE SYSTEM SHALL put that agent aside without a retry.
- **AC-15** WHEN an agent has failed more times in a row than the retries set THE SYSTEM SHALL put that agent aside.
- **AC-16** WHEN retries are 0 or not given THE SYSTEM SHALL put an agent aside after its first round that did not work.
- **AC-17** IF the retries given are not a whole number from 0 to 10 THEN THE SYSTEM SHALL refuse the driving, naming the range, with no round started.
- **AC-18** WHEN a round is started as a retry THE SYSTEM SHALL count it against the limit on rounds like any other round.
- **AC-19** WHEN a round does not end `worked` THE SYSTEM SHALL not judge the run's gates for that round.
- **AC-20** WHEN a round finishes THE SYSTEM SHALL report its ending to whoever is watching the driving, with the round's number and agent.
- **AC-21** WHEN a driving ends THE SYSTEM SHALL say, for each round that did not work, which agent it was and how it ended.
- **AC-22** WHEN the system waits before a retry THE SYSTEM SHALL say so, with the agent, the ending and the seconds it will wait.
- **AC-23** WHEN a person starts the sandbox's driving with a stall time or retries THE SYSTEM SHALL pass them to the driving inside it.

## Non-goals

- Reading a harness's output to learn why it failed.
- Judging the gates after a round that did not work.
- A wait the person sets for retries: the growth and the ceiling are fixed.
- Changing the existing wait-and-start-all-again of a driving (`waits`), which stays for when every agent has been put aside.
- Stopping a quiet harness that no driving started.

## Assumptions

- A driving is started by a person, or by a command a person ran, inside the sandbox, as today; nothing here changes who may start one, so no caller is newly refused.
- "Recorded in the record" is any entry of the activity record, as the existing watch for stalled runs reads it. A harness that records nothing at all, having neither hooks nor lilcaddie's commands, looks quiet while it works; the stall time is off unless set for that reason.
- 10 seconds doubling to 300 is the schedule OpenAI's Symphony specification uses for failure retries.
- The limits (240 minutes, 10 retries) are chosen here: a stall time is below the hour a round may take at most times four, and ten retries with the ceiling is under an hour of waiting.
- A person sees the change in a terminal only, so `has_ui` is false.

## Open questions

None.
