# A new worktree is ready to work in — tests

All under `packages/core/src`. Expected values are written from the
criteria. Commands in the tests are `node -e "…"` or the shared
`writeToFile`/`exitWith` helpers so they run under both `cmd` and `sh`.
`ENV.now` is fixed where seconds are asserted, so a command takes 0 seconds.

`prepare.test.ts` and `work_checkout.test.ts` fail before the feature
because the modules they test do not exist yet; that is the missing
behaviour, not a typo. Existing tests in `beside.test.ts` and
`beside_cleanup.test.ts` were changed only to `await` the start, which
becomes asynchronous because it now waits for commands (architecture D-3);
no assertion changed.

## Unit

- AC-10 `project/project.test.ts` — "is empty, with a limit of 15 minutes, where the settings give none"; "carries the commands, the files and the limit the settings give"
- AC-4 `project/project.test.ts` — "is refused with a field it does not know, naming the field"; "is refused with commands given as one string, naming the field"
- AC-5 `project/project.test.ts` — "takes exactly 10 commands"; "is refused 11 commands, giving the limit"
- AC-6 `project/project.test.ts` — "takes a command of exactly 1,000 characters"; "is refused a command of 1,001 characters, giving the limit"
- AC-7 `project/project.test.ts` — "takes exactly 20 files to copy"; "is refused 21 files to copy, giving the limit"
- AC-8 `project/project.test.ts` — "is refused the file %s, which is not inside the repository, naming it" (`../secrets.env`, `config/../../secrets.env`, `/etc/passwd`)
- AC-9 `project/project.test.ts` — "takes a limit of %s minutes" (1, 60); "is refused a limit of %s minutes, giving the range" (0, 61)
- AC-1 `project/would_run.test.ts` — "lists each command that prepares a new checkout"
- AC-31 `engine/describe.test.ts` — "says the checkout is not ready, naming the failed command, where no run has started"; "says a command that ran past the limit timed out"
- AC-32 `engine/describe.test.ts` — "tells the agent to stop and report to the person"
- AC-11 `project/prepare.test.ts` — "does nothing and records nothing"
- AC-14 `project/prepare.test.ts` — "runs the commands in the new checkout"; "runs them one at a time in the order stated"
- AC-16 `project/prepare.test.ts` — "says each command with the seconds it took"
- AC-17, AC-18 `project/prepare.test.ts` — "records the checkout as ready, with each command, its exit code and its seconds"
- AC-25 `project/prepare.test.ts` — "runs no later command after one exits with a code other than 0"
- AC-27 `project/prepare.test.ts` — "records the checkout as not ready, with the failed command and its exit code"
- AC-28 `project/prepare.test.ts` — "keeps the last 20 lines of a failed command’s output for the person"
- AC-33 `project/prepare.test.ts` — "writes none of a command’s output into the record"
- AC-29, AC-30 `project/prepare.test.ts` — "stops a command that runs past the limit and records the checkout as not ready, timed out" (takes about a minute: the smallest limit is one minute)
- AC-15 `project/prepare.test.ts` — "copies a named ignored file to the same path before any command runs"
- AC-19 `project/prepare.test.ts` — "records the path of each file copied"
- AC-34 `project/prepare.test.ts` — "writes none of a copied file’s contents into the record"
- AC-20, AC-21 `project/prepare.test.ts` — "names a missing file as not copied, and still copies the others and runs the commands"
- AC-22 `project/prepare.test.ts` — "does not copy a folder, naming it as not copied"; "does not copy a link, naming it as not copied" (a junction, which Windows makes without special rights)
- AC-23 `project/prepare.test.ts` — "does not copy a file git does not ignore, naming it as not copied"
- AC-24 `project/prepare.test.ts` — "copies a file of exactly 1 MiB"; "does not copy a file one byte larger than 1 MiB, naming it as not copied"
- AC-38 `project/prepare.test.ts` — "is refused from inside the sandbox, running no command"
- AC-39 `project/prepare.test.ts` — "runs nothing of a statement changed since a person agreed to it"

## Integration

