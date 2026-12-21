# Gate evidence on the pull request — tests

136 new tests in four files, written before the feature. `gh` is never
started and the network is never used: a stand-in in
`apps/cli/src/testing/gh.ts` answers each call as `gh` would for one pull
request (number 7 of `acme/widgets`) and keeps the comments and statuses it
was sent, so a test reads what GitHub would hold afterwards. The one
secret-shaped value is built in the test from two parts, as
`packages/core/src/engine/waivers.test.ts` builds it.

They fail today because the feature is missing, not from a typo:
`apps/cli/src/cli_github.test.ts` and `apps/cli/src/cli_pr.test.ts` fail
where they import `./commands/github.js` and `./commands/pr.js`, which do not
exist yet; in `apps/cli/src/cli_ci.test.ts` the 15 new tests fail on
`ciStatus is not a function` or on `--status` being an unknown option, and
its 10 existing tests still pass; in
`packages/core/src/engine/run_evidence.test.ts` all 39 fail on
`engine.runEvidence is not a function`, `engine.recordPrComment is not a
function`, or the two missing fields of the `gates.evaluated` payload. The
set-up of every test in that file and in `cli_ci.test.ts` runs to the
action; the set-up the command tests in `cli_pr.test.ts` share was run once
by itself and reaches the `review` phase with the approval recorded.

On the return from the code review (verdict `changes`), seven tests were
added and none changed: five in `apps/cli/src/cli_pr.test.ts` for R-1, of
which three fail until the build puts R-1 right (text cut between the two
halves of a character), and two in `apps/cli/src/cli_github.test.ts` for
R-2, which pass now because the code they run was already right and had no
test. The stand-in `apps/cli/src/testing/gh.ts` now takes the type
`GhAnswer` from `commands/github.ts` (part of R-3). What the real runner
does when `gh` runs past its 30 seconds is still untested: a test would have
to wait that long.

On the second return from the code review (verdict `changes` again, findings
R-13 to R-26), 33 tests were added, counting each row of a table as one, and
no test was renamed, skipped, weakened or deleted. Two things existing tests
share were changed: in `apps/cli/src/cli_github.test.ts` the copy of Node
that stands in for `gh` is now made once for the tests of the runner, not
once for each, and the file allows long tests (R-13); in
`apps/cli/src/cli_pr.test.ts` the evidence every summary test starts from
gained the two counts below, each 0. Eight of the new tests fail until the
build: four in `packages/core/src/engine/run_evidence.test.ts` and three in
`apps/cli/src/cli_pr.test.ts` for R-21 (`waiversLeftOut` and
`approvalsLeftOut` do not exist yet), and one in
`apps/cli/src/cli_ci.test.ts` for R-26. The other 25 pass now, because
the code they run was already right and had no test; each was checked by
reading the line it guards. The stand-in `apps/cli/src/testing/gh.ts` no
longer exports five names nothing imports (part of R-24). R-22, R-23, R-25
and the rest of R-24 change no behaviour a test can see, and have no test.
The second half of R-25 cannot be reached by a test: no value of a run's
evidence stops reading back after redaction.

On a third return, from the build and not from a review (T-81 in `plan.md`,
which the build may not do), one test was changed and none added, renamed,
skipped or deleted: "lists the 200 oldest approvals and says one was left
out, where the run received 201" in
`packages/core/src/engine/run_evidence.test.ts`. It ran past its 60 seconds
when the whole suite ran, and took about 40 seconds by itself. Each of its
201 approvals started git three times to ask how the working tree stood,
about 150 ms an approval on this machine, in a folder that is not a
repository, so git said nothing each time. The test now takes git off the
`PATH` for itself, as other tests here do, so the engine has the same answer
without starting it; and it no longer judges the gates once more before each
approval, which the following `advance` does anyway. It still gives 201
approvals through `approveRun`, one in each of 201 phases, and its Act and
its four assertions are as they were. It takes about 8 seconds by itself.

On a fourth return, from the third code review (verdict `changes`, findings
R-27 to R-30), nine tests were added and none renamed, skipped, weakened or
deleted: three in `packages/core/src/engine/run_evidence.test.ts` for R-27
and six in `apps/cli/src/cli_pr.test.ts` for R-28. All nine pass now,
because the code they run was already right and had no test. Each was seen
to fail first against the code with the line it guards taken out (the three
conditions of `approvalAwaited`; the branches for no gate, no approval and
no phase left, the choice for a judged commit that is not known, and the
`summary` member of the JSON), except the one for no waiver, which was
checked by reading; the code was then put back as it was, byte for byte.
One comment in a test was shortened for R-30, in the test of 201 approvals:
it no longer says how long the test used to take. Nothing was changed for
R-29, which the review leaves to the owner.

