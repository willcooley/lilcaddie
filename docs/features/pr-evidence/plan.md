# Gate evidence on the pull request — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-2 to AC-8 read what the investigation found under "Where a run's facts are"; AC-27 to AC-30 rest on the state `judge` already reads before the gates run (`packages/core/src/engine/advance.ts:138`); AC-11 to AC-14 sit on the verdict `judgeChange` returns (`packages/core/src/project/ci.ts:138`); AC-26 follows the refusal `judgeChange` already makes (`packages/core/src/project/ci.ts:146`). One conflict, already settled by the owner: the investigation lists "who may ask" as open, citing a line of the spec that has since been reworded; the spec as it stands (its Assumptions, decided 2026-12-18) refuses an agent's process, which is what the code does today.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. A secret in the comment: AC-18, T-35. The text on a command line: T-24. A second comment, or another person's comment overwritten: AC-9, AC-10, T-23, T-24. An agent posting: AC-26, T-21. The status on a commit the pull request does not show: T-56. `gh` missing or not signed in: AC-20, T-19, T-20. GitHub's limits: AC-22, T-36, T-46. The cost of recording the commit: T-2, which makes no new call to git. A reader rejecting the new fields: T-1 adds fields only. The guide's copies drifting: T-51 to T-62. The sandbox: T-57. A name nothing checked: T-31. Never run on a real pull request: T-58. No conflicts.
- research.md against investigation.md: the recommended option, OPT-1 through `gh api`, fits the conventions found: a program found with `resolveProgram` and run without a shell, a timeout, bounded output, answers parsed with zod. One correction, written in impact.md: there is no shared helper that runs a program, and none passes standard input today; the new module calls `spawnSync` itself with its `input` option, as `packages/viewer/src/worktrunk.ts:70` calls it for its own program. OPT-2, OPT-3 and OPT-4 are left for the architecture phase to answer. No conflicts.
- Names: the documents use "the summary", "the judged commit" and "the head commit" as the spec defines them. The plan adds three names and uses them throughout: the command `lilcaddie pr evidence`, the flag `--status` on `lilcaddie ci`, the event kind `pr.commented`.
- R-2 (code review): no change to the code. Two tests were added on the return to the `tests` phase that run the real `ghRunner` against a stand-in program on a `PATH` of the test's own (`apps/cli/src/cli_github.test.ts`, "the runner that starts gh").
- R-3 (code review), its second half: dealt with on the return to the `tests` phase, where `apps/cli/src/testing/gh.ts` now takes `GhAnswer` from `commands/github.ts`. Its first half is T-65.
- R-5 (code review): Minor; the owner asked for it to be fixed with the others: T-72.
- R-6 (code review): Minor; the owner asked for it to be fixed with the others: T-70.
- R-7 (code review): Minor; the owner asked for it to be fixed with the others: T-67 and T-71.
- R-8 (code review): Minor; the owner asked for it to be fixed with the others: T-68.
- R-9 (code review): left. Minor, and the build may not edit `architecture.md`. The schemas of `gh`'s answers are in `packages/core/src/project/github.ts`, which U-3 owns since the owner's answer after the review.
- R-10 (code review): Minor; the owner asked for it to be fixed with the others: T-73.
- R-11 (code review): Minor; the owner asked for it to be fixed with the others: T-69.
- R-12 (code review): left, as the review recommends: a run is stopped at 150 judgings, far below 5,000 results.
- R-13 (second code review): no change to the code. Dealt with on the second return to the `tests` phase: `apps/cli/src/cli_github.test.ts` copies the program that stands in for `gh` once for the tests of the runner, and allows long tests.
- R-14 (second code review): no change to the code. Tests added in `apps/cli/src/cli_ci.test.ts` that compare each status description with its whole text, and one with a secret-shaped loop name.
- R-15 (second code review): no change to the code. Tests added in `apps/cli/src/cli_github.test.ts` that the runner refuses an agent's process before `gh` is looked for, and does not start it.
- R-16 (second code review): no change to the code. Tests added for the cause of an answer that cannot be read (`apps/cli/src/cli_github.test.ts`) and for the hint of a run with no event in the ledger (`packages/core/src/engine/run_evidence.test.ts`).
- R-17 (second code review): no change to the code. A test added in `apps/cli/src/cli_pr.test.ts` in which the comment is posted and recording it fails.
- R-18 (second code review): no change to the code. Tests added in `apps/cli/src/cli_pr.test.ts` for the warning of further comments and for `--post --json`.
- R-19 (second code review): no change to the code. Tests added in `packages/core/src/engine/run_evidence.test.ts` with an approval a key signed, enrolled and not.
- R-20 (second code review): no change to the code. Tests added for the four refusals, in `apps/cli/src/cli_github.test.ts` and `apps/cli/src/cli_ci.test.ts`.
- R-21 (second code review): T-74 and T-77. Tests added first, which fail until those are built.
- R-22 (second code review): T-75.
- R-23 (second code review): T-78.
- R-24 (second code review): T-76 for `PostedComment`. The five names of the stand-in `apps/cli/src/testing/gh.ts` were dealt with on the second return to the `tests` phase, where they are no longer exported.
- R-25 (second code review): Minor; fixed with the others, as the owner asked of the first review's Minor findings: T-79.
- R-26 (second code review): Minor; fixed with the others for the same reason: T-80. A test added first, which fails until it is built.
- R-27 (third code review): no change to the code. Three tests added in `packages/core/src/engine/run_evidence.test.ts` on the return to the `tests` phase from the third review, one for each condition of an approval still waited for: a phase the run was sent back to, a run that was aborted, a loop that is no longer as the run pinned it.
- R-28 (third code review): no change to the code. Six tests added in `apps/cli/src/cli_pr.test.ts`: the sentence for each of the four lists where it is empty, the line for a pull request where the judged commit is not known, and the whole document `pr evidence --json` prints.
- R-29 (third code review): left, as the review recommends. Minor, and the owner's to weigh: three tests of the runner start a copy of Node under the name `gh`, since nothing else can stand in for a program on Windows.
- R-30 (third code review): Minor; dealt with on the same return to the `tests` phase, where the comment of the test of 201 approvals no longer says how long the test used to take.
- Unknowns carried forward: the exact words `gh` prints when not signed in or lacking a permission (the plan decides by exit code and by parsing, T-20); GitHub's limits for a comment and a status description (the plan keeps to 60,000 and 140 characters); whether a test ties `docs/GUIDE.md` to the viewer's sections (both are planned, T-51 and T-59); nothing has been run against a real pull request (T-58 says so in the guide). None blocks a criterion.

