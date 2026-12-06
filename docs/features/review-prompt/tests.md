# A review's instructions written by lilcaddie, not by the builder — tests

## Unit

`packages/core/src/orchestrator/worktree_change.test.ts`, against a real git repository in a temporary folder:

- AC-4 — "gives the text of a change to a tracked file since a commit"; "includes a file that git does not track yet"; "includes a change that was committed after the starting commit"
- AC-5 — "lists the changed files in order, each once"
- AC-10 — "leaves out the paths it is told to"; "never shows lilcaddie’s own state"
- AC-9 — "gives the same text twice for the same change"
- AC-22 — "is empty when nothing has changed"
- Risk "getting the text writes to the repository" — "writes nothing to the repository to get the text"
- Failure path — "says why when the commit is not a commit"

`packages/core/src/engine/instructions.test.ts`, against a real store and a real git repository:

- AC-1 — "are issued in a phase that has a reviewer, written where its template says"
- AC-2 — "are issued for an audit phase the same way"
- AC-3 — "hold the whole specification"
- AC-4 — "hold the text of the change"
- AC-5 — "list the changed files in place of a change too long to hold" (a change of 250,000 characters)
- AC-7 — "name the document the reviewer writes"
- AC-8 — "carry the fingerprint the review must name"
- AC-9 — "are the same, character for character, when asked for twice"
- AC-10 — "hold nothing of the goal, the evidence, the decisions, the memory or the builder’s documents"
- AC-11 — "are recorded with the phase, the visit and the fingerprint"
- AC-12 — "are shown exactly as they were written"; "are shown even once their file has gone"
- AC-13 — "are none in a run that never issued any"
- AC-14 — "passes on a review that names the fingerprint of the instructions issued in this visit"; risk "a rendered report counts as a change" — "is not stopped by a report lilcaddie renders before judging"
- AC-16 — "refuses when no instructions were issued, and says to ask for them"; "refuses instructions issued in an earlier visit to the phase"
- AC-17 — "refuses a review that names no fingerprint, naming the one it expects"; "refuses a review that names another fingerprint, naming the one it expects"; "refuses when the instructions’ file was edited after it was issued"
- AC-18 — "refuses when the code changed after the instructions were issued, and says to ask again"; "refuses when the specification changed after the instructions were issued"; "passes again once instructions are issued for the change as it now is"
- AC-19 — "is refused where no run is live, and records nothing"
- AC-20 — "is refused in a phase with no reviewer, naming the phases that have one, and records nothing"; "cannot be declared in a phase that has no reviewer"
- AC-21 — "is refused when the specification cannot be read, naming it, and records nothing"
- AC-22 — "is refused when nothing has changed since the run began, and records nothing"
- AC-23 — "accepts a specification of exactly 100,000 characters"; "is refused for a specification one character past 100,000, stating the limit, and records nothing"
- AC-24 — "is described in a status as asking for the instructions and handing them over"

AC-23's limit is on the specification's own text and is tested exactly at it and one past.

### Added after the code review (review.md, R-1 to R-22)

`packages/core/src/orchestrator/worktree_change.test.ts`:

- AC-4, R-1 — "never holds a file reached through a link out of the repository" (a directory junction to a folder outside, which git on Windows walks into and git elsewhere lists as a link)
- AC-4, R-13 — "names a new file too large to show, and does not show it"; "names a new binary file, and does not show it"; "gives a new empty file as a header alone"
- AC-6, R-9 — "quotes a new file’s name the way git does"; `quotedPath`: "leaves a plain name as it is", "quotes a name with a line break, so it cannot end the material it is in", "escapes quotes, backslashes and control characters as git does"
- AC-5, R-3 — "leaves the text out, and keeps the files, past the most it is to hold"
- AC-18, R-3 — "tells two changes apart by their digest when neither text is kept"

Added after the second code review (its R-1 to R-6, review.md as it stands):

- AC-5 (R-5) — "lists both paths of a renamed file"
- AC-5, AC-18 (R-2) — "gives no text, and does not fail, for a tracked difference far past the limit"; "tells apart two tracked differences far past the limit"; "tells apart two versions of a new file too large to show". These hold the bounded reading to still telling changes apart; how much memory a read takes is not something a test here can observe.

