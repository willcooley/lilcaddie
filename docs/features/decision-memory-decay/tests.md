# Decisions fade from later runs — tests

The pure test was linted against a throwaway type-only stand-in for
`decay.ts`, deleted again before the tests were run; with it gone the tests
fail because the feature is missing. One plan-audit note is answered here
(F-4): a test that a decision left out is not recorded as shown.

Second visit: the build sent the work back for one test. "says how many
decisions were left out and how to search for them" expected the tool's
name, `memory_recall`, in what the command line prints; the command line
names its own command there (`lilcaddie memory recall <query>`), as it does
for every tool, and that is what a person can type. The expected line now
says so. The task that makes the command line print it (T-16) is not built
yet, so the test fails for want of it. No other test was changed.

## Unit

- AC-1 `packages/core/src/memory/decay.test.ts` — "keeps a decision memory for the run it came from, however many runs are later"
- AC-2 `packages/core/src/memory/decay.test.ts` — "keeps a decision memory from another run when exactly as many runs are later as the number"; "counts only runs of the loop the memory’s scope names"; "counts only runs started after the memory was written"
- AC-3 `packages/core/src/memory/decay.test.ts` — "sets a decision memory aside when one more run is later than the number"
- AC-5 `packages/core/src/memory/decay.test.ts` — "with the number at 0 shows a decision memory only to the run it came from"; "with the number at 0 still keeps it for its own run"
- AC-6 `packages/core/src/memory/decay.test.ts` — "with "always" keeps every decision memory"
- AC-8 `packages/core/src/memory/decay.test.ts` — "keeps a memory that is not a decision"; "keeps what is kept in the order it was given"; "keeps everything when there is nothing to choose from"
- AC-9 `packages/core/src/memory/decay.test.ts` — "keeps a decision memory that did not come from a run"
- AC-14 `packages/core/src/memory/decay.test.ts` — "applies the same rule with no run live"
- AC-15 `packages/core/src/engine/describe.test.ts`, under "describeStatus" — "says one decision was left out and how to find it"; "says how many decisions were left out when there are several"; "says nothing of decisions when none was left out"
- AC-4 `packages/core/src/project/project.test.ts`, under "the number of later runs a decision is shown to" — "is 3 where the settings give none"
- AC-5, AC-6 `packages/core/src/project/project.test.ts` — "is %s where the settings say so" (0, 1, 50 and "always")
- AC-7 `packages/core/src/project/project.test.ts` — "is rejected as %s, naming what is accepted" (51, -1, 1.5, "never" and null); "rejects a setting beside it that it does not know"

## Integration

All in `packages/core/src/engine/describe.test.ts`, under "the memories a
status shows", on a real store with the clock set for each step, unless a
file is named.

- AC-1 — "shows a decision memory to the run it came from"
- AC-2, AC-4 — "shows a decision memory to the third run after it"; "does not count a run of another loop as later"
- AC-3, AC-4 — "does not show a decision memory to the fourth run after it"
- AC-15 — "counts the decisions it left out"; "counts none left out while every decision is still shown"
- AC-13 — "fills the place of a decision memory it left out with the next memory"
- AC-8 — "goes on showing a memory that is not a decision, from the same run"
- AC-11 — "still finds by search a decision memory it no longer shows"
- AC-12 — "still lists a decision memory it no longer shows"
- AC-5 — "with the number at 0 does not show a decision memory to the next run"
- AC-6 — "with "always" shows a decision memory to the fourth run after it"
- AC-14, AC-16 — "sets a decision memory aside when its four later runs are among the newest 200" (196 runs of another loop after them); "reads no more than the newest 200 runs to count the later ones" (197)
- AC-10 `packages/core/src/engine/briefing.test.ts` — "leaves out a decision memory the status of the run leaves out"
- AC-3, AC-15 `packages/harness/src/hooks.test.ts`, under "session-start" — "says a decision from an earlier run is no longer shown, and does not show it"
- AC-3 `packages/harness/src/hooks.test.ts` — "does not record a decision it left out as shown to the session" (the risk in the impact analysis, F-4)
- AC-3, AC-15 `apps/mcp/src/server.test.ts` — "a status says a decision from an earlier run is no longer shown, and does not show it"

## End to end

`apps/cli/src/cli_decay.test.ts`, through the command line.

- AC-3, AC-15 — "says how many decisions were left out and how to search for them"; "gives the number in the status document, with no faded decision among its memories"
- AC-2 — "says nothing of it while the decision is still shown"; "gives 0 in the status document while every decision is shown"
- AC-11 — "still finds the decision by a search of the memories"
- AC-12 — "still lists the decision among the memories"

Four of these pass before the build, as they hold today's behaviour that
the feature must keep: the two of AC-11 and AC-12 here, their two in the
integration list, "says nothing of it while the decision is still shown",
and the tests of what is shown to a run's own and third later run.

## Run before the build

52 new tests; those that need the feature fail: `decay.test.ts` cannot find
`./decay.js`; 22 fail in core (`shownMemories is not a function`,
`engine.stillShown is not a function`, the setting rejected as unknown, the
line missing from the status), 3 in the command line, 1 in the MCP server
and 2 in the hooks.
