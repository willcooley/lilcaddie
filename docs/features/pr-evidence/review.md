# Gate evidence on the pull request — code review

## Scope

Fourth review. The first gave `changes` (R-1 to R-12), the second `changes`
(R-13 to R-26) and the third `changes` (R-27 to R-30); the work went back
through `tests`, `implement` and the test run each time.

How this review was made, so that nobody takes it for more than it is: the
session that made the third review also made this one. It wrote none of the
feature's code and none of the tests up to the third review, and it read
all of that line by line for the third review, in this same sitting. On the
return to the `tests` phase it then wrote the nine tests for R-27 and R-28
and shortened one comment for R-30. Those nine tests and that comment are
its own work, reviewed here by their author; nobody else has read them. No
code changed after the third review: the two files the new tests guard were
compared byte for byte with copies taken at that review
(`packages/core/src/engine/run_evidence.ts`,
`apps/cli/src/commands/pr.ts`), and nothing but two test files, `tests.md`
and `plan.md` was edited since.

Read: the difference of the working tree from `HEAD` on branch
`run/pr-evidence` (nothing is committed), which is 20 changed files and 9
new ones:

- New: `apps/cli/src/commands/github.ts`, `apps/cli/src/commands/pr.ts`,
  `apps/cli/src/testing/gh.ts`, `packages/core/src/engine/run_evidence.ts`,
  `packages/core/src/project/github.ts`, and the tests
  `apps/cli/src/cli_github.test.ts`, `apps/cli/src/cli_pr.test.ts`,
  `packages/core/src/engine/run_evidence.test.ts`.
- Changed: `apps/cli/src/commands/ci.ts`, `apps/cli/src/command.ts`,
  `apps/cli/src/cli.ts`, `apps/cli/src/json.ts`, `apps/cli/src/cli_ci.test.ts`,
  `packages/core/src/engine/advance.ts`, `context.ts`, `engine.ts`,
  `records.ts`, `residue.ts`, `packages/core/src/index.ts`,
  `packages/core/src/store/ledger.ts`, and the guide in its copies
  (`docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`,
  `site/docs.html`, `README.md`, `docs/ROADMAP.md`, three folder READMEs).

Reviewed against `spec.md` (AC-1 to AC-30), `plan.md` (T-1 to T-81),
`architecture.md`, `tests.md` and `docs/ENGINEERING.md`.

The third review's findings:

- R-27 is fixed: three tests in
  `packages/core/src/engine/run_evidence.test.ts` ("says an approval is
  waited for again in a phase the run was sent back to, though it was
  approved there before"; "says no approval is waited for in a run that was
  aborted while it waited for one"; "says no approval is waited for where
  the loop is no longer as the run pinned it, so what its phase asks for
  cannot be read"). Each was run against `approvalAwaited` with the
  condition it guards taken out, and failed; the code was then restored.
- R-28 is fixed: six tests in `apps/cli/src/cli_pr.test.ts`, for the
  sentence of each of the four lists where it is empty, for a pull request
  where the judged commit is not known, and for the whole document
  `pr evidence --json` prints. Five were run against `pr.ts` with the branch
  each guards taken out, and failed; the one for no waiver was checked by
  reading (`apps/cli/src/commands/pr.ts:86-89`). The code was then restored.
- R-30 is fixed: the comment states the fact and no longer how long the
  test used to take (`packages/core/src/engine/run_evidence.test.ts:807`).
- R-29 was to be left for the owner and is left; it stays in the table.
- R-9 is open and stays in the table. R-12 was to be left and is left.
- R-13 to R-26 were checked as fixed in the third review; the code they
  concern has not changed since.

One thing the new tests showed, which is not this change's and not a
finding: each command a person runs adds an entry to the ledger, so the head
`pr evidence` prints is the head before that command's own entry, and
`lilcaddie ledger verify` run afterwards prints a later one. The comment
says "when this was written", which is true.

The test of 201 approvals (T-81), looked at again: it sets `PATH` to nothing
with `vi.stubEnv`, and the file's `afterEach` calls `vi.unstubAllEnvs()`, so
the `PATH` is back for the next test whether this one passes or throws;
nothing it checks depends on git; its four assertions fail if the limit of
200, the order, or the count of those left out is changed, so it still
proves its part of AC-5. It took 7.5 seconds alone, of the 60 it has, and
passed in the whole suite.

What holds, as read for the third review and unchanged since: no text from
a run reaches an argument of `gh`; `spawnSync` gets a program path and a
list, no shell; every exported call that runs `gh` refuses an agent's
process on its first line, and so does the runner; a comment is lilcaddie's
only where the author is the signed-in login and the text begins with the
marker; `recordPrComment` parses, then writes one event in one
`store.write`, after `putComment` has returned; `ci --status` reads the
commit before judging and sets nothing where `judgeChange` throws;
`ciStatus` gives `success` only where `pass` is true; no owner-approved
decision is changed; no existing test was weakened, skipped or deleted.

## Findings

| ID   | Severity | Where                                                                                           | Problem                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Recommendation                                                                                                                                                                                                          |
| ---- | -------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-9  | Minor    | `docs/features/pr-evidence/architecture.md` Components, File placement, Data flow steps 5 and 7 | Still open from the first review: the architecture says `gh`'s answers are checked "by a zod schema in `github.ts`" of the command line. The schemas are in `packages/core/src/project/github.ts`, because `apps/cli` does not declare `zod`.                                                                                                                                                                                                                                                                             | Say in the architecture where the schemas are and why, in a phase that may edit it; the placement itself is sound.                                                                                                      |
| R-29 | Minor    | `apps/cli/src/cli_github.test.ts:374-380,394,412,428`                                           | Three tests of the runner start a copy of the Node program under the name `gh`. Rule T5 says a test never launches `node` as a stand-in for a shell command, because `node.exe` was measured crashing at startup in 0.2 to 0.9% of launches under load. This is not a shell command, and nothing else can stand in: `resolveProgram` finds only `.exe` and `.com` on Windows (decision D-12), and the first review asked for the real runner to be run (R-2). The reason behind the rule still applies to three launches. | Leave as it is, and say so to the owner: it is theirs to weigh three launches of Node against the one function that starts a program having no test. If one of the three fails with exit code `0xC0000005`, it is this. |

Seen and not a finding: `site/docs.html` also changed its `lilcaddie report`
row. The page is written by its script from the viewer's sections, which
already had those words; the copy in the repository was behind.

Seen and not this change's: the list of the engine's layers in
`packages/core/README.md` has no line for `run_evidence`. It had none for
`residue`, `report`, `attach` or `claims` before this change either, so the
list was already behind; `packages/core/src/engine/README.md`, which this
change does update, is the table of modules.

Seen and not a finding, as `tests.md` says in so many words: what the real
runner does when `gh` runs past its 30 seconds, or prints more than 32 MiB,
has no test. A test of the first would wait 30 seconds, and rule T5 forbids
a test a limit of its own.

Also seen, and not this change's: `hook_server.test.ts`,
`flows_pr_sync.test.ts`, the viewer's `applications.test.ts` and
`live_runs.test.ts`, and `loop/gates.test.ts` have each run past a limit or
failed on a temporary folder when another suite was running on this
machine, and pass alone. In the test run before this review the first whole
run failed on `live_runs.test.ts` ("lists exactly 50 runs when 50 are live,
and leaves none out", past its 60 seconds) and `hook_server.test.ts`; both
files passed alone and the second whole run passed.

Not findings, but unproven by anything in this change, as the guide's status
table says: the real `gh` has never been started, so the form of its
answers, its exit code 4, the words "no pull requests found" and `-f` giving
query parameters with `--method GET` rest on its documentation and on
recorded answers.

## Verdict

approve: no Critical or Important finding is open; R-9 and R-29 are Minor and left, the first because no phase after the architecture may edit it and the second for the owner to weigh.
