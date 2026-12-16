# A new worktree is ready to work in — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code (`configSchema`, `whatWouldRun`, `startWork`, `startRunBeside`, `landBranches`, `execCommandHere`, `ignoredPaths`, the status view). One conflict: AC-31/AC-32 for a piece of work could not be delivered, because `startWork` copies no lilcaddie definitions into a work checkout, so an agent there has no record to be told from. Resolved by the owner on 2026-12-16: `work start` copies the definitions as `start --worktree` already does (`copyDefinitions`), so each checkout keeps its own record of its preparation. This also makes the CLI's message at `apps/cli/src/commands/work.ts:211` true.
- spec.md against impact.md: every risk is covered by a criterion or a task below. The risk that `work start` runs commands with no trust check is covered by T-13; the beside clean-up risk by T-17; secrets in the record by T-8 and T-9.
- research.md against investigation.md: OPT-1 (commands and an exact list of files in the trusted config) fits: the config is already zod-parsed and in the trust digest, `execCommandHere` runs commands with a time limit, and `ignoredPaths` in `packages/core/src/orchestrator/worktree.ts` already asks git which paths are ignored. OPT-2 (`.worktreeinclude`) was put to the owner on 2026-12-16, who chose OPT-1; OPT-3 (worktrunk) and OPT-4 (a git hook) do not fit, as research.md says. No conflicts.
- Names: the documents say "preparation statement", "checkout" and "the record" for the same things. No conflicts.
- Unknowns carried forward: which store holds the preparation record is settled by the owner's answer (the new checkout's own store). Still open for architecture: whether a new event kind or an existing one carries the record (this plan assumes a new kind, `checkout.prepared`), and how long an MCP `loop_start` call may wait for preparation.

- Code review (review.md), the findings that need no task of their own:
  - R-3: answered by a test that lets the clock run, with two commands whose times together pass the limit; the code already shares the limit.
  - R-4: answered by tests of `describePrepared`, of `work start`, `start --worktree` and `status --json` from the command line, and of `loop_start` with a worktree.
  - R-9: fixed in `prepare.ts`: only a real timeout is called timed out (tested).
  - R-10: fixed in `prepare.ts`: the size text is built from the limit, and the minute uses `MINUTE_MS`.
  - R-11: left: an unreadable file or a special file cannot be made the same way on every system in a test, and the person is told it was not copied either way.
  - R-12: fixed in `context.ts`: `NotReady` is derived from `CheckoutPrepared`.
  - R-13: fixed in `landing.ts`: the stated commands run with the same marks as `--prepare`.
  - R-14: answered by a test that the named preparing command runs in place of the stated ones.
  - R-15: fixed in `would_run.ts`: each file to be copied is listed before `trust` (tested).
  - R-16: left: `tailLines` returns one text with a note of the lines left out; the person is shown the lines themselves, as an array, so the two do different jobs.
  - R-17: documented in the guide's `work start` paragraph.
  - R-18: left: two or three reads of the definitions per checkout a person makes cost little, and the callers keep their own checks before anything is made.
  - R-20: fixed in `context.ts`: the left-over comment above `NotReady` is removed.
  - R-21: fixed in `packages/viewer/src/docs/sections/commands.ts`: the `start --worktree` and `work start` rows say how the checkout is prepared and that a failed preparation exits 2; `site/docs.html` is made again.
  - R-22: answered by the undo test, which now checks the error's code and the words saying the claim was released and the checkout and branch taken away.

## Approach

The statement comes first (U-1), with the event kind (U-2) beside it, since neither needs the other. The trust listing (U-3) and the status reading (U-5) each need only one of those and can be built at the same time as the preparing module (U-4). The three places that make checkouts (U-6 work, U-7 beside, U-8 landing) each need U-4 and can be built together. The terminal (U-9), the MCP answer (U-10) and the guide (U-11) come last. Parallel batches: {U-1, U-2}, then {U-3, U-4, U-5}, then {U-6, U-7, U-8}, then {U-9, U-10, U-11}.

## Work units

### U-1 The preparation statement

Files: `packages/core/src/project/project.ts`
Depends on: none

- [x] T-1 [AC-4] Add an optional `worktree` section to `configSchema` with `setup` (commands), `copy` (paths) and `minutes`, refused as a strict object when a field is unknown or of the wrong type (`packages/core/src/project/project.ts`)
- [x] T-2 [AC-5] Limit `setup` to at most 10 commands (`packages/core/src/project/project.ts`)
- [x] T-3 [AC-6] Limit each command to 1,000 characters (`packages/core/src/project/project.ts`)
- [x] T-4 [AC-7] Limit `copy` to at most 20 paths (`packages/core/src/project/project.ts`)
- [x] T-5 [AC-8] Refuse a `copy` path that is absolute or leaves the repository, naming the path (`packages/core/src/project/project.ts`)
- [x] T-6 [AC-9] Accept `minutes` from 1 to 60, defaulting to 15 (`packages/core/src/project/project.ts`)
- [x] T-7 [AC-10] Carry the parsed section on `Project` as a preparation, empty when the section is absent (`packages/core/src/project/project.ts`)
- [x] T-48 [R-7] Add `hasPreparation`, saying whether a preparation states any command or file (`packages/core/src/project/project.ts`)

