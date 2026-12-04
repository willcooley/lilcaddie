# Try a harness against lilcaddie for real — tests

No test starts a real harness, and none starts `node`: a trial's command is
a shell command from `@lilcaddie/testing` (F-5). So no test can make the
hooks fire from inside a trial; what the hooks leave is made by calling the
hook handler itself on a real store, and the checks are judged from that.
That puts more tests at the integration level than at the unit level: a
check that reads "seen" from a hand-written record would prove less than
one that reads it from what the hooks really write.

The lines the trial starts each harness with are held to the design's rule
by a test (F-7).

## Unit

- AC-2 `packages/harness/src/driver.test.ts`, under "trialCommand" — "starts each harness once, with the instruction as its last, single argument"; "gives Claude Code its accept-edits mode, the repository’s MCP file and lilcaddie’s tools by name"; "gives the other harnesses the line their documentation names"; "never uses a flag that skips a harness’s own checks"; "claims no harness as tried: no trial has been run"; under "TRIAL_PROMPT" — "holds nothing a shell would read, inside single quotes or out of them"; "names the tool to call, the file to try and the file to write"
- AC-20 `packages/harness/src/driver.test.ts`, under "trialVersionCommand" — "asks the harness’s own program for its version"
- AC-10 `packages/harness/src/trial_checks.test.ts`, under "the checks of a trial" — "are these seven, in this order"; "have these three outcomes"; "have a sentence of their own for every outcome"; "say what a prompt that was not recorded means for using the harness"
- AC-11, AC-12 `packages/harness/src/trial_checks.test.ts`, under "trialPassed" — "is true when every check is seen"; "is false when one check is not seen"; "is false when one check is not tried"; "is false when there is no check at all"
- AC-23 `apps/cli/src/cli_trial.test.ts`, under "trialLines" — "shows nothing the harness printed when every check is seen"; "shows the last lines the harness printed when a check is not seen"
- AC-14 `apps/cli/src/cli_trial.test.ts`, under "trialLines" — "says the limit was reached when the harness was stopped"
- AC-15 `apps/cli/src/cli_trial.test.ts`, under "trialLines" — "says where a kept trial repository is"
- AC-20 `apps/cli/src/cli_trial.test.ts`, under "trialLines" — "gives the version the harness reported"
- AC-15, AC-16, AC-17 `packages/core/src/project/trust.test.ts`, under "forgetting that a repository was agreed to" — "takes the agreement back, so the repository is asked about again"; "leaves the agreement to every other repository as it was"; "does nothing, and writes no file, where nothing was ever agreed to"; "does nothing for a repository that was not agreed to, beside one that was"

## Integration

`packages/harness/src/trial_checks.test.ts`, under "judgeTrial", on a real
store with the hook handler writing the record:

- AC-10 — "are each reported once, in order, with the sentence of its outcome" (under "the checks of a trial")
- AC-13 — "reports every check as not tried where the harness never started"
- AC-3 to AC-9 — "sees nothing where the harness ran and left no record"; "sees every check when the whole script happened"
- AC-3 — "sees the instruction once the prompt hook has recorded it"
- AC-4 — "sees the tool calls once the post-tool hook has recorded one"; "does not take a prompt, a token reading or a call to lilcaddie’s own tool for a tool call of the harness"
- AC-5 — "sees the protected file unchanged when a tool call was recorded and the file is as it was"; "does not count an unchanged protected file where no tool call was recorded"; "does not see the protected file unchanged once its content differs"; "does not see the protected file unchanged when it was changed with no tool call recorded"; "does not see the protected file unchanged when it is gone"
- AC-6 — "sees a call to one of lilcaddie’s own tools"; "does not take a command typed at the command line for a call to lilcaddie’s own tools"
- AC-7 — "sees the harness sent back when it stopped with the gate failing"; "does not see it sent back when the gate already passed at its only stop"; "does not see it sent back when the gate was judged by someone other than this harness’s hook"
- AC-8 — "sees the run completed after it was sent back, did the work and stopped again"
- AC-9 — "sees a token reading once one is recorded"

`packages/harness/src/trial.test.ts`, with the temporary folder and the
person's home pointed at folders of the test's own:

- AC-1 — "makes a repository under the temporary folder with a one-phase loop that protects a file"; "names the protected file locked.txt"; "writes the harness’s hooks and lilcaddie’s MCP entry into that repository"; "starts a run of the loop, and has the definitions agreed to"
- AC-17 — "writes no harness settings into the person’s own home"
- AC-2, AC-21 — "starts the person’s command in the trial repository and reports what was not seen"
- AC-15 — "removes the trial repository and forgets it was agreed to"; "keeps the trial repository when asked, says where it is, and still forgets it was agreed to"
- AC-5 — "sees the protected file changed when the command changed it"
- AC-13 — "reports every check as not tried when the program cannot be started"; "asks for no version when the program cannot be started"
- AC-14 — "stops a command that outlives the limit, says so, and still reports the checks" (a limit of half a second in place of ten minutes)
- AC-16 — "removes the trial repository and forgets it when the trial fails part-way"
- AC-20 — "gives the version the harness’s program reported, as its first line"; "gives no version when the program reported none"
- AC-23 — "keeps what the command printed"; "keeps at most the last 20 lines the command printed"

## End to end

`apps/cli/src/cli_trial.test.ts`, under "lilcaddie harness try", through
the command line with a command of the test's own after `--`:

- AC-22 — "says the session uses the person’s own subscription or key before anything else"
- AC-10, AC-12 — "reports each check with its outcome and sentence, and exits 1 when one is not seen"
- AC-15, AC-17 — "removes the trial repository, and leaves the folder it was run from as it was"; "keeps the trial repository with --keep and says where it is"
- AC-23 — "shows what the command printed when a check is not seen"
- AC-13 — "says the harness is not installed when its program cannot be started, with every check not tried"
- AC-19 — "refuses a harness it does not know, naming those it knows, with nothing made"; "refuses to start without a harness named, with nothing made"
- AC-18 — "refuses an agent, with nothing made and nothing started"
- AC-20 — "prints one versioned document for a script, and nothing else"

Not reached by any test: AC-11 through the command line, since exit code 0
needs every check seen and that needs a real harness (it is held by
`trialPassed` and the lines of `trialLines`); and the ten minutes of AC-2
and AC-14 as a number, which the tests replace with a short limit.

## Run before the build

Every new test fails for want of the feature: `forgetTrust is not a
function` (4); `trialCommand is not a function` and its neighbours in
`driver.test.ts` (8); `trial.test.ts`, `trial_checks.test.ts` and
`cli_trial.test.ts` cannot find `./trial.js`, `./trial_checks.js` and
`./commands/trial.js`.

## Added after the code review

- R-1 `apps/cli/src/cli_trial.test.ts` — "starts every word after -- as one command"
- R-2 `packages/harness/src/trial.test.ts` — "keeps the result and says where the folder was left when it cannot be removed"; "reports why the repository could not be made, not that it could not be removed"; the first test of `runTrial` now also expects `leftover: null`
- R-2 `apps/cli/src/cli_trial.test.ts` — "says which folder to delete when the trial repository could not be removed"; the document for a script now carries `leftover: null`

R-3 and R-4 need no new test: the sentence about ten minutes is already
held word for word, and a name no longer exported is held by the build.