## Approach

The work goes from the record outwards. U-1 makes the record keep what is missing: the commit and the state of the tree at each judging, and an event for a posted comment. U-2 reads one run's facts out of the record into one value, and depends on U-1 for the two schemas. U-3 talks to GitHub through `gh`, in the command line's own folder because only commands use it, and knows nothing of runs, so it depends on nothing and can be built at the same time as U-1 and U-2. U-4 is the command line: it writes the summary from U-2's value, posts through U-3, and records through U-2, so it waits for both. U-5 is the guide in every copy and comes last, because the guide's command table is held to the commands the command line lists (`apps/cli/src/docs.test.ts:31`) and `site/docs.html` is generated from the viewer's sections. Until U-5 is done that test fails, so `pnpm verify` is expected to pass only after all five.

## Work units

### U-1 What the record keeps

Files: `packages/core/src/store/ledger.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/engine/records.ts`
Depends on: none

- [x] T-1 [AC-27] [AC-28] Add `judgedTreeSchema`, a `z.object` with `head` (a commit name or null) plus `dirty` (a boolean or null), its type derived from it (`packages/core/src/engine/context.ts`)
- [x] T-2 [AC-27] Give `recordGateResults` the `WorktreeState` that `judge` already returns, writing its `head` into the `gates.evaluated` payload; its callers are `checkGates` plus the two writes in `advanceRun`, all in this file (`packages/core/src/engine/advance.ts`)
- [x] T-3 [AC-28] Write `dirty` into the same payload: true when the state names a changed file, false when it names none, null when git could not say (`packages/core/src/engine/advance.ts`)
- [x] T-4 [AC-23] Add the kind `pr.commented` to `EVENT_KINDS` (`packages/core/src/store/ledger.ts`)
- [x] T-5 [AC-23] Add `prCommentedSchema`, a `z.strictObject` naming the pull request's number, its address, the comment's id, whether it replaced one, the judged commit, the head commit, the ledger head quoted; its type derived from it (`packages/core/src/engine/context.ts`)
- [x] T-6 [AC-23] [AC-25] Add `recordPrComment(ctx, runId, posted)`: `parseInput` with `prCommentedSchema`, then one `emit` of `pr.commented` for that run inside one `store.write`, changing no row of any table (`packages/core/src/engine/records.ts`)
- [x] T-65 [R-3] Export the one schema of an `https` address of at most 2,000 characters, for `prCommentedSchema` here and for the schemas of `gh`'s answers, so the rule is written once (`packages/core/src/engine/context.ts`)