### U-2 The record of a preparation

Files: `packages/core/src/store/ledger.ts`
Depends on: none

- [x] T-8 [AC-18] Add the event kind `checkout.prepared` to `EVENT_KINDS` (`packages/core/src/store/ledger.ts`)

### U-3 What trusting runs

Files: `packages/core/src/project/would_run.ts`
Depends on: U-1

- [x] T-9 [AC-1] List each preparation command in `whatWouldRun`, as run when a checkout is made (`packages/core/src/project/would_run.ts`)

### U-4 Preparing a checkout

Files: `packages/core/src/project/prepare.ts`
Depends on: U-1, U-2

- [x] T-10 [AC-38] Refuse to prepare from the sandbox, when `commandRunner()` is set (`packages/core/src/project/prepare.ts`)
- [x] T-11 [AC-39] Refuse to prepare while `trustProblem` reports the repository's definitions untrusted (`packages/core/src/project/prepare.ts`)
- [x] T-12 [AC-11] Do nothing and record nothing when the preparation is empty (`packages/core/src/project/prepare.ts`)
- [x] T-13 [AC-15] Copy each named file from the repository's checkout to the same path in the new one before any command (`packages/core/src/project/prepare.ts`)
- [x] T-14 [AC-20] [AC-21] Report a missing file as not copied, going on with the rest (`packages/core/src/project/prepare.ts`)
- [x] T-15 [AC-22] Report a folder or a link as not copied, checked with `lstat` (`packages/core/src/project/prepare.ts`)
- [x] T-16 [AC-23] Report a file `ignoredPaths` does not list as not copied (`packages/core/src/project/prepare.ts`)
- [x] T-17 [AC-24] Report a file larger than 1 MiB as not copied (`packages/core/src/project/prepare.ts`)
- [x] T-18 [AC-14] Run the commands one at a time in order with `execCommandHere` in the new checkout (`packages/core/src/project/prepare.ts`)
- [x] T-19 [AC-25] Stop at the first command whose exit code is not 0 (`packages/core/src/project/prepare.ts`)
- [x] T-20 [AC-29] Give each command the time left of the shared limit as its `timeoutMs` (`packages/core/src/project/prepare.ts`)
- [x] T-21 [AC-28] Keep at most the last 20 lines of a failed command's output for the person, in the result only (`packages/core/src/project/prepare.ts`)
- [x] T-22 [AC-17] [AC-18] [AC-19] Append one `checkout.prepared` event to the new checkout's store with each command's exit code and seconds, the copied paths, and `ready: true` (`packages/core/src/project/prepare.ts`)
- [x] T-23 [AC-27] [AC-30] Record `ready: false` with the failed command and its exit code, or the words "timed out" (`packages/core/src/project/prepare.ts`)
- [x] T-24 [AC-33] [AC-34] Leave command output and file contents out of every event payload (`packages/core/src/project/prepare.ts`)
- [x] T-49 [R-1] Name a file as a link, and copy nothing, where its real folder is outside the repository or its destination folder is outside the checkout (`packages/core/src/project/prepare.ts`)
- [x] T-50 [R-7] Add `untrustedPreparation`, the one refusal of a preparation nobody agreed to, and call `hasPreparation` (`packages/core/src/project/prepare.ts`)

### U-5 Telling the agent

Files: `packages/core/src/engine/status.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/describe.ts`
Depends on: U-2

- [x] T-25 [AC-31] Add `notReady` to `RunStatusView`, from the last `checkout.prepared` event with `ready: false` (`packages/core/src/engine/context.ts`)
- [x] T-26 [AC-31] Fill `notReady` in the status view, with or without a run, until a `run.started` event follows the failed preparation (`packages/core/src/engine/status.ts`)
- [x] T-27 [AC-31] Print "the checkout is not ready" with the failed command in `describeStatus`, in place of the phase (`packages/core/src/engine/describe.ts`)
- [x] T-28 [AC-32] Print the instruction to stop and report to the person under it (`packages/core/src/engine/describe.ts`)

### U-6 Work checkouts

Files: `packages/core/src/project/work_checkout.ts`, `packages/core/src/index.ts`
Depends on: U-4

