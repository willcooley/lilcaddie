# Gate evidence on the pull request — plan audit

## Spec coverage

| Criterion | Tasks                                                | Covered?      |
| --------- | ---------------------------------------------------- | ------------- |
| AC-1      | T-16, T-24, T-26, T-39, T-43, T-44, T-49, T-51, T-53 | yes           |
| AC-2      | T-8, T-27, T-28                                      | yes           |
| AC-3      | T-9, T-29                                            | yes           |
| AC-4      | T-10, T-11, T-30                                     | yes           |
| AC-5      | T-12, T-31                                           | yes           |
| AC-6      | T-13, T-31                                           | yes           |
| AC-7      | T-14, T-32                                           | yes           |
| AC-8      | T-15, T-33                                           | yes           |
| AC-9      | T-24                                                 | yes           |
| AC-10     | T-23, T-42                                           | yes (see F-4) |
| AC-11     | T-25, T-45, T-47, T-50, T-52, T-54, T-55, T-56       | yes           |
| AC-12     | T-46                                                 | yes (see F-5) |
| AC-13     | T-46                                                 | yes           |
| AC-14     | T-46                                                 | yes           |
| AC-15     | T-22, T-34                                           | yes           |
| AC-16     | T-39                                                 | yes           |
| AC-17     | T-38, T-45, T-53                                     | yes           |
| AC-18     | T-35                                                 | yes           |
| AC-19     | T-22, T-40                                           | yes (see F-2) |
| AC-20     | T-19, T-20, T-37, T-48, T-57                         | yes           |
| AC-21     | T-7, T-38                                            | yes           |
| AC-22     | T-36                                                 | yes           |
| AC-23     | T-4, T-5, T-6, T-17, T-41                            | yes           |
| AC-24     | T-41                                                 | yes           |
| AC-25     | T-6, T-41                                            | yes           |
| AC-26     | T-21                                                 | yes           |
| AC-27     | T-1, T-2                                             | yes           |
| AC-28     | T-1, T-3                                             | yes           |
| AC-29     | T-9, T-29                                            | yes           |
| AC-30     | T-9, T-29                                            | yes           |

## Architecture conformance

All tasks conform. Each unit's files are named by a component in
`architecture.md`, and no file is owned by two units. The three files the
plan creates (`packages/core/src/engine/run_evidence.ts`,
`apps/cli/src/commands/github.ts`, `apps/cli/src/commands/pr.ts`) each have a
line under "File placement" at the same path, naming a file that exists as
the one it copies (`residue.ts`, `wiring.ts`, `ci.ts`), and the file each
test goes in. The decisions are carried by tasks: D-1 and D-7 by T-19 and
T-24, D-2 by T-38 and T-45, D-3 by T-25 and T-47, D-4 by T-23, D-5 by T-1 to
T-3, D-6 by T-4 to T-6, D-8 and D-9 by T-28 and T-35, D-10 by T-11 and T-12,
D-11 by T-21, D-12 by T-37.

Risks in `impact.md` checked: each row of its table has a task or a
criterion, as the plan's "Review of inputs" lists them, and the numbers given
there are the right tasks.

No task writes again something "Relevant code" in `investigation.md` lists:
`span` and `fenced` are exported unchanged (T-27), the parse in `waiversUsed`
is exported and called, not copied (T-10), and `gateHistory`, `waiverTarget`,
`ledgerTip`, `currentRun`, `headCommit`, `resolveProgram`, `childEnv`,
`withoutSecrets`, `valueWithoutSecrets` and `truncate` are called. The
reading of `gh` in `packages/harness/flows/shared/gates/lib/pull-request.mjs`
is plain JavaScript that a package cannot import as typed code, so T-22 is
not a repetition of it.

Edges of the design: steps 1, 2, 5 and 7 of "Data flow" name the check of
what arrives from outside and steps 4 and 11 where the caller is judged;
the limits are named (5,000 gate results, 200 waivers, 200 approvals, 10
pages of 100 comments, 32 MiB of output, 30 seconds, 60,000 and 140
characters). Two answers are read without their check being named (F-3).

## Findings

| ID  | Severity | Where                                                                     | Problem                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Recommendation                                                                                                                                                                                                                                     |
| --- | -------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | `impact.md` "Files and modules touched"; `architecture.md` File placement | `impact.md` still places three things where the plan and the architecture do not: the `gh` module at `packages/core/src/project/github.ts` (now `apps/cli/src/commands/github.ts`), the function that words a verdict as a status in `packages/core/src/project/ci.ts` (now `ciStatus` in `apps/cli/src/commands/ci.ts`), and README lines in `packages/core/src/project/README.md` and `apps/cli/README.md` (now `apps/cli/src/commands/README.md`). The architecture says so for the first only. The plan and the architecture agree with each other. | The architecture's placement stands. Correct the three rows of `impact.md` when it is next edited; nothing in the plan changes.                                                                                                                    |
| F-2 | Minor    | `plan.md` T-20, T-22                                                      | T-20 says a failed call is decided by exit code and by parsing, and that anything but exit code 4 and a timeout is `E_FETCH`. `gh pr view` exits 1 both when the branch has no pull request and when GitHub refuses, so AC-19 and AC-20 can only be told apart by what `gh` printed, which T-22 does not say.                                                                                                                                                                                                                                           | In T-22, recognise "no pull request" by the words `no pull requests found`, as `packages/harness/flows/shared/gates/lib/pull-request.mjs:6` does; every other failure of that call goes to T-20. The tests fix a recorded answer with those words. |
| F-3 | Minor    | `architecture.md` Data flow steps 7 and 13                                | The answer of `gh api user` (step 7) and the answer of the status request (step 13) are data from outside, and the steps do not name where each is checked.                                                                                                                                                                                                                                                                                                                                                                                             | Parse each with a zod schema in `github.ts`, as the other answers are (rule D1 requires it in any case).                                                                                                                                           |
| F-4 | Minor    | `spec.md` AC-10; `architecture.md` Data flow step 10; `plan.md` T-42      | AC-10 asks for exactly one comment however many times evidence is posted. Step 10 says two posts at the same moment by one account can each create one, and T-42 only warns of the extra ones. Posts one after another do leave one comment.                                                                                                                                                                                                                                                                                                            | Keep it; the final audit lists it as a known limit of AC-10, and the guide says what the warning means.                                                                                                                                            |
| F-5 | Minor    | `plan.md` T-46                                                            | Read word for word, T-46 gives `success` to a verdict whose `pass` is false when no judged gate failed and none is marked as not judged (`judgeFolder` sets `pass` false too when a gate gave no result, `packages/core/src/project/ci.ts:131`). No path reaches that today.                                                                                                                                                                                                                                                                            | Give `success` only where the verdict's `pass` is true, and `error` to a verdict that did not pass without a failed gate. A test holds this.                                                                                                       |
| F-6 | Minor    | `plan.md` T-7, T-24, T-37; `architecture.md` Components                   | The fields of `RunEvidence`, what `putComment` returns and the shape of the `gh` member of `CliIo` are described in words, without names.                                                                                                                                                                                                                                                                                                                                                                                                               | The tests are written first and fix these shapes; `tests.md` states them for the build.                                                                                                                                                            |

## Verdict

pass: no Critical or Important finding is open; the six findings are Minor and none changes a decision the owner approved.
