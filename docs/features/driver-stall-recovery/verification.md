# The driver recovers from a stalled or failed round — verification

Done on 2026-12-03 in a throwaway git repository, inside a sandbox container
built from this worktree's code (`lilcaddie sandbox build --image
lilcaddie-sandbox:driver-verify`, then `lilcaddie sandbox run --in-place
--state bind --network none --home none`), where a driving is allowed. The
repository had one loop, `notes`, whose one phase passes when `notes.txt`
holds "done". The agent was a stand-in: a shell script that fails with exit
7 the first two times it is started and writes the notes the third, and,
for quiet, `sleep 300`.

Not done: no harness was driven, so no real harness has been retried or
stopped; `lilcaddie run` itself, which a person types, was not used, only
the `lilcaddie drive` it starts; the ACP agent's stop was seen in its test
only.

## Functional checks

| Criterion    | What I did                                                                                             | What happened                                                                                                                                                      | Result       |
| ------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| AC-1, AC-20  | `lilcaddie drive --loop notes --retries 2 --rounds 5 -- sh agent.sh`                                   | Each round's line named how it ended: "Round 1: your command ended (exit 7)", "Round 3: your command ended (exit 0)"; and for the quiet round below, "was stopped" | pass         |
| AC-2         | The third round of that driving                                                                        | "Round 3: your command ended (exit 0). The run is completed." and the gates were judged                                                                            | pass         |
| AC-3, AC-14  | Not driven in the container                                                                            | Covered by tests: "is "not-started" …", "is not made for an agent that could not be started"                                                                       | pass (tests) |
| AC-4         | Rounds 1 and 2                                                                                         | "Round 1 ended as error."                                                                                                                                          | pass         |
| AC-5         | Not driven in the container                                                                            | Covered by tests: "is "timed-out" …" and the existing timeout test                                                                                                 | pass (tests) |
| AC-6         | `lilcaddie drive --loop notes --stall-minutes 1 --rounds 1 -- sleep 300`                               | Started 00:08:27; at 00:09:27, "Round 1: your command was stopped: nothing was recorded for 1 minute(s)."                                                          | pass         |
| AC-7         | Counted processes named `sleep` under `/proc` during that round and seven seconds after it was stopped | 1 while the round ran, 0 after the stop                                                                                                                            | pass         |
| AC-8         | The retries driving, which set no stall time                                                           | No round was stopped for quiet                                                                                                                                     | pass         |
| AC-9         | Not tried in the container for the range                                                               | Covered by tests: "is refused for a stall time of %s minutes …"                                                                                                    | pass (tests) |
| AC-10        | `lilcaddie drive --loop notes --stall-minutes 1 --round-timeout-ms 60000 -- true`                      | "A stall time of 1 minute(s) is not shorter than the 60000 ms one round may take, so it would never stop a round." Exit 1                                          | pass         |
| AC-11        | The retries driving                                                                                    | The same command was started three times; rounds 2 and 3 followed a failed round                                                                                   | pass         |
| AC-12        | Read the times and the lines                                                                           | "Waiting 10 second(s)" then "Waiting 20 second(s)"; the driving took 30 seconds (00:07:50 to 00:08:20). The ceiling of 300 is held by the tests                    | pass         |
| AC-13        | Not seen in the container (no failure followed a round that worked)                                    | Covered by tests: "counts an agent’s failures from zero again after a round that worked"                                                                           | pass (tests) |
| AC-15, AC-16 | The quiet driving, with no retries set                                                                 | After its one failed round: "was driven no further", exit 2                                                                                                        | pass         |
| AC-17        | `lilcaddie drive --loop notes --retries 11 -- true`                                                    | "11 is not a number of retries. → Give a whole number from 0 to 10: …" Exit 1                                                                                      | pass         |
| AC-18        | The retries driving                                                                                    | "drove run … for 3 round(s)" with `--rounds 5`: the two retries were rounds 2 and 3                                                                                | pass         |
| AC-19        | The record after rounds 1 and 2                                                                        | The run stayed "active, in phase "write"" and no gate was judged until round 3                                                                                     | pass         |
| AC-21        | The last lines of both drivings                                                                        | "Rounds that did not work: round 1 (error), round 2 (error)." and "Rounds that did not work: round 1 (stalled)."                                                   | pass         |
| AC-22        | The retries driving                                                                                    | "Round 1 ended as error. Waiting 10 second(s), then starting it again (retry 1 of 2)."                                                                             | pass         |
| AC-23        | Not seen: `lilcaddie run` was not typed                                                                | Covered by the test of the arguments built for the sandbox                                                                                                         | pass (tests) |

Seen and worth saying: a driving that ends after a stalled round still
prints the older sentence "your command ended with an error or ran out of
time, and what it left was not judged", which does not name a stall. The
line above it and the line below it do. It is a wording gap, not a wrong
result.

## Visual checks

No user interface.

## Integration tests

`pnpm verify`, run after the last change to the code: exit 0. Build,
typecheck, lint and the format check are clean, and 2,475 tests pass with
none failed: shared 85, core 1,017, mcp 75, viewer 175, cli 480, harness 643. The integration tests of this feature are in
`apps/cli/src/cli_drive.test.ts` (6) and `packages/harness/src/acp.test.ts`
(1).
