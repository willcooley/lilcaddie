# The run's record travels with its commits — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. Claiming (AC-1 to AC-7) is new code beside the harness installers; attaching (AC-8 to AC-14) builds on `exportBundle` and the one existing git write; verifying (AC-15 to AC-28) builds on `parseBundle` and `verifyBundle`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. No conflicts.
- research.md against investigation.md: the recommended option (OPT-1, a line in the message and a ref of lilcaddie's own) fits: a bundle is already one record per run, and git is already called under fixed safety rules that the new calls follow. No conflicts.
- Names: "claim" for the line in a message, "attach" for keeping the record in the history, "names" for a record listing a commit, as the spec defines them.
- Unknowns carried forward: (1) whether a step in git's commit-message hook is acceptable to the owner: the architecture records it as a decision, and U-3 is the unit that falls away if it is refused; (2) how a code host's squash treats the line: not tried, and the spec's `unnamed` outcome is where such a commit lands; (3) attaching from inside the sandbox: refused, as the existing git write is (T-13).
- Revision after the plan audit: F-1, no task is a test and no unit owns a test file; the tests phase writes them. F-2, the step is written with this lilcaddie's full command, quoted for the shell git runs hooks with, and `--command` names another (T-19, T-23). F-3, `claim on` refuses a hooks folder outside the repository's git folder and says what to add by hand (T-20). F-4, `bundle check` is unrecorded and opens nothing for writing (T-28); what was tagged AC-28 by mistake is AC-12's (T-5). F-5 is the tests phase's to hold. F-6 and F-7 go in the guide (T-33). F-8, `claim add` is unrecorded and anyone's (T-24).
- After the code review: R-1 is T-37, R-2 is T-38, R-3 is T-39 and T-40. R-4 needs no change to the code: the tests phase adds a test for each of the three behaviours. R-5 is left: the loop is bounded by the 1,000 commits a range may hold. R-6 is dealt with by T-41. R-7 is left, held by the test R-4 adds. R-8 is left: the two hints differ on purpose.
- After the second code review: R-9, R-10 and R-11 are Minor and are left as the review recommends; none needs a task.

## Approach

The git calls (U-1) and the hook installer (U-3) depend on nothing and can
be built at the same time. The record's two operations (U-2) need the git
calls. The command line (U-4) needs U-2 and U-3. The documents (U-5) come
last. Verifying is built before the hook matters to anyone, because a claim
nobody can check is worth nothing. The tests are written in the tests
phase, before any of this.

## Work units

### U-1 Git calls for records

Files: `packages/core/src/orchestrator/git_record.ts`, `packages/core/src/orchestrator/README.md`, `packages/core/src/orchestrator/git_copy.ts` (added after the review: its git runner is shared)
Depends on: none

- [x] T-1 [AC-9] [AC-10] Add `commitsSince`, the commits from a starting commit to `HEAD`, refusing past a limit it is given, run with `SAFE_GIT_OPTIONS`, `gitEnv()` and `filterOverrides` (`packages/core/src/orchestrator/git_record.ts`)
- [x] T-2 [AC-8] [AC-13] Add `writeRecord`, storing a text as a git object and pointing `refs/lilcaddie/runs/<run-id>` at it, the id checked with `parseId` first (`packages/core/src/orchestrator/git_record.ts`)
- [x] T-3 [AC-17] [AC-27] Add `readRecord`, answering missing, too large (asked of git before reading) or the text (`packages/core/src/orchestrator/git_record.ts`)
- [x] T-4 [AC-15] [AC-23] [AC-25] [AC-26] Add `claimsIn`, each commit of a range with the run ids its message claims, refusing a range git cannot resolve or one past 1,000 commits (`packages/core/src/orchestrator/git_record.ts`)
- [x] T-5 [AC-12] Refuse `writeRecord` where git is behind the sandbox's runner, as `addWorktree` does with `commandRunner` (`packages/core/src/orchestrator/git_record.ts`)
- [x] T-6 [AC-8] Describe the file in the folder's README (`packages/core/src/orchestrator/README.md`)
- [x] T-37 [R-1] Export the git runner, the error helper and the pattern for an object's name from `git_copy.ts`, the runner taking text for standard input and a buffer size, and call them from `git_record.ts` in place of its own (`packages/core/src/orchestrator/git_copy.ts`, `packages/core/src/orchestrator/git_record.ts`)

### U-2 Attaching and verifying

Files: `packages/core/src/store/ledger.ts`, `packages/core/src/engine/attach.ts`, `packages/core/src/engine/claims.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/index.ts`, `packages/core/src/engine/README.md`
Depends on: U-1

- [x] T-7 [AC-9] Add the kind `run.attached` to `EVENT_KINDS` (`packages/core/src/store/ledger.ts`)
- [x] T-8 [AC-11] In `attachRun`, refuse a run that is not completed, saying its status (`packages/core/src/engine/attach.ts`)
- [x] T-9 [AC-9] [AC-10] In `attachRun`, list the commits since the `headCommit` of `run.started` with `commitsSince`, limit 500 (`packages/core/src/engine/attach.ts`)
- [x] T-10 [AC-9] In `attachRun`, append one `run.attached` event naming those commits, in one `store.write` (`packages/core/src/engine/attach.ts`)
- [x] T-11 [AC-8] [AC-13] In `attachRun`, call `exportBundle` and `writeRecord` with its canonical text (`packages/core/src/engine/attach.ts`)
- [x] T-12 [AC-12] Carry the refusal of `writeRecord` behind the sandbox's runner to the caller as `E_INVALID_INPUT` with a hint (`packages/core/src/engine/attach.ts`)
- [x] T-13 [AC-16] [AC-18] [AC-19] In `verifyClaims`, give each claimed commit one outcome from `readRecord`, `parseBundle`, `verifyBundle`, the run's status, its id and the commits its last `run.attached` names (`packages/core/src/engine/claims.ts`)
- [x] T-14 [AC-17] [AC-27] In `verifyClaims`, give `missing` and `invalid` for what `readRecord` answers (`packages/core/src/engine/claims.ts`)
- [x] T-15 [AC-16] In `verifyClaims`, give `invalid` where a completed run's approvals are not signed by an enrolled approver (`packages/core/src/engine/claims.ts`)
- [x] T-16 [AC-15] [AC-23] [AC-28] In `verifyClaims`, read each record once however many commits claim it, count unclaimed commits, and write nothing (`packages/core/src/engine/claims.ts`)
- [x] T-17 [AC-8] [AC-15] Add `attachRun` and `verifyClaims` to `Engine` (`packages/core/src/engine/engine.ts`)
- [x] T-18 [AC-8] Export the two modules, and describe them in the folder's README (`packages/core/src/index.ts`, `packages/core/src/engine/README.md`)
- [x] T-38 [R-2] Take control characters out of every reason where it is made, and cut it to a fixed length (`packages/core/src/engine/claims.ts`)
- [x] T-39 [R-3] Stop exporting `CLAIM_OUTCOMES` (`packages/core/src/engine/claims.ts`)

### U-3 The claim in a commit's message

Files: `packages/harness/src/git_claim.ts`, `packages/harness/src/index.ts`, `packages/harness/README.md`, `packages/harness/src/commands.ts` (added while building: its `git` helper is exported as `gitIn`)
Depends on: none

- [x] T-19 [AC-1] [AC-4] Add `installClaimStep`, writing lilcaddie's step as git's `prepare-commit-msg` hook with the command it is given for lilcaddie, quoted for the shell git runs hooks with; a step already there is kept under another name beside it and run first (`packages/harness/src/git_claim.ts`)
- [x] T-20 [AC-8] In `installClaimStep`, refuse where git's hooks folder is not inside the repository's git folder, with a hint giving the line to add to the repository's own hook, and write nothing (`packages/harness/src/git_claim.ts`)
- [x] T-21 [AC-5] Add `uninstallClaimStep`, removing lilcaddie's step and putting the kept one back (`packages/harness/src/git_claim.ts`)
- [x] T-22 [AC-7] Write the step so that it exits 0 whatever lilcaddie does (`packages/harness/src/git_claim.ts`)
- [x] T-23 [AC-1] [AC-2] [AC-3] Add `addClaim`, appending the line for a run to a message file unless the file already carries it, and export the three with a line in the package's README (`packages/harness/src/git_claim.ts`, `packages/harness/src/index.ts`, `packages/harness/README.md`)
- [x] T-41 [R-6] Put the kept step back when writing lilcaddie's step fails, and pass the failure on (`packages/harness/src/git_claim.ts`)

### U-4 The command line

Files: `apps/cli/src/commands/claim.ts`, `apps/cli/src/commands/bundle.ts`, `apps/cli/src/cli.ts`, `apps/cli/src/json.ts`, `apps/cli/src/commands/README.md`
Depends on: U-2, U-3

- [x] T-24 [AC-1] [AC-2] [AC-7] Add `claim add <file>`, which git's step calls: anyone's, unrecorded; it calls `addClaim` for the live run, does nothing with no run, and exits 0 on any failure (`apps/cli/src/commands/claim.ts`)
- [x] T-25 [AC-1] [AC-5] [AC-6] Add `claim on [--command <command>]` and `claim off`, human-only, calling `installClaimStep` with this lilcaddie's own command and `uninstallClaimStep` (`apps/cli/src/commands/claim.ts`)
- [x] T-26 [AC-8] [AC-11] [AC-12] [AC-14] Add `bundle attach <run-id>`, human-only, calling `engine.attachRun` and printing the push command (`apps/cli/src/commands/bundle.ts`)
- [x] T-27 [AC-15] [AC-20] [AC-21] [AC-22] Add `bundle check <range> [--strict]`, calling `engine.verifyClaims`, listing each claimed commit, and choosing the exit code (`apps/cli/src/commands/bundle.ts`)
- [x] T-28 [AC-28] Mark `bundle check` unrecorded, so that it leaves no line in the activity record (`apps/cli/src/commands/bundle.ts`)
- [x] T-29 [AC-24] Give `bundle check` a `--json` form through `printJson`, each reason through `agentText`, and add `bundle-check` to `JSON_KINDS` (`apps/cli/src/commands/bundle.ts`, `apps/cli/src/json.ts`)
- [x] T-30 [AC-1] Register `CLAIM_COMMANDS`, and add the commands to the folder's README (`apps/cli/src/cli.ts`, `apps/cli/src/commands/README.md`)
- [x] T-40 [R-3] Stop exporting `claimLines` (`apps/cli/src/commands/bundle.ts`)

### U-5 The documents

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`
Depends on: U-4

- [x] T-31 [AC-8] Add the commands to the viewer's guide (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-32 [AC-15] Add "check a pull request's commits against their runs" to the viewer's how-to (`packages/viewer/src/docs/sections/howto.ts`)
- [x] T-33 [AC-1] [AC-8] [AC-15] Describe claiming, attaching and checking in the guide, with what a claim does and does not prove, that worktrees share the step, and that a run is attached from the branch its commits are on (`docs/GUIDE.md`)
- [x] T-34 [AC-8] Regenerate the web guide from the sections (`site/docs.html`)
- [x] T-35 [AC-8] Describe the format and the two git writes in the design (`docs/ARCHITECTURE.md`)
- [x] T-36 [AC-14] Record what is built and what is untried: a push to a real remote, a code host's squash, the sandbox (`docs/ROADMAP.md`)