- [x] T-29 [AC-2] [AC-3] In a new `startWorkCheckout`, refuse with `E_UNTRUSTED` before `engine.startWork` claims or makes anything when there is a preparation and `trustProblem` reports one (`packages/core/src/project/work_checkout.ts`)
- [x] T-30 [AC-31] Copy the definitions into the work checkout with `copyDefinitions` (`packages/core/src/project/work_checkout.ts`)
- [x] T-31 [AC-12] Prepare the work checkout with `prepareCheckout` after `engine.startWork` makes it (`packages/core/src/project/work_checkout.ts`)
- [x] T-32 [AC-26] Keep the checkout, its branch and the claim when preparation fails, returning the result (`packages/core/src/project/work_checkout.ts`)
- [x] T-33 [AC-12] Export `startWorkCheckout` and the `Prepared` type from the package (`packages/core/src/index.ts`)
- [x] T-51 [R-2] Release the claim and take the worktree and its branch away when giving the checkout its definitions or preparing it throws, naming anything left (`packages/core/src/project/work_checkout.ts`)
- [x] T-52 [R-7] Use `hasPreparation` and `untrustedPreparation` (`packages/core/src/project/work_checkout.ts`)
- [x] T-59 [R-19] Open the record inside the guarded clean-up when undoing a work start, and say each clean-up failure's own words (`packages/core/src/project/work_checkout.ts`)

### U-7 Run checkouts beside the repository

Files: `packages/core/src/project/beside.ts`
Depends on: U-4

- [x] T-34 [AC-13] Prepare the checkout in `startRunBeside` after `copyDefinitions`, before the run starts (`packages/core/src/project/beside.ts`)
- [x] T-35 [AC-26] Keep the checkout and branch, and start no run, when preparation fails, returning `runId: null` with the result (`packages/core/src/project/beside.ts`)
- [x] T-36 [AC-2] [AC-3] Check `trustProblem` before `addWorktree` when there is a preparation, whatever `requireTrust` says (`packages/core/src/project/beside.ts`)
- [x] T-53 [R-7] Use `hasPreparation` and `untrustedPreparation` (`packages/core/src/project/beside.ts`)

### U-8 Landing

Files: `packages/core/src/project/landing.ts`
Depends on: U-4

- [x] T-37 [AC-35] Run the preparation's commands in the scratch checkout when `prepare` is not given (`packages/core/src/project/landing.ts`)
- [x] T-38 [AC-36] Run only `prepare` when it is given (`packages/core/src/project/landing.ts`)
- [x] T-39 [AC-37] Return `prepare-failed` when the preparation's commands fail (`packages/core/src/project/landing.ts`)

### U-9 What the person sees

Files: `apps/cli/src/commands/work.ts`, `apps/cli/src/commands/run.ts`, `apps/cli/src/commands/land.ts`, `apps/cli/src/json.ts`
Depends on: U-6, U-7, U-8

- [x] T-40 [AC-16] Print each command with its seconds after `work start` and `start --worktree` (`apps/cli/src/commands/work.ts`, `apps/cli/src/commands/run.ts`)
- [x] T-41 [AC-20] [AC-22] [AC-23] [AC-24] Print each file not copied, with why (`apps/cli/src/commands/work.ts`, `apps/cli/src/commands/run.ts`)
- [x] T-42 [AC-28] Print the failed command, its exit code and its last lines (`apps/cli/src/commands/work.ts`, `apps/cli/src/commands/run.ts`)
- [x] T-43 [AC-37] Say in `land`'s failure text that the stated preparation failed when no `--prepare` was given (`apps/cli/src/commands/land.ts`)
- [x] T-54 [R-5] Give the preparation, without its last lines, in the JSON of `work start` (`apps/cli/src/commands/work.ts`)
- [x] T-55 [R-6] Exit 2 from `work start` when the checkout is not ready (`apps/cli/src/commands/work.ts`)
- [x] T-56 [R-6] Exit 2 from `start --worktree` when no run was started because the checkout is not ready (`apps/cli/src/commands/run.ts`)
- [x] T-57 [R-8] Give `notReady` in the JSON of `status` (`apps/cli/src/json.ts`)

### U-10 What the agent hears when it starts a checkout

Files: `apps/mcp/src/server.ts`
Depends on: U-7

- [x] T-44 [AC-13] Add the preparation's outcome to the `loop_start` answer for a run in its own checkout (`apps/mcp/src/server.ts`)

### U-11 The guide

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`
Depends on: U-1

- [x] T-45 [AC-1] [AC-10] Document the `worktree` section of `config.json`, its limits, and that a change needs `lilcaddie trust` (`docs/GUIDE.md`)
- [x] T-46 [AC-12] [AC-13] [AC-35] Document preparation under `work start`, `start --worktree` and `land --prepare` (`docs/GUIDE.md`)
- [x] T-47 [AC-26] [AC-31] Document what happens when preparation fails, and that rolling back needs the section removed (`docs/GUIDE.md`)
- [x] T-58 [R-6] Document that `work start` and `start --worktree` exit 2 when the checkout is not ready (`docs/GUIDE.md`)