### U-2 A run's evidence, read from the record

Files: `packages/core/src/engine/run_evidence.ts`, `packages/core/src/engine/residue.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/engine/README.md`
Depends on: U-1

- [x] T-7 [AC-21] Add `runEvidence(ctx, runId?)` returning a `RunEvidence`: the run named, else the cursor's run through `currentRun`, else the newest run `listRuns` gives; with no run it throws `E_NOT_FOUND` saying there is no run to report (`packages/core/src/engine/run_evidence.ts`)
- [x] T-8 [AC-2] Fill its gates from `gateHistory`: the last row of each phase with gate, worded as passed, failed or could not be judged from `pass` with `evaluated`, keeping the message of one that did not pass (`packages/core/src/engine/run_evidence.ts`)
- [x] T-9 [AC-3] [AC-29] [AC-30] Fill its judged commit from the run's last `gates.evaluated` event, parsed with `judgedTreeSchema`; an event without the fields gives null for each (`packages/core/src/engine/run_evidence.ts`)
- [x] T-10 [AC-4] Export `waiverIdsIn(evidence)`, the parse `waiversUsed` does today, with `waiversUsed` calling it (`packages/core/src/engine/residue.ts`)
- [x] T-11 [AC-4] Fill its waivers from the ids `waiverIdsIn` finds in those last rows: for each one in force, what `waiverTarget` says it covers, its reason, `by`, `settledBy`; at most 200, with the count of those not in force (`packages/core/src/engine/run_evidence.ts`)
- [x] T-12 [AC-5] Fill its approvals from the run's rows in `approvals`, oldest first, at most 200: phase, `by`, the time, plus the signing key's name where the `approval.granted` event at that row's `eventSeq` carries a signature (`packages/core/src/engine/run_evidence.ts`)
- [x] T-13 [AC-6] Mark an approval as waited for when the run is live, its current phase has an `approval` gate, with no `approvals` row for that phase after `phaseEntry` (`packages/core/src/engine/run_evidence.ts`)
- [x] T-14 [AC-7] Fill its phases not passed: every phase of the loop from the run's `phaseIndex` on while the run is not completed, none for a completed run, null when the loop's hash is no longer the run's `loopHash` (`packages/core/src/engine/run_evidence.ts`)
- [x] T-15 [AC-8] Fill its ledger head from `ledgerTip` (`packages/core/src/engine/run_evidence.ts`)
- [x] T-16 [AC-1] Add `Engine.runEvidence(runId?)`, one line calling `runEvidence` (`packages/core/src/engine/engine.ts`)
- [x] T-17 [AC-23] Add `Engine.recordPrComment(runId, posted)`, one line calling `recordPrComment` (`packages/core/src/engine/engine.ts`)
- [x] T-18 [AC-1] Add a row for `run_evidence.ts` to the engine folder's table of modules (`packages/core/src/engine/README.md`)
- [x] T-64 [R-4] Stop exporting `MAX_EVIDENCE_WAIVERS`, `MAX_EVIDENCE_APPROVALS`, `JUDGED_RESULTS` and `JudgedResult`, which no other file imports (`packages/core/src/engine/run_evidence.ts`)
- [x] T-67 [R-7] Give the error for a run with no event in the ledger a hint saying what to do next (`packages/core/src/engine/run_evidence.ts`)
- [x] T-68 [R-8] Say in one line, in each of the three `catch` blocks that read stored text as not known, why ignoring the error is safe (`packages/core/src/engine/run_evidence.ts`, `packages/core/src/engine/residue.ts`)
- [x] T-69 [R-11] Rename the function that reads the judged tree from the record to `lastJudgedTree` (`packages/core/src/engine/run_evidence.ts`)
- [x] T-74 [R-21] Give in a `RunEvidence` how many waivers in force and how many approvals are not in its lists because a list holds 200 at most, as `waiversLeftOut` and `approvalsLeftOut`, each 0 where the list is whole (`packages/core/src/engine/run_evidence.ts`)
- [x] T-75 [R-22] Ask about waiver ids in the groups `chunks` of the code map gives, and delete `inBatches` with its limit (`packages/core/src/engine/run_evidence.ts`)
- [x] T-81 [AC-5] Make the test of 201 approvals cheap enough to finish inside its time limit when the whole suite runs. It is a change to a test, which the build phase may not make; the owner chose on 2026-12-18 to let the build's gate fail so that the loop returns to the tests phase, where it is done. Done there, not by the build: the test takes git off the `PATH` for itself and judges the gates once a round, and takes about 8 seconds by itself where it took about 40 (`packages/core/src/engine/run_evidence.test.ts`)