`packages/core/src/engine/instructions.test.ts`:

- AC-5, R-13 — "is shown whole at exactly 200,000 characters"; "is given as its list of files at 200,001 characters". The test measures the change with a one-character file and pads that file to the length wanted, so the boundary is exact without copying what the code printed.
- AC-5, R-2, R-4 — "is given as a list, not refused, when more than 2,000 files are new, and the list recorded is bounded"
- AC-4, AC-10, R-1 — "never holds a file reached through a link out of the repository" (neither the file nor the ledger)
- AC-6, R-9 — "names a new file the way git quotes it, in the list as in the text"
- AC-9, R-2 — "are not written or recorded again when nothing has changed"; "are written again once their file was edited, though nothing else changed"
- AC-11, AC-14, R-2 — "are recorded for a later visit to the phase, though nothing changed, so that visit can pass" (added when the first fix for R-2 skipped that record, which the flow test of a review sent back caught)
- AC-14, R-8 — "pass once the review is written, where the document lies outside the excluded paths"
- AC-18, R-5 — "says why, naming the specification it cannot read" (the gate is unjudged, with the cause)
- AC-17, R-13 — "refuses a review document over 2 MiB, as one it cannot read"
- AC-12, AC-13, R-14 — "are found though the loop that issued them is no longer defined"
- AC-1, R-12 — "is where they are, their fingerprint, and to hand them over unchanged" (`describeIssued`, which the tool and the command both print)
- AC-19, R-13 — "is refused in a run that did not start at a git commit, and records nothing"
- AC-20, R-21 — "is refused in a loop with no reviewer, naming the phases of other loops that have one"
- AC-12, AC-13 (second review, R-1) — "are found though more than 500 other artifacts were rendered after them"
- R-7 — "is refused, and nothing written, while the definitions are not trusted"
- R-6 — "is refused when the loop is loaded, where the reviewer names a template that is not defined"

Added after the third code review (its R-1 to R-6):

- AC-12 (R-3) — "are shown from their file once their template has changed, while the file is unedited"; "are refused, naming their file and where their data is, once their template has changed and their file has gone". Both cover code that was already there; they pass before any change.
- AC-23 (R-6) — "accepts a specification of 100,000 characters written with Windows line endings"; "is refused for a specification one character past 100,000 written with Windows line endings"; "accepts a specification of 100,000 characters that each take two UTF-16 units". The limit is on the characters the reviewer is given, after line endings are made LF.

`packages/core/src/orchestrator/worktree_change.test.ts`, after the third review:

- AC-5, AC-18 (R-2) — "gives no text, and does not fail, for a tracked difference of a few lines far past the limit"; "tells apart two tracked differences of a few long lines past the limit, of the same size". They pass before the change too: what R-2 asks for is that such a difference is not loaded whole, which a test cannot observe.

`packages/harness/src/flows.test.ts`, after the third review:

- AC-5 (R-1) — "names the commit the work began at in the commands that list the files left off the list" (2,001 new files)

Added after the fourth code review (its R-1 to R-7):

- AC-4, AC-5 (R-5) `packages/core/src/orchestrator/worktree_change.test.ts` — "keeps the text at a limit counted in characters, where some characters take two UTF-16 units"; "gives no text one character past a limit counted in characters". The change's limit is counted as the specification's is.
- AC-12, AC-13 (R-6) `apps/cli/src/cli_instructions.test.ts` — "asks for a run to be named when none is named and none is current". It covers a refusal already there and passes before any change.

Added after the fifth code review (its R-1 to R-6):

- AC-4, AC-5 (R-1) `packages/core/src/orchestrator/worktree_change.test.ts` — "shows the text of a small change that renames a long file" (a 1,000-line file moved with `git mv`, under a 3,000-character limit; both paths listed)
- AC-21 (R-5) `packages/core/src/engine/instructions.test.ts` — "is refused when the specification is there but cannot be read, keeping why" (a folder where the specification should be: E_INVALID_INPUT, not E_NOT_FOUND, with the cause kept)
- R-2 (the text fetched through a command runner) has no test: the suites have no runner to answer git, and the fallback is one branch, read in review.

