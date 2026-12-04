# The run's record travels with its commits — code review

## Scope

The uncommitted change on `idea/run-record-with-commit`, read line by
line: `packages/core/src/orchestrator/git_record.ts`,
`packages/core/src/engine/attach.ts`, `claims.ts`, `engine.ts`,
`packages/core/src/index.ts`, `packages/core/src/store/ledger.ts`;
`packages/harness/src/git_claim.ts`, `commands.ts`, `index.ts`;
`apps/cli/src/commands/claim.ts`, `bundle.ts`, `cli.ts`, `json.ts`; the six
test files; and the documents (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`,
`docs/ROADMAP.md`, four READMEs, the viewer's guide and how-to). Reviewed
against `spec.md`, `plan.md` and `architecture.md` of this run. The whole
suite was run in the phase before (exit 0, 2,529 tests).

## Findings

| ID  | Severity  | Where                                                                                     | Problem                                                                                                                                                                                                                                                                                                                                                                                                            | Recommendation                                                                                                                                                                                                                                                                                     |
| --- | --------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-1 | Important | `packages/core/src/orchestrator/git_record.ts:36-72`                                      | The file writes its own `git()` runner and its own `refused()`: the same program lookup, the same safe options, environment, no shell and the same shape of answer as `git()` and `failed()` in `git_copy.ts:57-92`, beside it. The safety rules for calling git are now written in two places, and `OBJECT_NAME` repeats `COMMIT_NAME` there.                                                                     | Export the runner, the error helper and the pattern from `git_copy.ts`, give the runner the two options the record calls need (text on standard input, a larger buffer), and call them.                                                                                                            |
| R-2 | Important | `apps/cli/src/commands/bundle.ts` (`claimLine`)                                           | An `invalid` outcome's reason is printed to the terminal as it is. Part of it comes from the attached record, which anyone who can push a ref can write: the run id a record gives for itself, its status, the kinds of its events. A record can therefore put control sequences on the screen of whoever runs the check, or in a CI log. The `--json` form marks the text untrusted; the plain form does nothing. | Take control characters out of a reason where it is made, and cut it to a fixed length, so that neither form can carry them. (Corrected after the review was first written: it named `forTerminal`, which rewords tool names and removes nothing.) Add a test with an escape sequence in a record. |
| R-3 | Important | `packages/core/src/engine/claims.ts:18`; `apps/cli/src/commands/bundle.ts` (`claimLines`) | `CLAIM_OUTCOMES` and `claimLines` are exported and no other file imports them.                                                                                                                                                                                                                                                                                                                                     | Do not export them.                                                                                                                                                                                                                                                                                |
| R-4 | Important | `attach.ts:41`; `git_claim.ts:99`; `git_record.ts:149`                                    | Three behaviours the change adds have no test: attaching a run this record does not have; `claim on` where a step that is not lilcaddie's stands and another is already kept; and a ref that holds something other than a text.                                                                                                                                                                                    | Add a test for each.                                                                                                                                                                                                                                                                               |
| R-5 | Minor     | `packages/core/src/engine/claims.ts:114`                                                  | `verifyClaims` starts git twice for each distinct run claimed. The number is bounded by the 1,000 commits a range may hold, each read is of a different object of at most 32 megabytes, and joining them into one git process would hold every record in memory at once.                                                                                                                                           | Leave as it is; the bound is the specification's.                                                                                                                                                                                                                                                  |
| R-6 | Minor     | `packages/harness/src/git_claim.ts:108-110`                                               | `installClaimStep` moves the repository's own step aside and then writes lilcaddie's. If the write fails, the repository's step is left moved aside and no step runs.                                                                                                                                                                                                                                              | Put the kept step back when the write fails, and pass the failure on.                                                                                                                                                                                                                              |
| R-7 | Minor     | `packages/core/src/orchestrator/git_record.ts:149`                                        | A ref under `refs/lilcaddie/runs/` that points at a commit or a tree is answered as `missing`. Nothing lilcaddie writes makes one, and the check fails either way.                                                                                                                                                                                                                                                 | Leave as it is, with the test R-4 asks for holding the answer.                                                                                                                                                                                                                                     |
| R-8 | Minor     | `packages/core/src/engine/attach.ts:39`                                                   | The message for a run the record does not have repeats the one in `bundle.ts:77` with another hint.                                                                                                                                                                                                                                                                                                                | Leave as it is: the hints differ on purpose.                                                                                                                                                                                                                                                       |

Looked for and not found: a cast of outside data (the record goes through
`parseBundle`, the two payloads read through schemas, the run ids in a
message through `isIdOf`); a range, a ref or a message file reaching a
shell (git is started with a list of arguments, the range after
`--end-of-options`); a read with no limit (1,000 commits, 32 megabytes, one
megabyte, each asked before reading); a write by the check; a comment that
tells the story of the change. `gitIn` was made exported in a file the plan
did not first list; the plan's unit now names it.

## Second visit

The work came back after the fixes. Read again: the whole of
`git_record.ts`, `claims.ts` and `git_claim.ts`, the changed lines of
`git_copy.ts` and `bundle.ts`, and the four tests added. The whole suite was
run in the phase before (exit 0, 2,533 tests).

- R-1 is fixed: `git_record.ts` starts git through `runGit` of `git_copy.ts`
  and refuses through `gitRefusal`; it has no `spawnSync` of its own.
- R-2 is fixed where the reason is made, in `claims.ts`, so the plain form
  and the `--json` form both carry a reason with no control characters and
  of at most 500 characters. A test holds it with an escape sequence in a
  record.
- R-3 is fixed: neither `CLAIM_OUTCOMES` nor `claimLines` is exported.
- R-4 is fixed: the three behaviours each have a test.
- R-6 is fixed: the kept step is put back if the write fails. No test
  brings that failure about.
- R-5, R-7 and R-8 are left, as recommended.

Three findings are new with the fixes, each Minor and each left:

| ID   | Severity | Where                                            | Problem                                                                                                                                                                                                    | Recommendation                                                                                                  |
| ---- | -------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| R-9  | Minor    | `packages/core/src/index.ts:45`                  | `index.ts` exports all of `git_copy.ts`, so `runGit`, `gitRefusal`, `COMMIT_NAME`, `GIT_MAX_BUFFER_BYTES` and `GitInput` are now names the package gives to others, though only `git_record.ts` uses them. | Leave for now; move the runner to a file of its own that the index does not export when a third caller appears. |
| R-10 | Minor    | `packages/core/src/orchestrator/git_record.ts`   | The record's git commands now wait up to the 10 minutes of the shared runner, where they waited 60 seconds.                                                                                                | Leave: each is a short local command, and a hung git is ended either way.                                       |
| R-11 | Minor    | `packages/core/src/engine/claims.ts` (`invalid`) | Control characters are taken out of a reason; format characters, such as the ones that turn the direction of text, are not.                                                                                | Leave, and say so in the security review: they cannot move the cursor or clear the screen.                      |

## Verdict

approve: R-1 to R-4 are fixed, and what is left is Minor.