### U-3 GitHub, through `gh`

Files: `apps/cli/src/commands/github.ts`, `packages/core/src/project/github.ts`, `packages/core/src/project/README.md`
Depends on: none

- [x] T-19 [AC-20] Add `ghRunner(cwd)`: finds `gh` with `resolveProgram`, runs it by `spawnSync` with its arguments as a list, no shell, the request body as `input`, `childEnv()` with prompts off, a 30 second timeout, output bounded at 32 MiB; when `gh` is not found it throws `E_NOT_FOUND` with where to get it (`apps/cli/src/commands/github.ts`)
- [x] T-20 [AC-20] Add the one place that words a failed call: exit code 4 is "not signed in" with `gh auth login` or `GH_TOKEN` as the hint, a timeout says so, anything else is `E_FETCH` with what `gh` printed passed through `withoutSecrets` then `truncate` (`apps/cli/src/commands/github.ts`)
- [x] T-21 [AC-26] Refuse at the start of every exported call that runs `gh`: when `agentEnvMarker()` names a variable, throw `E_HUMAN_ONLY` saying a person or a CI job must ask, before the runner is called (`apps/cli/src/commands/github.ts`)
- [x] T-22 [AC-19] [AC-15] Add `openPullRequest(run)`: `gh pr view --json number,url,state,headRefOid`, parsed with a zod schema; null when `gh` reports no pull request for the branch or its state is not `OPEN` (`apps/cli/src/commands/github.ts`)
- [x] T-23 [AC-10] Add `ownComment(run, number)`: the signed-in login from `gh api user`, then the pull request's comments 100 a page for at most 10 pages, each page parsed with a zod schema; the oldest comment that begins with the marker `<!-- lilcaddie:gate-evidence -->` whose author is that login, else null; it gives too the count of further comments of its own; refuse to go on when 10 full pages held none (`apps/cli/src/commands/github.ts`)
- [x] T-24 [AC-1] [AC-9] Add `putComment(run, number, body)`: `PATCH repos/{owner}/{repo}/issues/comments/<id>` when `ownComment` found one, else `POST repos/{owner}/{repo}/issues/<number>/comments`, the body sent as JSON by `--input -` on standard input, never as an argument; the answer parsed for the comment's id with its address (`apps/cli/src/commands/github.ts`)
- [x] T-25 [AC-11] Add `putStatus(run, commit, status)`: `POST repos/{owner}/{repo}/statuses/<commit>` with the fixed context `lilcaddie/gates`, sent as JSON by `--input -`; the commit must match a full commit name before anything is sent (`apps/cli/src/commands/github.ts`)
- [x] T-66 [R-3] [R-4] Take the address schema from `context.ts` in place of the second writing of it, and delete the types `GhPullRequest`, `GhUser`, `GhCommentsPage` and `GhComment` with the export of `COMMIT_STATUS_STATES`, which nothing imports (`packages/core/src/project/github.ts`)
- [x] T-70 [R-6] Refuse an agent's process in the runner `ghRunner` gives too, before `gh` is looked for or started (`apps/cli/src/commands/github.ts`)
- [x] T-71 [R-7] Keep the schema's error as the cause when an answer of `gh` does not parse (`apps/cli/src/commands/github.ts`)
- [x] T-76 [R-24] Stop exporting `PostedComment`, which no other file imports (`apps/cli/src/commands/github.ts`)

### U-4 The command line

Files: `apps/cli/src/commands/pr.ts`, `apps/cli/src/commands/ci.ts`, `apps/cli/src/command.ts`, `apps/cli/src/cli.ts`, `apps/cli/src/json.ts`, `apps/cli/src/commands/README.md`, `packages/core/src/index.ts`
Depends on: U-2, U-3

