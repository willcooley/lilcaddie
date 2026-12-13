# Finding waivers — tests

## Unit

- AC-1, AC-22 `packages/core/src/loop/waivers.test.ts` — "lets a one-finding waiver cover the finding with its rule, file and line text"; "follows the line text when the line number has moved"; "does not let a one-finding waiver cover another line of the same file"; "does not let a one-finding waiver cover the same line under another rule"; "does not let a waiver of one gate cover a finding of another"
- AC-5 `packages/core/src/loop/waivers.test.ts` — "lets a one-file waiver cover every finding in that file"; "does not let a one-file waiver cover a finding in another file"
- AC-11 `packages/core/src/loop/waivers.test.ts` — "are listed narrowest first"; "lets a path waiver cover a finding in a file its pattern matches"; "does not let a path waiver cover a finding in a file its pattern does not match"; "lets an everywhere waiver cover any finding of its gate"
- AC-3 `packages/core/src/loop/waivers.test.ts` — "leaves a finding no waiver covers"; "leaves every finding when there is no waiver"
- AC-19 `packages/core/src/loop/waivers.test.ts` — "counts the narrowest waiver when several cover one finding"; "counts a one-file waiver before a path waiver"
- AC-17 `packages/core/src/loop/waivers.test.ts` — "is true for a grep gate that wants its pattern absent"; "is false for a grep gate that wants its pattern present"; "is false for a command gate"
- AC-1, AC-2 `packages/core/src/loop/gates_waivers.test.ts` — "passes when every finding is covered, saying how many were set aside and by which waivers"; "keeps each finding set aside, with its waiver, in the result’s evidence"; "passes with exactly 2,000 findings, all covered"; "sets aside the findings a custom gate returns"
- AC-3 `packages/core/src/loop/gates_waivers.test.ts` — "fails on a finding no waiver covers, naming it apart from the ones set aside"; "fails as before when there is no waiver"; "fails as before when no waivers are given at all"; "sets nothing aside past 2,000 findings, because not every finding was seen"; "keeps a custom gate’s own verdict when its list of findings is malformed"
- AC-8 `packages/core/src/loop/policy.test.ts` — "holds a run at its end while an agent’s waivers wait for a person, naming them"; "holds a run with an unconfirmed waiver before it moves to a later phase"; "lets a run with no unconfirmed waiver move on to a later phase"; "retries a failing phase as before while a waiver is unconfirmed"; "completes a run at its end when no waiver waits for a person"

- AC-1, AC-3 `packages/core/src/loop/quick_checks.test.ts` — "says nothing about a finding a waiver in force covers"; "still reports the finding no waiver covers, and only that one"; "reports a finding when the waiver is for another gate" (added on the second visit: a quick check after an edit must not keep reporting a finding that was waived)

## Integration

- AC-1, AC-7 `packages/harness/src/hooks_quick.test.ts` — "adds nothing about a finding the agent has waived in this run"; "still tells the agent about a finding in the same file that it has not waived" (added on the second visit)
- AC-4, AC-20 `apps/mcp/src/server.test.ts` — "offers thirty-one tools, each with a description and a schema"; "marks the tools that change nothing as read-only" (corrected on the second visit: the two new tools are named)

