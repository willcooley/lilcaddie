# The run's record travels with its commits — tests

Each test makes its own git repository in a temporary folder and uses the
git on this machine. No test pushes, fetches, or reaches another machine.

## Unit

`packages/core/src/orchestrator/git_record.test.ts`, the git calls on a real
repository:

- AC-9 — "lists the commits made after the starting commit, newest first"; "lists none when nothing was committed since"
- AC-10 — "refuses one commit past the limit, naming the limit"; "are the ones the specification gives" (500 to a run)
- AC-8 — "keeps a text under the run’s own ref and gives it back"; "adds no file to any branch and moves no branch"; "refuses a name that is not a run id, with nothing kept"
- AC-13 — "replaces what was kept when written a second time"
- AC-17 — "answers missing for a run nothing was kept for"
- AC-27 — "gives a record exactly at the size limit"; "answers too large one byte past the size limit"
- AC-12 — "refuses to write from behind the sandbox’s runner, with nothing kept"
- AC-15, AC-23 — "gives each commit of the range with the runs its message claims, newest first"; "reads two claims in one message, in the order written"; "takes the line only at the start of a line, and only with a run id"
- AC-25 — "reads a range exactly at the limit"; "refuses a range one commit past the limit, naming the limit"; "are the ones the specification gives" (1,000 to a range)
- AC-26 — "refuses a range git cannot resolve"; "refuses a range that is an option to git, running nothing it names"

`packages/harness/src/git_claim.test.ts`, the step and the line, with a
shell command standing where lilcaddie's own goes:

- AC-1 — "adds one line naming the run to the message"; "adds its line to a message that carries the line of another run"; "adds its line to a message of exactly a megabyte"; "writes a step that git runs for each commit, with the message file’s name"; "says where the step is and that nothing was there before"
- AC-3 — "leaves a message that already carries the line for that run as written"
- AC-7 — "does nothing to a file outside the repository’s git folder"; "does nothing to a message one byte past a megabyte"; "does nothing where there is no such file"; "lets the commit go ahead with its message as written when lilcaddie fails"; "lets the commit go ahead when lilcaddie cannot be found at all"
- AC-4 — "keeps a step that was already there, and runs it before its own"; "keeps the first step, not its own, when installed a second time"
- AC-5 — "removes its step, so that a commit’s message is as written"; "puts the repository’s own step back as it was"; "leaves a step that is not lilcaddie’s where it is"
- AC-8 (nothing added to a branch) — "refuses a hooks folder that is not inside the git folder, with nothing written"; "refuses a folder that is not a git repository"

## Integration

`packages/core/src/engine/attach.test.ts`, through the engine on a real
repository and a real store:

- AC-8, AC-9 — "keeps a completed run’s record under the run’s id, naming the commits made since it started"; "adds no file to any branch and moves no branch"; "names no commit for a run nothing was committed in"; "keeps a record that verifies as a bundle"
- AC-13 — "replaces what was kept when a run is attached a second time"
- AC-11 — "refuses a run that is not completed, saying its status, with nothing written"
- AC-12 — "refuses from behind the sandbox’s runner, with nothing written"

`packages/core/src/engine/claims.test.ts`:

- AC-15, AC-16 — "gives verified to a commit whose run’s attached record holds, is completed and names it"; "gives each of two commits that claim one run its own outcome, newest first"; "gives verified where a person’s approval is signed by an approver the repository enrolls"
- AC-23 — "counts a commit that claims no run as unclaimed, and lists it nowhere"
- AC-17 — "gives missing where a claimed run has no record attached"
- AC-19 — "gives unnamed where the record holds and does not name the commit"
- AC-18 — "gives invalid, with the reason, where the record was changed after attaching"; "gives invalid where the record is not a bundle"; "gives invalid where the record kept for a run is of another run"; "gives invalid where the record is of a run that is not completed"
- AC-16 — "gives invalid where a person’s approval is signed by no approver the repository enrolls"
- AC-27 — "gives invalid, without reading it, to a record one byte past 32 megabytes"
- AC-28 — "changes nothing in the repository or in its own record"

`apps/cli/src/cli_claim.test.ts`, through the command line:

- AC-1 — "adds the line naming the live run to the message file"; "adds the line for an agent’s commit too"; "says what it wrote and how to take it out"
- AC-2 — "leaves the message as written while no run is live"
- AC-3 — "leaves a message that already carries the live run’s line as written"
- AC-7 — "exits 0 and changes nothing when the file is outside the git folder"; "exits 0 when no file is named"; "exits 0 where there is no lilcaddie project at all"
- AC-6 — "refuses an agent that turns claiming on, with nothing changed"; "refuses an agent that turns claiming off, with nothing changed"
- AC-4, AC-5 — "removes what it added and puts the repository’s own step back"
- AC-8 — "refuses where the repository keeps its hooks in a tracked folder, with nothing written"

`apps/cli/src/cli_attach.test.ts`:

- AC-8, AC-14 — "keeps a completed run’s record under its id and prints the one command that sends it"
- AC-11 — "refuses a run that is not completed, saying its status, with nothing written"
- AC-12 — "refuses an agent, with nothing written"; "refuses a name that is not a run id"
- AC-15, AC-20 — "lists a claiming commit as verified and exits 0"; "is anyone’s to run: an agent gets the same answer"
- AC-21 — "exits 2 when a claimed run has no record attached"; "exits 2 and gives the reason when a record is invalid"
- AC-22 — "exits 0 when the only other outcome is unnamed, and 2 with --strict"
- AC-23 — "counts a commit that claims no run and does not fail for it"
- AC-24 — "prints one versioned document for a script, each reason marked as text the record supplied"; "marks an invalid record’s reason as untrusted text in the document"
- AC-26 — "refuses a range the repository cannot resolve, and verifies nothing"; "refuses to start without a range"
- AC-28 — "changes nothing in the repository or in lilcaddie’s record"

## End to end

`apps/cli/src/cli_claim.test.ts`, with the step installed by `claim on`
running the built command line (`apps/cli/dist/lilcaddie.js`) from a real
`git commit`:

- AC-1 — "makes each commit made while a run is live name that run"
- AC-2 — "leaves a commit made while no run is live as written"

Not reached by any test: 501 commits in a run and 1,001 in a range as real
histories (AC-10, AC-25): the limit is tested one past a small number given
to the git call, and the two constants are held at 500 and 1,000. A push to
a remote, and what a code host's squash does to the line, are outside the
tests.

## Run before the build

Every new test fails for want of the feature: `git_record.test.ts`,
`claims.test.ts` and `git_claim.test.ts` cannot find `./git_record.js` and
`./git_claim.js`; the seven tests of `attach.test.ts` fail on
`engine.attachRun is not a function`; the 28 tests of the two command-line
files fail on `unknown command "bundle attach"`, `"bundle check"` and
`"claim …"`.

## Added after the code review

- R-2 `packages/core/src/engine/claims.test.ts` — "gives a reason with no control characters where the record supplies them"
- R-4 `packages/core/src/engine/attach.test.ts` — "refuses a run this record does not have, with nothing written"
- R-4 `packages/harness/src/git_claim.test.ts` — "refuses where a step that is not lilcaddie’s stands and another is already kept, changing neither"
- R-4, R-7 `packages/core/src/orchestrator/git_record.test.ts` — "answers missing where the ref holds something that is not a text"

R-1, R-3 and R-6 need no new test: the first two change no behaviour, and
the suite and the build hold them; the failure R-6 guards against, a write
that fails just after a rename, could not be brought about in a test.