- [x] T-26 [AC-1] Export `./engine/run_evidence.js` from the package's entry file (`packages/core/src/index.ts`)
- [x] T-27 [AC-2] Export `span` with `fenced` from the `ci` command's file, unchanged, for the summary to use (`apps/cli/src/commands/ci.ts`)
- [x] T-28 [AC-2] Add `evidenceSummary(evidence, pullRequest)`, a pure function returning Markdown that begins with the marker line, then a table of the gates by phase with each one's last result, using `span` (`apps/cli/src/commands/pr.ts`)
- [x] T-29 [AC-3] [AC-29] [AC-30] Write the judged commit in the summary: its name; "not known" when the record has none; a line saying the tree held uncommitted changes when `dirty` is true (`apps/cli/src/commands/pr.ts`)
- [x] T-30 [AC-4] Write the waivers in force: what each covers, its reason, who recorded it, who confirmed it, then the count of those not in force (`apps/cli/src/commands/pr.ts`)
- [x] T-31 [AC-5] [AC-6] Write the approvals: who gave each, "signed with key" only where a key is named, "name as given" otherwise; a line saying an approval has not been given when one is waited for (`apps/cli/src/commands/pr.ts`)
- [x] T-32 [AC-7] Write the phases the run has not passed, or that they are not known (`apps/cli/src/commands/pr.ts`)
- [x] T-33 [AC-8] Write the ledger's head hash with its sequence number (`apps/cli/src/commands/pr.ts`)
- [x] T-34 [AC-15] Write, when a pull request is given whose head commit is not the judged commit, that the evidence is for an earlier commit, naming both (`apps/cli/src/commands/pr.ts`)
- [x] T-35 [AC-18] Pass the whole `RunEvidence` through `valueWithoutSecrets` as the first step of `evidenceSummary`, so no value reaches the text unredacted (`apps/cli/src/commands/pr.ts`)
- [x] T-36 [AC-22] Keep the summary to 60,000 characters: write it, then halve the rows kept of its longest list until it fits, stating for each list how many entries were left out; a failed gate's message is cut with `truncate` to 4,000 first (`apps/cli/src/commands/pr.ts`)
- [x] T-37 [AC-20] Add an optional `gh` member to `CliIo`, the runner a test supplies in place of `ghRunner` (`apps/cli/src/command.ts`)
- [x] T-38 [AC-17] [AC-21] Add the command `pr evidence [--run <run-id>] [--post]`, `needs: 'project'`, `json: true`: without `--post` it prints the summary of the run, starting no program (`apps/cli/src/commands/pr.ts`)
- [x] T-39 [AC-1] [AC-16] With `--post`: `openPullRequest`, then `evidenceSummary` with that pull request, then `putComment`; it never calls `putStatus` (`apps/cli/src/commands/pr.ts`)
- [x] T-40 [AC-19] With `--post` where `openPullRequest` gives null: say no open pull request was found for this branch, post nothing, return `EXIT_ERROR` (`apps/cli/src/commands/pr.ts`)
- [x] T-41 [AC-23] [AC-24] [AC-25] Call `engine.recordPrComment` only after `putComment` has returned, so a failed send leaves no event; nothing else of the run is written (`apps/cli/src/commands/pr.ts`)
- [x] T-42 [AC-10] With `--post`, when `putComment` reports further comments of its own on the pull request, print one warning line giving their count, so a person deletes them (`apps/cli/src/commands/pr.ts`)
- [x] T-43 [AC-1] Add `'pr-evidence'` to `JSON_KINDS` for the command's `--json` output (`apps/cli/src/json.ts`)
- [x] T-44 [AC-1] Add `PR_COMMANDS` to the command table under "Check the record", beside `CI_COMMANDS` (`apps/cli/src/cli.ts`)
- [x] T-45 [AC-11] [AC-17] Add the boolean option `--status` to `ci`, named in its usage line; without it the command starts no program it does not start today (`apps/cli/src/commands/ci.ts`)
- [x] T-46 [AC-12] [AC-13] [AC-14] Add `ciStatus(verdict)`, a pure function from a `CiVerdict` to a state with a description of at most 140 characters: `failure` when a judged gate failed, else `error` when the definitions changed or a gate could not be judged, else `success` beside `verdictWord` (`apps/cli/src/commands/ci.ts`)
- [x] T-47 [AC-11] With `--status`: read `headCommit(io.cwd)` before `judgeChange`, then after the verdict is printed call `putStatus` for that commit with `ciStatus(verdict)`; refuse with `E_INVALID_INPUT` when the checkout has no commit (`apps/cli/src/commands/ci.ts`)
- [x] T-48 [AC-20] When `putStatus` throws, let the error leave the command so the exit code is `EXIT_ERROR` whatever the verdict was (`apps/cli/src/commands/ci.ts`)
- [x] T-49 [AC-1] Add a row for `pr.ts` to the folder's table of files (`apps/cli/src/commands/README.md`)
- [x] T-50 [AC-11] Add a row for `github.ts` to the same table (`apps/cli/src/commands/README.md`)
- [x] T-63 [R-1] Before `evidenceSummary` returns, replace each half of a two-unit character that a cut left without its other half by U+FFFD, which keeps the length (`apps/cli/src/commands/pr.ts`)
- [x] T-72 [R-5] Pass the status description through `withoutSecrets` before it is cut to 140 characters (`apps/cli/src/commands/ci.ts`)
- [x] T-73 [R-10] When recording fails after the comment was posted, say that the comment is on the pull request, with its address, keeping the cause (`apps/cli/src/commands/pr.ts`)
- [x] T-77 [R-21] Count the waivers and the approvals the evidence says it did not list among those the summary says were left out, in the one line each list has for that (`apps/cli/src/commands/pr.ts`)
- [x] T-78 [R-23] Export the one limit on what a summary shows of a gate's message from the `ci` command's file, and use it for the comment in place of a second constant (`apps/cli/src/commands/ci.ts`, `apps/cli/src/commands/pr.ts`)
- [x] T-79 [R-25] Keep the schema's error as the cause when a run's evidence does not read back after redaction (`apps/cli/src/commands/pr.ts`)
- [x] T-80 [R-26] Redact the loop's name before it is cut to 60 characters for a status description (`apps/cli/src/commands/ci.ts`)

