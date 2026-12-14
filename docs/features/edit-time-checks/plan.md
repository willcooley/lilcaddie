# Edit-time checks — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1 to AC-3, AC-10, AC-11, AC-13 to AC-15, AC-17 and AC-18 sit in `postTool`; AC-4 to AC-8 follow from running the check outside `judge`; AC-9 and AC-16 sit in the gate definition; AC-12 in the check itself. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. No conflicts.
- research.md against investigation.md: the recommended option, OPT-1, uses `targetPaths`, `addContext` and the `grep` gate the investigation found. No conflicts.
- Unknowns carried forward: the cost of opening the project on each file-changing tool call is not measured (T-9 bounds when it happens); custom gates are not allowed as quick checks, so the unknown about stopping them does not arise; an activity row is taken as the run's history for AC-7.
- R-1 (lint error in `hooks_quick.test.ts`): corrected in the tests phase on the return visit; the session is closed in a `try`/`finally`.
- R-2 (Prettier on the two new test files): corrected in the tests phase on the return visit.
- R-3 (the doctor test reads the real PATH): corrected in the tests phase on the return visit; T-17 records it.
- R-5 (one store open per finding): left; the loop is bounded by the gates marked quick in one phase.
- R-6 (the 5-second limit is tested in the engine only): left; said in the verification.
- R-7 (one test holds by two routes): left; the read-tool test beside it fails without its guard.
- R-9 (a viewer test that fails only sometimes): not this change's code; told to the owner.
- R-12 (the project is opened a second time after each file-changing tool call): left; the added time is measured in the verification.
- R-13 (three harness tests that timed out in some full runs): not shown to be this change's code; told to the owner, and run alone in the verification.
- R-14 (a project that cannot be opened records a failed row for each file-changing tool call): left; each row is true and names the reason.

## Approach

The engine's part comes first: the mark on a gate, the shared matching, and one function that runs a phase's quick checks over a list of files within a deadline. The hook's part depends on it. The guide can be written at the same time as either. U-1 and U-3 can be built at the same time; U-2 follows U-1.

## Work units

### U-1 Quick checks in the engine

Files: `packages/core/src/loop/definition.ts`, `packages/core/src/loop/definition.test.ts`, `packages/core/src/loop/gates.ts`, `packages/core/src/loop/gates.test.ts`, `packages/core/src/loop/quick_checks.ts`, `packages/core/src/loop/quick_checks.test.ts`, `packages/core/src/index.ts`
Depends on: none

- [x] T-1 [AC-1] Add an optional `quick` key to the `grep` gate's schema (`packages/core/src/loop/definition.ts`)
- [x] T-2 [AC-16] Refuse, when a loop is loaded, a `quick` mark on any gate that is not a `grep` gate with `absent: true`, naming the gate (`packages/core/src/loop/definition.ts`)
- [x] T-3 [AC-1] Move the line matching of `grepGate` into an exported function that takes the files to read, called by `grepGate` with `matchFiles` as now (`packages/core/src/loop/gates.ts`)
- [x] T-4 [AC-1] [AC-9] Add `runQuickChecks`, which runs each gate of a phase marked `quick` over the given files that match the gate's `path`, and no other gate (`packages/core/src/loop/quick_checks.ts`)
- [x] T-5 [AC-2] [AC-3] Return from `runQuickChecks` one finding per failing gate, with the gate's id and its message, and none for a gate that passes (`packages/core/src/loop/quick_checks.ts`)
- [x] T-6 [AC-12] Stop a quick check that passes its deadline of 5 seconds, returning a finding that says only that the named check did not finish in time (`packages/core/src/loop/quick_checks.ts`)
- [x] T-7 [AC-14] Give the checks the first 50 files in path order, returning how many were left out (`packages/core/src/loop/quick_checks.ts`)
- [x] T-8 [AC-1] Export `runQuickChecks` and its types from the package (`packages/core/src/index.ts`)
- [x] T-18 [R-4] Make `QUICK_CHECK_DEADLINE_MS` and `MAX_QUICK_CHECK_FILES` module constants, not exports (`packages/core/src/loop/quick_checks.ts`)
- [x] T-19 [R-10] After the files are read, compare the clock with the limit as well, so a check on one changed file that overruns is reported as not finished (`packages/core/src/loop/quick_checks.ts`)

### U-2 Quick checks after a tool call

Files: `packages/harness/src/hooks.ts`, `packages/harness/src/hooks_quick.test.ts`
Depends on: U-1

- [x] T-9 [AC-10] [AC-11] In `postTool`, run quick checks only for a tool call that did not fail, is not in `READ_TOOLS`, and for which `targetPaths` names a file inside the repository, in a run whose status is active (`packages/harness/src/hooks.ts`)
- [x] T-10 [AC-1] [AC-17] Open the project with `openProject`, read the current phase from `engine.status()`, and call `runQuickChecks` with its gates and the changed files, in either guard mode (`packages/harness/src/hooks.ts`)
- [x] T-11 [AC-2] [AC-3] [AC-18] Add the findings to the reply through `addContext` beside the existing context, and nothing when there are none; never refuse (`packages/harness/src/hooks.ts`)
- [x] T-12 [AC-15] Shorten the quick-check text to 4,000 characters with `truncate`, saying it was shortened (`packages/harness/src/hooks.ts`)
- [x] T-13 [AC-7] Record a finding with `logActivity` under one activity name, with the check, the files given and what it found (`packages/harness/src/hooks.ts`)
- [x] T-14 [AC-13] Catch any failure of the quick checks and return the reply without a finding (`packages/harness/src/hooks.ts`)
- [x] T-15 [AC-4] [AC-5] [AC-6] [AC-8] Call nothing that records gate results or moves the run from the quick-check path (`packages/harness/src/hooks.ts`)
- [x] T-20 [R-8] When the quick checks cannot run, record one `gate:quick-check` activity with `ok: false`, the changed files and the first line of the reason; the reply is unchanged (`packages/harness/src/hooks.ts`)
- [x] T-21 [R-11] Keep the six `nosemgrep` comments in `changesVariable` the owner agreed to on 2026-12-12, and correct the comment above them: the names are constants of the code, one of them from `@lilcaddie/shared` (`packages/harness/src/hooks.ts`)

### U-3 The guide

Files: `docs/GUIDE.md`
Depends on: none

- [x] T-16 [AC-1] Describe quick checks under "Gates": the mark, what may carry it, what the agent is told, and that the full gates are still judged (`docs/GUIDE.md`)

### U-4 A full test run that passes on any machine

Files: `apps/cli/src/cli_install.test.ts`
Depends on: none

- [x] T-17 [AC-8] Give the doctor test "where the folder is not on the PATH" a PATH of its own, so the full test run that judges this work passes where a `lilcaddie` launcher is installed (`apps/cli/src/cli_install.test.ts`)

### U-5 Scanner findings that were there before

Files: `packages/viewer/src/docs/site.ts`, `site/docs.html`, `site/index.html`
Depends on: none

- [x] T-22 [R-11] Suppress Semgrep's `missing-integrity` on the canonical link, which fetches nothing, in the front page and in the guide's generator, and write the guide page again from it; agreed by the owner on 2026-12-12 (`packages/viewer/src/docs/site.ts`)