Added after the sixth code review (its R-1 to R-6):

- AC-4, AC-18 (R-1) `packages/core/src/orchestrator/worktree_change.test.ts` — "names, and does not read, a new file past the most files it reads" (2,001 new binary files: 2,000 are read and shown as binary, the last is named as not read)
- AC-21 (R-5) `packages/core/src/engine/instructions.test.ts` — "is refused for a specification outside the repository, saying to put it inside" (the hint no longer says to shorten it)
- R-2 is kept as it is, by the owner's choice: no answer from a command runner is taken as a change too long to hold, and the files are listed. R-3 is kept by decision. R-4 (one constant for the bytes a character takes) and R-6 (the README) change no behaviour and have no test.

Added after the seventh code review (its R-1 to R-4):

- AC-17 (R-1) `packages/core/src/engine/instructions.test.ts` — "says the review is not written yet without naming where the checkout is" (the gate's message names the document and says there is no such file, and holds no absolute path)
- AC-14 (R-4) `packages/core/src/project/pins.test.ts` — "stops when the template its reviewer is given is changed underneath it" (a run whose only template is its reviewer's stops with E_DRIFT once that template is edited). It covers code already there and passes before any change.
- R-2 (one limit for documents the gates read) changes no behaviour and has no test. R-3 is kept as the owner chose (decision d_mxbvxo1v8819d8).

Added after the eighth code review (its R-1 to R-4):

- AC-5 (R-1) `packages/core/src/loop/runner.test.ts` — "gives a reviewer the list of files, and no text, when the runner gives no answer for the text" (a stand-in runner that answers nothing for the text, so a change asked for whole fails and one with a limit is listed); "gives a reviewer the list of files, and no text, when the runner says more than the limit holds". These cover the two runner branches, which pass before any change.
- AC-5 (R-1) `packages/harness/src/flows.test.ts` — "is not told the change is too long when it may be that git did not give it" (the reviewer is told either may be why)
- AC-24, AC-25 (R-3) `packages/harness/src/flows.test.ts` — "is what the review and audit skills are described by: a fresh session given only the specification and the change"
- AC-4, AC-9 (R-4) `packages/core/src/orchestrator/worktree_change.test.ts` — "gives a new file’s mode, as git does"; "tells apart a new file made executable from the same file as it was" (not run on Windows, where a file has no executable bit); "gives a new empty file as a header alone" now expects git's mode line
- R-2 (the comment) changes no behaviour and has no test.

Added after the ninth code review (its R-1 to R-4):

- AC-17 (R-4) `packages/core/src/engine/instructions.test.ts` — "refuses a review that names the fingerprint only in passing, not on its Instructions line". Every review written in these tests, and in `packages/harness/src/flows.test.ts`'s `reviewed` and `audited`, now carries the line `Instructions: <fingerprint>`, as the reviewer is told to.
- AC-18 (R-2) `packages/core/src/orchestrator/worktree_change.test.ts` — "names, and does not look at, a new file past the most files it looks at" (4,001 new files: the first 4,000 are looked at, the last is named only)
- R-1 (one function for a file's mark) and R-3 (what a comment and the guide say) change no behaviour and have no test.

Added after the tenth code review (its R-1 to R-6):

- AC-9 (R-2) `packages/core/src/orchestrator/worktree_change.test.ts` — "names each version of a tracked file in full, so the text cannot change with how git shortens names"
- AC-1, AC-17 (R-1) `packages/core/src/engine/instructions.test.ts` — "names the same line the gate looks for in the review" (covers wording already there; passes before the change)
- R-5 (the recorded data's type taken from its schema) is checked by the type checker, not a test. R-3, R-4 and R-6 change nothing: see review.md and the decisions.

Added after the eleventh code review (its R-1 and R-2):

- AC-4 (R-2) `packages/core/src/orchestrator/worktree_change.test.ts` — "names a new file that is not valid UTF-8 as binary, and does not show it"
- R-1 (the change is always asked for with a limit) removes the form with none. Every test that asked for the whole change now gives a limit far past what it writes, and handles a change with no text; `packages/core/src/loop/runner.test.ts` no longer checks what the form with no limit gave, since there is no such form. The type checker holds every caller to a limit.

Added after the twelfth code review (its R-1):

- AC-14, AC-15, AC-17 (R-1) `packages/harness/src/flows.test.ts` — "of the review and the audit is told the very line the gate looks for": the rendered review and audit instructions each hold, on a line of its own, the line `instructionsLine` gives for their fingerprint. `reviewed` and `audited` now write that line from `instructionsLine` rather than their own copy. Covers wording already there; passes before the change, and fails if the template's line and the gate's ever differ.

## Integration

- AC-1, AC-8 `apps/mcp/src/instructions_tool.test.ts` — "answers with where the instructions are, their fingerprint, and what to give a session that has not seen the work"
- AC-19 `apps/mcp/src/instructions_tool.test.ts` — "says there is no run where none is live, and writes nothing"
- AC-24 `apps/mcp/src/server.test.ts` — the list of tools a session sees now includes `instructions_issue`
- AC-1, AC-2 `apps/cli/src/cli_instructions.test.ts` — "writes the instructions and says where they are and what to hand over"; AC-19 "says there is no run where none is live"
- AC-12 `apps/cli/src/cli_instructions.test.ts` — "prints the instructions last issued, exactly as they were written"; AC-13 "says so when a run issued none"
- AC-12, R-13 `apps/cli/src/cli_instructions.test.ts` — "prints those of the current run when no run is named"; R-12 "writes the instructions and says where they are and what to hand over" now also checks the shared wording
- AC-6, R-9 `packages/harness/src/flows.test.ts` — "is given the material inside tags marked with the fingerprint, which no file in the change can close"
- AC-10, R-20 `packages/harness/src/flows.test.ts` — "is told nothing of the builder’s own steps"
- AC-5 `packages/harness/src/flows.test.ts` — "is told the commit the work began at, to read each difference from, when the change is too long to hold" (found by the builder after the second review, whose reviewer had to guess the commit)
- AC-24, R-10 `packages/harness/src/flows.test.ts` — "is asked for again by the review skill on a later visit, which never has the builder write the review"
- AC-25, R-11 `packages/harness/src/flows.test.ts` — "of the audit leaves the builder to check every Critical and Important review finding is resolved"
- AC-3, AC-4, AC-6, AC-8, AC-10 `packages/harness/src/flows.test.ts` — "is given the specification and the change, as material to judge, by a session that did not build it" (the generated review template, in a real feature run)
- AC-7 `packages/harness/src/flows.test.ts` — "of the review is told to write review.md with its sections"
- AC-2, AC-3, AC-4, AC-6, AC-7, AC-8 `packages/harness/src/flows.test.ts` — "of the audit is given the same, and told to write audit.md with its sections"
- AC-5 `packages/harness/src/flows.test.ts` — "is given the list of files, and told to read each difference, when the change is too long to hold"
- AC-14, AC-16 `packages/harness/src/flows.test.ts` — "is what the review phase waits for: a review made without the instructions does not pass"
- AC-15, AC-16 `packages/harness/src/flows.test.ts` — "is what the audit phase waits for: an audit made without the instructions does not pass"
- AC-24 `packages/harness/src/flows.test.ts` — "is asked for by the review skill, which hands the instructions over unchanged"
- AC-25 `packages/harness/src/flows.test.ts` — "is asked for by the audit skill, which hands the instructions over unchanged"
- Risk "another flow changes" `packages/harness/src/flows.test.ts` — "belongs to the feature flow alone: the other flows’ reviews and audits are as they were"
- AC-14, AC-15 `packages/harness/src/flows.test.ts` — the existing runs of the feature flow ("takes a feature from idea to shipping approval", "a review that asks for changes sends the work back…", the security and accessibility phases) now start in a git repository and pass review and audit only through issued instructions. Each was changed only in that: the review and audit steps ask for the instructions and name their fingerprint.

## End to end

None: the flow tests drive a real feature run, through the real engine, store and git, from the idea to the audit, which is the only path a person or an agent takes; a harness session adds nothing lilcaddie can check.