### U-5 The guide, in every copy

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `README.md`, `docs/ROADMAP.md`
Depends on: U-4

- [x] T-51 [AC-1] Add a row for `lilcaddie pr evidence [--run <run-id>] [--post]` to the guide's command table (`docs/GUIDE.md`)
- [x] T-52 [AC-11] Add `[--status]` to the `lilcaddie ci` row of the guide's command table (`docs/GUIDE.md`)
- [x] T-53 [AC-1] [AC-17] Add a part "Evidence on the pull request" to the section "In a CI job": what the comment holds, that it is posted from the machine that holds the record with `lilcaddie pr evidence --post`, that nothing is sent without `--post` (`docs/GUIDE.md`)
- [x] T-54 [AC-11] Describe `--status` in the same section: the name `lilcaddie/gates`, its three states, the `statuses: write` permission with `GH_TOKEN` in the workflow example (`docs/GUIDE.md`)
- [x] T-55 [AC-11] Say in the same section how a branch rule requires `lilcaddie/gates`, that removing the rule is the repository owner's if the flag is dropped (`docs/GUIDE.md`)
- [x] T-56 [AC-11] Change the workflow example to check out the pull request's head commit when `--status` is used, saying why: the status is set on the commit the job judged (`docs/GUIDE.md`)
- [x] T-57 [AC-20] Say in the same section what posting needs: `gh` installed, signed in, run outside the sandbox; a pull request from a fork gets no status from the default token (`docs/GUIDE.md`)
- [x] T-58 [AC-1] [AC-11] Add a row to the guide's status table: built, tested against recorded answers of `gh`, never run against a real pull request (`docs/GUIDE.md`)
- [x] T-59 [AC-1] [AC-11] Add the `pr evidence` row plus the `--status` flag to the viewer's command section, in the guide's words (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-60 [AC-1] Regenerate the web page's guide with `pnpm --filter @lilcaddie/viewer docs:site`, never by hand (`site/docs.html`)
- [x] T-61 [AC-1] [AC-11] Reword the CI row of the feature table to name the comment with the status, linking the same section (`README.md`)
- [x] T-62 [AC-1] Reword the "Pull requests" line that says nothing comments on one: a comment can be posted when asked for, not yet tried on a real pull request (`docs/ROADMAP.md`)