Still untested, and said here so that nobody takes it as covered: what the
real runner does when `gh` runs past its 30 seconds or prints more than
32 MiB.

## Unit

`packages/core/src/engine/run_evidence.test.ts` (39), with the real store
and, where a commit is read, a real git repository in a temporary folder:

- AC-27 `packages/core/src/engine/run_evidence.test.ts` — "keeps in the record the commit the working tree was at"; "keeps the commit of each judging, so a later one names the later commit"
- AC-28 `packages/core/src/engine/run_evidence.test.ts` — "keeps that the working tree held no change that was not committed"; "keeps that the working tree held a change that was not committed"
- AC-27, AC-28 `packages/core/src/engine/run_evidence.test.ts` — "keeps the commit and the state of the tree as not known where there is no repository"
- AC-21 `packages/core/src/engine/run_evidence.test.ts` — "is refused where the record holds no run, saying there is no run to report, and nothing is kept"; and which run is reported: "is of the run named", "is of the run being worked on when none is named", "is of the newest run when none is named and none is being worked on", "is refused for a run the record does not hold"
- AC-2 `packages/core/src/engine/run_evidence.test.ts` — "names each gate judged with its last result, passed or failed"; "names a gate that could not be judged as such, with what it said"; "names no gate for a run whose gates were never judged"; "names the gates of every phase judged, each once"
- AC-3 `packages/core/src/engine/run_evidence.test.ts` — "is the commit of the last judging, not a later commit"
- AC-30 `packages/core/src/engine/run_evidence.test.ts` — "says the last judging was of a tree with changes that were not committed"
- AC-29 `packages/core/src/engine/run_evidence.test.ts` — "is not known where the last judging has no commit in the record"; "is not known for a judging recorded before commits were kept"; "is not known for a run whose gates were never judged"
- AC-4 `packages/core/src/engine/run_evidence.test.ts` — "lists a waiver in force that a gate used: what it covers, its reason, who recorded it, who confirmed it"; "does not list a waiver that still awaits a person, and counts it"; "does not list a waiver a person refused after a gate used it, and counts it"; "does not list a waiver in force that no gate of the run used"
- AC-5 `packages/core/src/engine/run_evidence.test.ts` — "names who gave each approval, with its phase and when"; "names no approval for a run that has received none"
- AC-6 `packages/core/src/engine/run_evidence.test.ts` — "says an approval is still waited for, naming the phase"; "says no approval is waited for once it has been given"; "says no approval is waited for in a phase that asks for none"
- AC-7 `packages/core/src/engine/run_evidence.test.ts` — "lists every phase of the loop for a run still in its first"; "leaves out a phase the run has passed"; "lists none for a completed run"; "says the phases are not known where the loop is no longer as the run pinned it"
- AC-8 `packages/core/src/engine/run_evidence.test.ts` — "gives the head of the ledger at that moment, and writes nothing"
- AC-23 `packages/core/src/engine/run_evidence.test.ts` — "keeps one event for the run, naming the pull request with the judged commit"; "keeps a judged commit that is not known as such"; refusals that keep nothing: "is refused with a field it does not know, and nothing is kept", "is refused for a run the record does not hold, and nothing is kept"
- AC-25 `packages/core/src/engine/run_evidence.test.ts` — "leaves the run’s phase, its attempts and its gate results unchanged"; "adds exactly one event to the ledger"

Added for the second review, in the same file:

- AC-5 `packages/core/src/engine/run_evidence.test.ts` — for R-19: "names the key that signed an approval by the name it is enrolled under"; "names a key that signed and is not enrolled by the key’s own id"
- AC-4 `packages/core/src/engine/run_evidence.test.ts` — for R-21, at the limit of 200 and one past it: "lists 200 waivers in force and says none was left out, where the gates used exactly 200"; "lists 200 waivers in force and says one was left out, where the gates used 201"
- AC-5 `packages/core/src/engine/run_evidence.test.ts` — for R-21: "says no approval was left out where it lists every approval of the run"; "lists the 200 oldest approvals and says one was left out, where the run received 201"
- AC-8 `packages/core/src/engine/run_evidence.test.ts` — for R-16: "is refused for a run whose record holds no event, saying what to run next"