- AC-4, AC-5 `packages/core/src/engine/waivers.test.ts` — "is kept with its gate, scope, reason, who recorded it, when and the run"; "is one ledger event and one row"; "may cover one file"; "has a secret in its reason taken out before it is kept"
- AC-6 `packages/core/src/engine/waivers.test.ts` — "is refused for the scope "path"/"everywhere", which is a person’s, and nothing is kept"
- AC-18 `packages/core/src/engine/waivers.test.ts` — "is refused when no run is live, and nothing is kept"
- AC-17 `packages/core/src/engine/waivers.test.ts` — "is refused for a gate that is not in the run’s phase, naming the gates that can be waived"; "is refused for a gate of the phase that reports no findings"
- AC-14 `packages/core/src/engine/waivers.test.ts` — "is accepted with a reason of exactly 20 characters"; "is refused with a reason of 19 characters, and nothing is kept"
- AC-15 `packages/core/src/engine/waivers.test.ts` — "is accepted with a reason of exactly 500 characters"; "is refused with a reason of 501 characters, and nothing is kept"
- AC-4 `packages/core/src/engine/waivers.test.ts` — "is refused as a one-finding waiver that names no line text"
- AC-16 `packages/core/src/engine/waivers.test.ts` — "is accepted as the twentieth of its run"; "is refused as the twenty-first of its run, and nothing more is kept"
- AC-1, AC-7 `packages/core/src/engine/waivers.test.ts` — "lets the gate pass on the finding it covers, and holds the run there for a person"; "does not count in another run while no person has confirmed it"
- AC-9 `packages/core/src/engine/waivers.test.ts` — "counts in every run once a person has confirmed it"; "moves on once a person has confirmed the waiver and approved the run" (R-1); "confirms an agent’s waiver, which is then in force and names who settled it"; "cannot confirm a waiver that was confirmed already"
- AC-8 `packages/core/src/engine/waivers.test.ts` — "holds the run at its end while it is unconfirmed, naming it"
- AC-10 `packages/core/src/engine/waivers.test.ts` — "no longer lets the gate pass once a person has refused it"; "fails the gate again when a person refuses the waiver the run was held for" (R-1); "refuses an agent’s waiver, which then shows as refused"
- AC-11 `packages/core/src/engine/waivers.test.ts` — "records a waiver of any scope, in force at once, with no run"; "is refused a waiver for a gate that no loop here has, and nothing is kept" (R-2)
- AC-12 `packages/core/src/engine/waivers.test.ts` — "revokes a waiver in force, which then shows as revoked"; "is told when the waiver named does not exist"
- AC-13 `packages/core/src/engine/waivers.test.ts` — "is refused recording a person’s waiver, and nothing is kept"; "is refused when it tries to confirm/refuse its own waiver, which stays as it was"
- AC-20 `packages/core/src/engine/waivers.test.ts` — "shows each waiver’s gate, scope, reason, who, when and state, newest first"
- AC-21 `packages/core/src/engine/waivers.test.ts` — "marks a waiver in force that covered nothing the last time its gate was judged"; "does not mark a waiver that covered a finding the last time its gate was judged"; "does not mark a waiver whose gate has never been judged"
- AC-4 (the impact's risk of new event kinds) `packages/core/src/engine/waivers.test.ts` — "reads them back in order with a chain that verifies"
- AC-4, AC-5, AC-6, AC-18 `apps/mcp/src/waiver_tool.test.ts` — "records a one-file waiver as an agent’s, waiting for a person"; "tells the agent that the run cannot complete until a person confirms the waiver"; "refuses the scope "path"/"everywhere" and keeps nothing"; "refuses when no run is live and keeps nothing"
- AC-20 `apps/mcp/src/waiver_tool.test.ts` — "says that no waiver is recorded when there is none"; "lists a waiver with its gate, scope, reason and state"

## End to end

- AC-11, AC-14 `apps/cli/src/cli_waiver.test.ts` — "records a path waiver that is in force at once"; "records an everywhere waiver"; "says what it recorded"; "refuses a reason shorter than 20 characters and keeps nothing"
- AC-9, AC-10, AC-12 `apps/cli/src/cli_waiver.test.ts` — "confirms an agent’s waiver, which is then in force"; "refuses an agent’s waiver, which then shows as refused"; "revokes a waiver in force, which then shows as revoked"; "refuses an action it does not know, and the waiver stays as it was"
- AC-13 `apps/cli/src/cli_waiver.test.ts` — "is refused from inside an agent process, and keeps nothing"; "refuses to confirm/refuse/revoke from inside an agent process, and the waiver stays as it was"
- AC-20, AC-21 `apps/cli/src/cli_waiver.test.ts` — "says that no waiver is recorded when there is none"; "lists each waiver with its state, gate, scope, who, when and reason"; "marks a waiver in force that covered nothing the last time its gate was judged"; "prints the same list as JSON"

Not tested: an older build reading a ledger that holds the new event kinds, because an older build cannot be run from this checkout. The repository has no library that generates test inputs, so no test runs over generated inputs.
