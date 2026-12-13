# Edit-time checks — tests

## Unit

- AC-1, AC-2 `packages/core/src/loop/quick_checks.test.ts` — "reports the check and the message it gave when a changed file breaks it"; "gives the gate’s own message where it has one"
- AC-3 `packages/core/src/loop/quick_checks.test.ts` — "reports nothing when the changed files are clean"
- AC-1 `packages/core/src/loop/quick_checks.test.ts` — "reads only the files it was given"; "leaves out a changed file the check does not cover"; "skips a changed file that is no longer there"
- AC-9 `packages/core/src/loop/quick_checks.test.ts` — "does not run a gate that is not marked as a quick check"
- AC-12 `packages/core/src/loop/quick_checks.test.ts` — "says only that the named check did not finish when it passes its 5 seconds"
- AC-14 `packages/core/src/loop/quick_checks.test.ts` — "checks all of 50 changed files"; "checks the first 50 of 51 changed files in path order and says one was left out"
- AC-16 `packages/core/src/loop/definition.test.ts` — "is accepted on a grep gate that wants its pattern absent"; "is refused on a grep gate that wants its pattern present, naming the gate"; "is refused on a command gate, naming the gate"

## Integration

All in `packages/harness/src/hooks_quick.test.ts`, through `handleHook` against a project in a temporary folder:

- AC-1, AC-2 — "tells the agent the check and its message when the changed file breaks it"
- AC-3 — "adds nothing when the changed file is clean"
- AC-4, AC-5, AC-6 — "uses no attempt and no gate evaluation, and leaves the run where it was"
- AC-7 — "records which check ran, the files it was given and what it found"; "records nothing when the check finds nothing"
- AC-8 — "still has every gate judged in full after a quick check passed"
- AC-9 — "does not run a gate that is not marked as a quick check"
- AC-10 — "runs no quick check when no run is live"
- AC-11 — "runs no quick check for a file outside the repository"; "runs no quick check after a tool that only reads"
- AC-13 — "lets the reply through without a finding when the checks cannot run"
- AC-14 — "gives the checks the first 50 files of one tool call and says how many were left out"
- AC-15 — "shortens quick-check text longer than 4,000 characters and says so"
- AC-17 — "tells the agent the same in monitor mode"
- AC-18 — "lets the file change stand when a check reports a problem"

## End to end

None: the hook is the only path, and the integration tests call it as a harness does. It has not been tried in a real harness session.

Corrected on the return visit after the code review (R-1 to R-3): the session in "still has every gate judged in full after a quick check passed" is closed in a `try`/`finally`; both new test files are formatted; and `apps/cli/src/cli_install.test.ts` — "where the folder is not on the PATH, doctor names the flag that puts it there" is given a PATH of its own, so the full run does not depend on what is installed on the machine. That test proves no criterion of this feature; it is what lets the full test gate (AC-8) be judged anywhere.

Added on the second return visit, for the third review (R-8 and R-10); both fail until the code is changed:

- AC-12 — `packages/core/src/loop/quick_checks.test.ts` "says a check on one changed file did not finish when the read itself takes it past 5 seconds"
- AC-7 — `packages/harness/src/hooks_quick.test.ts` "records that the checks could not run, with the files and the reason"
