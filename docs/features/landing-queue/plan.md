# Land the branches finished work came back on — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. Combining and cleaning up sit beside `addWorktree` in `worktree.ts`; judging reuses `judgeChange`'s gate evaluation in `ci.ts`; the queue's finished work comes from `listWork`; the command sits beside `work start`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. The leftover worktree by AC-10 (T-9, T-27); a poisoned merge by AC-3 (T-7); a moved branch by AC-9 (T-10, which never writes a ref but the landing branch); hooks and filters by T-5; changed gates by AC-20 (T-18, T-19); an option-like ref by AC-12 (T-6); the limit by AC-16 (T-3); a pair that fails only together by AC-5 (T-25, where the landing branch is the very commit that was judged); no dependencies by AC-21 and AC-7 (T-20, T-21); long gates by AC-17 (T-28). No conflicts.
- research.md against investigation.md: the recommended option, OPT-1, fits the conventions found: git's own commands through the safe call, no new dependency, a human-only command. No conflicts.
- plan-audit.md: this is a revision. F-1 and F-4 are the architecture's to correct; F-2 is fixed in T-19, which refuses the whole landing; F-3 by splitting the two tasks (now T-17 to T-19 and T-23 to T-26); F-5 in T-27 and T-38; F-7 in T-29.
- Unknowns carried forward: one is settled here and one stays. Settled: `judgeChange` loads the project from the folder it judges, and a scratch worktree need not hold `.lilcaddie/` (this repository ignores it), so the gates are taken from the person's own trusted checkout and run in the scratch worktree; `ci.ts` is changed to allow that (U-3). Staying: whether the owner wants lilcaddie to merge at all, which is a decision for the architecture phase.
- review.md: R-1 to R-6 and R-8 are answered by tasks T-43 to T-54. R-7 is answered in the tests phase, with eleven tests added, and by T-52 for the two wrong words they showed. R-9 is left: the guide says to run the preparing command by hand to see its output. R-10 is left: at most 12 merges are repeated. R-11 is left: the plan asked for exit code 1, and the guide says `--json` tells the cases apart. R-12 is left: a branch with no shared history is refused either way. R-13 is left: the search cannot reach the limit, and a stop that never runs would be untested. R-14 is left: the warnings are git's own, in the tests' output only. Second review: R-15 is answered by three tests and T-55. R-16 is left: the two calls are the two ways out, and a `finally` cannot hand its answer on.

## Approach

The search for the candidates that hold is written first and on its own
(U-1): it knows nothing of git and takes the judgement as a function, so its
limit can be proved over every case. The git writes (U-2) and the judging of
a folder that is not the project's own (U-3) are independent of it and of
each other; these three units can be built at the same time. The landing
itself (U-4) joins the three, the command (U-5) calls the landing, and the
documents (U-6) describe the command once its words are fixed.

## Work units

### U-1 Which candidates hold

Files: `packages/core/src/project/landing_plan.ts`
Depends on: none

- [x] T-1 [AC-4] Add `holdingCandidates`, which is given the candidates in order and a function that judges a list of them, and returns which hold and which fail, judging the whole list first and halves of a failing list after (`packages/core/src/project/landing_plan.ts`)
- [x] T-2 [AC-5] Judge each half on top of the candidates already found to hold, so that the list returned as holding is one that was itself judged and passed (`packages/core/src/project/landing_plan.ts`)
- [x] T-3 [AC-16] Add `MAX_LANDING_JUDGEMENTS`, 2 times the number of candidates plus 2, and stop the search with what holds so far when it is reached (`packages/core/src/project/landing_plan.ts`)
- [x] T-4 [AC-11] Add `MAX_LANDING_CANDIDATES`, 12 (`packages/core/src/project/landing_plan.ts`)

### U-2 Git for a landing

Files: `packages/core/src/orchestrator/worktree.ts`
Depends on: none