Added for the third review, in the same file:

- AC-6 `packages/core/src/engine/run_evidence.test.ts` — for R-27: "says an approval is waited for again in a phase the run was sent back to, though it was approved there before"; "says no approval is waited for in a run that was aborted while it waited for one"; "says no approval is waited for where the loop is no longer as the run pinned it, so what its phase asks for cannot be read"

`apps/cli/src/cli_pr.test.ts`, "the summary" (33), the pure function
`evidenceSummary`:

- AC-2 `apps/cli/src/cli_pr.test.ts` — "names the gate %s of phase %s with its last result, %s" (failed, passed, could not be judged); "gives what a gate that did not pass said, in a block nothing in it can close"; "cuts what a failed gate said to 4,000 characters"
- AC-3 `apps/cli/src/cli_pr.test.ts` — "states the judged commit by its full name"
- AC-29 `apps/cli/src/cli_pr.test.ts` — "says the judged commit is not known where the record has none"
- AC-30 `apps/cli/src/cli_pr.test.ts` — "says the tree held changes that were not committed when it was judged"; "says nothing of uncommitted changes where the tree held none"
- AC-4 `apps/cli/src/cli_pr.test.ts` — "lists a waiver in force: what it covers, its reason, who recorded it, who confirmed it"; "gives the count of the waivers that are not in force"
- AC-5 `apps/cli/src/cli_pr.test.ts` — "names who gave an approval, as a name as given where no key signed it"; "names the key where a key signed the approval"
- AC-6 `apps/cli/src/cli_pr.test.ts` — "says an approval has not been given where one is still waited for, naming the phase"; "does not say an approval has not been given where none is waited for"
- AC-7 `apps/cli/src/cli_pr.test.ts` — "lists each phase the run has not passed"; "says the phases are not known where they can no longer be read"
- AC-8 `apps/cli/src/cli_pr.test.ts` — "gives the head hash of the ledger with its sequence number"
- AC-15 `apps/cli/src/cli_pr.test.ts` — "says the evidence is for an earlier commit, naming both, where the head commit is not the judged commit"; "does not say so where the head commit is the judged commit"
- AC-18 `apps/cli/src/cli_pr.test.ts` — "replaces a value with the shape of a secret by a marker, wherever it is" (a gate's message, what a waiver covers, its reason, an approver's name, a phase's name)
- AC-22 `apps/cli/src/cli_pr.test.ts` — "leaves no entry out of a summary that fits"; "shortens its list of gates to keep to 60,000 characters, stating how many were left out"; "shortens each list that is too long, stating for each how many entries were left out"
- AC-9 `apps/cli/src/cli_pr.test.ts` — "begins with the line that marks it as lilcaddie’s comment"
- AC-1, AC-22 `apps/cli/src/cli_pr.test.ts` — added for review finding R-1: "holds no half of a character where a name of two-unit characters %s is cut" (from its first unit, from its second unit); "holds no half of a character where what a gate said, in two-unit characters %s, is cut" (the same two); "keeps to 60,000 characters where what the gates said is in two-unit characters"

- AC-4, AC-5, AC-22 `apps/cli/src/cli_pr.test.ts` — added for review finding R-21: "says how many waivers in force the record held beyond those it was given to list"; "says how many approvals the record held beyond those it was given to list"; "adds the waivers it shortened away to those it was not given, in one count"

- AC-2, AC-4, AC-5, AC-7 `apps/cli/src/cli_pr.test.ts` — added for review finding R-28, each list where it is empty: "says no gate has been judged where the run has none, with no table of gates"; "says nothing was set aside under a waiver in force where the gates used none"; "says the run has received no approval where it has none"; "says the run has passed every phase where none is left, as for a completed run"
- AC-15, AC-29 `apps/cli/src/cli_pr.test.ts` — added for review finding R-28: "says it is not known whether the evidence is of the head commit, and not that it is for an earlier one, where the judged commit is not known"

`apps/cli/src/cli_github.test.ts` (50), the calls of `github.ts` against the
stand-in:

- AC-1 `apps/cli/src/cli_github.test.ts` — "posts one comment holding the summary where the pull request carries none of its own"; "sends the text as JSON on standard input, never as an argument"; "gives the open pull request’s number, its address and its head commit"; "asks `gh pr view` for exactly the fields it reads, and changes nothing"
- AC-9 `apps/cli/src/cli_github.test.ts` — "replaces the text of its own comment with the new summary"; "does not overwrite a comment that begins with the marker but is another account’s"; "does not overwrite a comment of its account that does not begin with the marker"; "finds its own comment past the first page of comments"
- AC-10 `apps/cli/src/cli_github.test.ts` — "leaves exactly one comment of its own after posting three times"; "replaces the oldest of its own comments and gives the count of the further ones"; the limit of 1,000 comments read, at it and past it: "finds its own comment as the last of 1,000, the most it reads", "posts a new comment where 999 comments hold none of its own", "refuses to post where 1,000 comments hold none of its own, since more may follow, and sends nothing"
- AC-11 `apps/cli/src/cli_github.test.ts` — "sets one status on the commit given, under the name lilcaddie/gates"; "sends the status as JSON on standard input, never as an argument"; "sets the state %s as it is given" (failure, error); "refuses %s for the commit, and sends nothing" (a short name, a name one character short, a branch name, a name with a path after it)
- AC-19 `apps/cli/src/cli_github.test.ts` — "gives none where the branch has no pull request"; "gives none where the pull request is %s, not open" (CLOSED, MERGED)
- AC-20 `apps/cli/src/cli_github.test.ts` — "refuses an answer that %s" (is not JSON; a number that is not a positive whole number; an address that is not https; a head commit that is not a full commit name; names no state); "says the person is not signed in when gh exits with code 4, and how to sign in"; "says so when gh ran past its time limit"; "says what gh printed when GitHub refuses the request"; "takes a secret out of what gh printed before saying it"; "cuts what gh printed to length"; "says where to get gh when it is not installed"; "refuses a list of comments it cannot read, and sends nothing"; "says what failed when GitHub refuses the status"
- AC-26 `apps/cli/src/cli_github.test.ts` — "is refused when it asks to %s, and gh is never started" (find the pull request, post the comment, set the status)

- AC-20 `apps/cli/src/cli_github.test.ts` — added for review finding R-16: "keeps what made an answer that is not JSON unreadable as the cause of its refusal"; "keeps which field was wrong as the cause of refusing an answer that is JSON of another shape"
- AC-26 `apps/cli/src/cli_github.test.ts` — added for review finding R-15: "is refused by the runner before gh is looked for, so it is not told to install it"
- AC-1, AC-10 `apps/cli/src/cli_github.test.ts` — added for review finding R-20: "refuses %s for the pull request’s number, and sends nothing" (zero, a negative number, a number that is not whole); "refuses a comment that %s, which a later post could not find again, and sends nothing" (holds no marker, holds the marker after its first line)
- AC-11 `apps/cli/src/cli_github.test.ts` — added for review finding R-20, at the limit of 140 and one past it: "sets a status whose description is 140 characters, the most GitHub keeps"; "refuses a description of 141 characters, and sends nothing"

`apps/cli/src/cli_ci.test.ts`, "the status of a CI judging" (13), the pure
function `ciStatus`:

- AC-12 `apps/cli/src/cli_ci.test.ts` — "is success for a judging in which every gate passed"; "is error, never success, for a judging that did not pass though no gate judged failed"
- AC-13 `apps/cli/src/cli_ci.test.ts` — "is failure for a judging in which a gate failed"; "is failure where one gate failed and another could not be judged"
- AC-14 `apps/cli/src/cli_ci.test.ts` — "is error where a gate could not be judged and none failed"; "is error for a change that alters what would judge it"
- AC-11 `apps/cli/src/cli_ci.test.ts` — "describes itself in at most 140 characters, whatever the loop is called"
- AC-12, AC-13, AC-14 `apps/cli/src/cli_ci.test.ts` — added for review finding R-14: "says in its description that %s" (every gate passed, two gates failed, a gate could not be judged, the change alters what would judge it), each compared with its whole text
- AC-18 `apps/cli/src/cli_ci.test.ts` — added for review findings R-14 and R-26: "replaces a loop name with the shape of a secret by a marker in its description"; "leaves no part of a secret-shaped loop name that is longer than the 60 characters it keeps of a name"

## Integration

The commands, run in-process with `runCli` in a real project with a real
record, the stand-in given as the `gh` member of `CliIo`:

- AC-17 `apps/cli/src/cli_pr.test.ts` — "prints the summary and sends nothing to GitHub when posting is not asked for"
- AC-1 `apps/cli/src/cli_pr.test.ts` — "posts one comment holding the summary on the open pull request of the branch"; "is listed with its usage"; "prints the summary as JSON of its own kind"
- AC-23 `apps/cli/src/cli_pr.test.ts` — "keeps in the run’s record that evidence was posted, naming the pull request with the judged commit"
- AC-9, AC-10 `apps/cli/src/cli_pr.test.ts` — "replaces the text of its comment when evidence is posted again, leaving exactly one"
- AC-15 `apps/cli/src/cli_pr.test.ts` — "says the evidence is for an earlier commit where the pull request has moved on"
- AC-16 `apps/cli/src/cli_pr.test.ts` — "sets no status on any commit when the comment is posted"
- AC-25 `apps/cli/src/cli_pr.test.ts` — "leaves the run’s phase, its attempts and its gate results unchanged"
- AC-19 `apps/cli/src/cli_pr.test.ts` — "posts nothing, says no open pull request was found and exits 1 where the pull request is %s" (none, CLOSED)
- AC-20, AC-24 `apps/cli/src/cli_pr.test.ts` — "says what failed and what to do, exits 1 and keeps nothing where GitHub refuses the comment"; "says how to sign in, exits 1 and keeps nothing where gh is not signed in"
- AC-21 `apps/cli/src/cli_pr.test.ts` — "posts nothing, says there is no run to report and exits 1 where the record holds no run" (with and without `--post`); "posts nothing for a run the record does not hold, naming it"
- AC-26 `apps/cli/src/cli_pr.test.ts` — "refuses an agent’s process that asks for the comment, saying a person or a CI job must ask, and sends nothing"
- AC-11, AC-12 `apps/cli/src/cli_ci.test.ts` — "sets one status, success, under the name lilcaddie/gates on the commit the job judged"; "is named in the command’s usage"
- AC-13 `apps/cli/src/cli_ci.test.ts` — "sets the status to failure when a gate fails, and still exits 2"
- AC-14 `apps/cli/src/cli_ci.test.ts` — "sets the status to error for a change that could not be judged"; "sets no status for a judging that could not start"
- AC-17 `apps/cli/src/cli_ci.test.ts` — "sends nothing to GitHub when a status is not asked for"
- AC-26 `apps/cli/src/cli_ci.test.ts` — "refuses an agent’s process that asks for a status, and sends nothing"
- AC-20 `apps/cli/src/cli_ci.test.ts` — "prints the verdict, then says what failed and exits 1 where GitHub refuses the status, though every gate passed"

Added for the second review, the commands run the same way:

- AC-10 `apps/cli/src/cli_pr.test.ts` — for R-18: "warns how many further comments of its own the pull request carries, and replaces the oldest"; "warns of nothing where the pull request carries one comment of its own"
- AC-1, AC-23 `apps/cli/src/cli_pr.test.ts` — for R-18: "answers a post asked for as JSON with the pull request, the comment and the summary it sent"
- AC-20 `apps/cli/src/cli_pr.test.ts` — for R-17: "says the comment is on the pull request, with its address and why it was not recorded, and exits 1 where recording fails after posting". The test's clock is broken once the comment has been sent, which stands in for a record that cannot be written
- AC-11 `apps/cli/src/cli_ci.test.ts` — for R-20: "refuses to set a status in a checkout with no commit, runs nothing and sends nothing"

Added for the third review, the command run the same way:

- AC-17 `apps/cli/src/cli_pr.test.ts` — for R-28: "answers as JSON, when posting is not asked for, with the run, no pull request, no comment and the summary it prints"

The real `ghRunner`, added for review finding R-2. A copy of Node is put on
a `PATH` made for the test under the name `gh`, where it runs a script that
prints what it was given, so the one function that starts a program is run
as it is, with no network:

- AC-1, AC-11 `apps/cli/src/cli_github.test.ts` — "gives the program each argument whole, with no shell reading it, and the request body on standard input"
- AC-20 `apps/cli/src/cli_github.test.ts` — "gives back the exit code and what the program printed when it fails"
- AC-26 `apps/cli/src/cli_github.test.ts` — added for review finding R-15: "starts the program when a person asks, which the next test is compared with"; "refuses an agent’s process and does not start the program"

## End to end

None: nothing here may call GitHub, and the integration tests run the two commands as a person and a CI job run them, up to the one program that is stood in for. A trial against a real pull request on a throwaway repository is a person's to run after the build (plan T-58).

## What the tests fix for the build

The plan and the architecture describe these in words; the tests give them
names, and the build must use the same ones.

- `Engine.runEvidence(runId?)` returns a `RunEvidence`, exported from
  `@lilcaddie/core`: `run` (`id`, `loop`, `status`, `phase`); `judged`
  (`head`, `dirty`, each null when not known); `gates`, each `phase`, `gate`,
  `result` (`'passed'`, `'failed'` or `'could not be judged'`) and `message`;
  `waivers`, each `id`, `gate`, `covers`, `reason`, `by`, `confirmedBy`, all
  plain strings; `waiversNotInForce`, a count; `approvals`, each `phase`,
  `by`, `at`, `key` (null when no key signed it); `approvalAwaited`, the
  phase or null; `phasesNotPassed`, a list or null; `ledger` (`seq`, `hash`).
  Since the second review (R-21) also `waiversLeftOut` and
  `approvalsLeftOut`: how many waivers in force that the last judgings used,
  and how many approvals of the run, are not in the lists because a list
  holds 200 at most; 0 where the list is whole. The summary says "N more
  waiver(s) were left out" and "N more approval(s) were left out", N being
  those plus the entries it shortened away itself.
- `Engine.recordPrComment(runId, posted)` takes `pullRequest` (the number),
  `url`, `commentId`, `replaced`, `judgedCommit` (null when not known),
  `headCommit` and `ledgerHead`, and refuses any other field with
  `E_INVALID_INPUT`. The `gates.evaluated` payload gains `head` and `dirty`.
- The `gh` member of `CliIo`, and the first argument of every call in
  `github.ts`, is a function `(args, input?)` that returns `code` (null when
  the program did not exit), `stdout`, `stderr` and `timedOut`. The calls are
  synchronous. `ghRunner(cwd)` gives the real one.
- `openPullRequest(run)` returns `number`, `url` and `headCommit`, or null.
  `putComment(run, number, body)` returns `id`, `url`, `replaced` and
  `extra`, the count of further comments of its own.
  `putStatus(run, commit, {state, description})`. An answer that cannot be
  read, a refusal by GitHub and a timeout are `E_FETCH`; a commit that is
  not a full commit name is `E_INVALID_INPUT`; `gh` not installed is
  `E_NOT_FOUND`, with `https://cli.github.com` in its hint; an agent's
  process is `E_HUMAN_ONLY`, saying "a person or a CI job".
- "No pull request" is read from the words `no pull requests found` that
  `gh pr view` prints with exit code 1 (plan audit F-2).
- `evidenceSummary(evidence, pullRequest)` takes null where there is no
  pull request. It writes commit names in full. The words the tests look
  for: "judged commit … not known", "uncommitted" or "not committed",
  "not in force", "name as given", "signed with key", "has not been given",
  "phases … not known", "earlier commit", "left out"; a gate's row holds the
  gate and the phase each in a code span, then the result.
- `ciStatus(verdict)` returns `state` and `description`, and gives `error`,
  not `success`, to a verdict that did not pass without a failed gate (plan
  audit F-5).
- `lilcaddie pr evidence --json` prints the schema `lilcaddie.pr-evidence/1`.
  The usage line of `ci` ends `[--summary <file>] [--status]`.

One thing the plan does not settle, met while writing the stand-in:
`apps/cli` does not declare `zod` (its commands parse with schemas that
`@lilcaddie/core` exports), and T-22 to T-25 parse `gh`'s answers "with a
zod schema" in `apps/cli/src/commands/github.ts`. Declaring `zod` for
`apps/cli` from the workspace catalog is a change to a package's
dependencies, which the owner is asked about first; the other way is for
`@lilcaddie/core` to export the schemas. The tests hold either way.

Two tests outside these fail in this checkout for reasons that are not this
feature's: `packages/viewer/src/docs/docs.test.ts` "is the committed
site/docs.html" fails on the commit this branch was cut from (T-60
regenerates that file), and `packages/harness/src/hook_server.test.ts`
"sends the commands a stop hook runs to the caller’s runner" ran past its
time limit in the whole-suite run and passes when run alone.