- AC-13 `project/beside.test.ts` — "runs the preparation commands in the new checkout"
- AC-26 `project/beside.test.ts` — "keeps the checkout and its branch, and starts no run, when a preparation command fails"
- AC-31 `project/beside.test.ts` — "tells an agent in that checkout that it is not ready, naming the failed command"; "no longer says the checkout is not ready once a run is started there"
- AC-2, AC-3 `project/beside.test.ts` — "is refused, making no checkout and no branch, where the statement changed since a person agreed to it"; "is refused where there is a statement nobody agreed to, even when the caller does not ask for trust"
- AC-10 `project/work_checkout.test.ts` — "makes the checkout as before where the repository says nothing about preparing it"
- AC-31 `project/work_checkout.test.ts` — "gives the checkout the definitions the repository has, so that it keeps a record of its own"; "tells an agent in that checkout it is not ready, naming the failed command"
- AC-12 `project/work_checkout.test.ts` — "runs the preparation commands in the work’s checkout"
- AC-26 `project/work_checkout.test.ts` — "keeps the checkout, its branch and the claim when a preparation command fails"
- AC-2, AC-3 `project/work_checkout.test.ts` — "is refused, claiming nothing and making no checkout, where the statement changed since a person agreed to it"
- AC-35 `project/landing.test.ts` — "runs the stated preparation commands in the place it works in when no preparing command is named"
- AC-36 `project/landing.test.ts` — "runs only the preparing command named, not the stated ones"
- AC-37 `project/landing.test.ts` — "stops with nothing landed when a stated preparation command fails"

## End to end

None: the terminal lines for AC-16, AC-20 and AC-28 print fields the unit tests already check on the result; the verification phase runs `lilcaddie work start` once by hand to see them.

## Return visit (2026-12-16)

The build showed four tests wrong, and they were corrected without
weakening what they check: the landing tests now commit the statement on
the base before trusting it (a landing refuses definitions that differ from
the base's); the output test builds its marker from two parts, so it can
only reach the record through the command's output and not its text; the
timeout test is given 120 seconds, since the smallest limit is one minute
and a stopped process gets five more; and a piece of work a person adds
starts as `open`, not `ready`. The record type in `prepare.test.ts` is
written as `ReadonlyArray<…>` for the linter. All test files were run
through Prettier.

## Return visit after the code review (2026-12-16)

Tests added or corrected for the review's findings; no existing test was
weakened, skipped, renamed or removed.

- R-1, AC-8 `packages/core/src/project/prepare.test.ts` — "does not copy a file under a linked folder, naming it as not copied"
- R-3, AC-29, AC-16 `packages/core/src/project/prepare.test.ts` — "gives all the commands one limit together, stopping a later command when the earlier ones used most of it"
- R-9, AC-30 `packages/core/src/project/prepare.test.ts` — "does not call a command that exits 124 by itself timed out"
- R-4, AC-16, AC-20, AC-28 `packages/core/src/project/prepare.test.ts` — "saying what preparing a checkout did": five tests of `describePrepared`
- R-2, AC-12 `packages/core/src/project/work_checkout.test.ts` — "releases the claim and takes the checkout and its branch away again when the checkout cannot be given the definitions"
- R-14, AC-35 `packages/core/src/project/landing.test.ts` — "runs the preparing command named in place of the stated ones"
- R-15, AC-1 `packages/core/src/project/would_run.test.ts` — "lists each file copied into a new checkout"
- R-4, R-5, R-6, R-8, AC-28, AC-31 `apps/cli/src/cli_worktree_setup.test.ts` — `work start` exits 2, names the failed command, gives the preparation in its JSON; `start --worktree` starts no run and exits 2; `status --json` names the failed command
- R-4, AC-13, AC-32 `apps/mcp/src/loop_start_worktree.test.ts` — "starts no run there, keeps the checkout, and tells the agent to stop and tell the person"

## Return visit after the second code review (2026-12-16)

- R-22, AC-12 `packages/core/src/project/work_checkout.test.ts` — "releases the claim and takes the checkout and its branch away again when the checkout cannot be given the definitions" now also checks the error's code (`E_LILCADDIE`) and that it says the claim was released and the checkout and branch taken away.
- R-19 has no test of its own: making the record fail to open only while a failed start is being undone needs a fault no test here can cause without standing in for the code under test. It is fixed by reading.