- [x] T-5 [AC-1] Move the git call inside `addWorktree` (safe options, `gitEnv`, `filterOverrides`, a timeout, no shell) into one function `gitWrite`, called by `addWorktree`, whose only caller is `apps/cli/src/commands/work.ts` and which keeps its signature (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-6 [AC-12] Add `branchCommit`, which answers the commit of `refs/heads/<name>` or null, refusing a name that git's `check-ref-format --branch` refuses or that starts with `-` (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-7 [AC-3] Add `mergeInto`, which merges one commit into a scratch worktree with a merge commit and, on a conflict, aborts the merge and says so (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-8 [AC-1] Add `addScratchWorktree`, which makes a detached worktree of one commit in a new folder under the system's temporary folder (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-9 [AC-10] Add `removeScratchWorktree`, which removes the worktree with `git worktree remove --force`, deletes its folder if git left it, and prunes the entry (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-10 [AC-2] [AC-9] Add `createBranch`, which makes a branch at a commit with `git branch` and refuses when it exists, the one ref a landing writes (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-11 [AC-4] Add `resetScratch`, which puts a scratch worktree back on one commit with nothing left over (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-43 [R-3] Run git for a question and for a write through one private function that holds the rules, called by `gitHere` and `gitWrite` (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-44 [R-2] Have `removeScratchWorktree` answer whether the folder is gone, never throwing (`packages/core/src/orchestrator/worktree.ts`)
- [x] T-45 [R-8] Write the escape for a NUL in `changedOnBranch` in place of the byte itself (`packages/core/src/orchestrator/worktree.ts`)

### U-3 Judging a folder with a project's gates

Files: `packages/core/src/project/ci.ts`
Depends on: none

- [x] T-12 [AC-20] Move the evaluation of a loop's repository-only gates out of `judgeChange` into `judgeFolder`, which takes the loaded project, the loop and the folder to run in; `judgeChange`, called by `apps/cli/src/commands/ci.ts` only, calls it with the project's own root and returns what it returns today (`packages/core/src/project/ci.ts`)

### U-4 The landing

Files: `packages/core/src/project/landing.ts`, `packages/core/src/index.ts`, `packages/core/src/project/README.md`, `packages/core/src/work/work.ts`
Depends on: U-1, U-2, U-3

- [x] T-13 [AC-14] Add `landBranches`, refusing inside an agent's process (`agentEnvMarker`) and behind the sandbox's runner (`commandRunner`), before anything is read (`packages/core/src/project/landing.ts`)
- [x] T-14 [AC-11] Refuse more than `MAX_LANDING_CANDIDATES`, a candidate named twice, or none (`packages/core/src/project/landing.ts`)
- [x] T-15 [AC-12] Refuse a base or a candidate for which `branchCommit` answers null, naming it (`packages/core/src/project/landing.ts`)
- [x] T-16 [AC-13] Refuse when `branchCommit` finds the landing branch's name already there (`packages/core/src/project/landing.ts`)
- [x] T-17 [AC-20] Refuse when `trustProblem` finds the checkout's definitions not trusted (`packages/core/src/project/landing.ts`)
- [x] T-18 [AC-20] Refuse when the checkout's definitions differ from the base's, by `changedFromRef` with `DEFINITION_PATHS` (`packages/core/src/project/landing.ts`)
- [x] T-19 [AC-20] Refuse the whole landing, before anything is made, when a candidate's definitions differ from the base's, naming each such candidate (`packages/core/src/project/landing.ts`)
- [x] T-20 [AC-21] Run the preparing command, when one is given, once in the scratch worktree with `execCommandHere` before the base is judged, stopping with the outcome `prepare-failed` when it exits other than 0 (`packages/core/src/project/landing.ts`)
- [x] T-21 [AC-7] Judge the base alone first with `judgeFolder` in the scratch worktree, stopping with the outcome `base-fails` when it does not pass (`packages/core/src/project/landing.ts`)
- [x] T-22 [AC-3] [AC-6] Merge the candidates in order with `mergeInto`, leaving out as `conflicts` each that does not combine (`packages/core/src/project/landing.ts`)
- [x] T-23 [AC-4] [AC-5] Find what holds with `holdingCandidates`, each judgement being a `resetScratch`, the merges, then `judgeFolder` (`packages/core/src/project/landing.ts`)
- [x] T-24 [AC-6] Keep, for each candidate left out as `fails-gates`, the names of the gates that failed in the judgement that settled it (`packages/core/src/project/landing.ts`)
- [x] T-25 [AC-2] [AC-5] Make the landing branch with `createBranch` at the commit of the last judgement that passed (`packages/core/src/project/landing.ts`)
- [x] T-26 [AC-8] Make no branch when no candidate holds (`packages/core/src/project/landing.ts`)
- [x] T-27 [AC-9] [AC-10] Call `removeScratchWorktree` in a `finally`, so that it runs on every ending the process survives (`packages/core/src/project/landing.ts`)
- [x] T-28 [AC-17] Return the number of combinations judged with the time taken, calling an `onJudged` function after each (`packages/core/src/project/landing.ts`)
- [x] T-29 [AC-15] Add `finishedWorkBranches`, which lists the work marked done with `listWork`, oldest first, and keeps the first 12 whose branch `branchCommit` finds, `sandbox/<id>` before `work/<id>` (`packages/core/src/project/landing.ts`)
- [x] T-30 [AC-1] Export `landBranches`, `finishedWorkBranches` and their types (`packages/core/src/index.ts`)
- [x] T-31 [AC-1] Describe the landing in the folder's README (`packages/core/src/project/README.md`)
- [x] T-46 [R-1] Throw when a judgement passed and its commit cannot be read (`packages/core/src/project/landing.ts`)
- [x] T-47 [R-2] Report a scratch folder that could not be removed as `leftover` beside the landing's result (`packages/core/src/project/landing.ts`)
- [x] T-48 [R-5] Stop exporting `LANDED_OUTCOMES` and `LANDING_OUTCOMES` (`packages/core/src/project/landing.ts`)
- [x] T-49 [R-6] Name the two bare numbers (`packages/core/src/project/landing.ts`)
- [x] T-50 [R-4] Export the work list's limit as `MAX_WORK_LISTED` (`packages/core/src/work/work.ts`)

### U-5 The command

Files: `apps/cli/src/commands/land.ts`, `apps/cli/src/cli.ts`, `apps/cli/src/json.ts`
Depends on: U-4

- [x] T-32 [AC-1] Add `lilcaddie land <branch>… --onto <base> --loop <loop> [--prepare <command>]`, calling `landBranches` (`apps/cli/src/commands/land.ts`)
- [x] T-33 [AC-15] Add `--from-queue`, calling `finishedWorkBranches` (`apps/cli/src/commands/land.ts`)
- [x] T-34 [AC-2] [AC-6] [AC-7] [AC-8] [AC-17] Print the landing branch or that there is none, each candidate with its outcome and failed gates, the count, the time, and the `git merge --ff-only` line a person would run (`apps/cli/src/commands/land.ts`)
- [x] T-35 [AC-19] Exit 0 when every candidate landed and 1 otherwise (`apps/cli/src/commands/land.ts`)
- [x] T-36 [AC-18] Print the result with `printJson` under a new kind `landing` (`apps/cli/src/commands/land.ts`, `apps/cli/src/json.ts`)
- [x] T-37 [AC-14] Register the command with the human-only commands and in the help (`apps/cli/src/cli.ts`)
- [x] T-51 [R-4] Read the queue with `MAX_WORK_LISTED` in place of a second 500 (`apps/cli/src/commands/land.ts`)
- [x] T-52 [R-7] Mark a candidate that was not judged with `·`, not as one that failed, and write "1 combination" in the singular (`apps/cli/src/commands/land.ts`)
- [x] T-53 [R-2] Print the folder left behind when there is one (`apps/cli/src/commands/land.ts`)
- [x] T-55 [R-15] Export `landingLines`, so that the lines the command prints can be tested without a landing (`apps/cli/src/commands/land.ts`)

### U-6 Documents

Files: `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`
Depends on: U-5

- [x] T-38 [AC-1] [AC-10] Describe `lilcaddie land` and its limits in the guide, with how to clear a scratch worktree left by a killed process (`docs/GUIDE.md`)
- [x] T-39 [AC-1] Add the command to the viewer's command list (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-40 [AC-1] Write the guide's page again with `docs:site` (`site/docs.html`)
- [x] T-41 [AC-1] Mark the landing as built in the architecture's status (`docs/ARCHITECTURE.md`)
- [x] T-42 [AC-1] Move the landing from agreed work to built in the roadmap (`docs/ROADMAP.md`)
- [x] T-54 [R-2] Say in the guide what the command prints when the scratch folder could not be removed (`docs/GUIDE.md`)
