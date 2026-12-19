# Flow sizing — audit

## Traceability

Each test file named is in `apps/cli/src/`, `packages/harness/src/`,
`packages/core/src/engine/` or `packages/viewer/src/docs/`; `tests.md` names
the test for each criterion. Rows AC-1 to AC-11, AC-13 to AC-16 and AC-21 to
AC-24 were verified by hand with the built command line; the rest through
tests that drive the real engine, because judging a gate in a throwaway
repository needs `lilcaddie trust`, which is a person's.

| Criterion | Tasks                                                                                                     | Tests                                                                             | Verified by                                   | Met? |
| --------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------- | ---- |
| AC-1      | T-25                                                                                                      | setup.test.ts; cli.test.ts                                                        | verification.md, functional checks, row AC-1  | yes  |
| AC-2      | T-25                                                                                                      | setup.test.ts; cli.test.ts                                                        | verification.md, functional checks, row AC-2  | yes  |
| AC-3      | T-25                                                                                                      | setup.test.ts; cli.test.ts                                                        | verification.md, functional checks, row AC-3  | yes  |
| AC-4      | T-25, T-29                                                                                                | setup.test.ts                                                                     | verification.md, functional checks, row AC-4  | yes  |
| AC-5      | T-28                                                                                                      | setup.test.ts; cli.test.ts                                                        | verification.md, functional checks, row AC-5  | yes  |
| AC-6      | T-29, T-39                                                                                                | setup.test.ts                                                                     | verification.md, functional checks, row AC-6  | yes  |
| AC-7      | T-25                                                                                                      | setup.test.ts; cli.test.ts                                                        | verification.md, functional checks, row AC-7  | yes  |
| AC-8      | T-26                                                                                                      | setup.test.ts; cli.test.ts                                                        | verification.md, functional checks, row AC-8  | yes  |
| AC-9      | T-27                                                                                                      | setup.test.ts; cli.test.ts                                                        | verification.md, functional checks, row AC-9  | yes  |
| AC-10     | T-27, T-38, T-52                                                                                          | setup.test.ts; cli.test.ts                                                        | verification.md, functional checks, row AC-10 | yes  |
| AC-11     | T-26                                                                                                      | setup.test.ts; cli.test.ts                                                        | verification.md, functional checks, row AC-11 | yes  |
| AC-12     | T-26 (the plan gives AC-12 no task of its own: the gate already behaves so, and T-26 empties the command) | flows.test.ts (the gate passes over an empty command and says which were not run) | verification.md, functional checks, row AC-12 | yes  |
| AC-13     | T-30, T-40, T-53                                                                                          | cli.test.ts                                                                       | verification.md, functional checks, row AC-13 | yes  |
| AC-14     | T-31, T-54                                                                                                | cli.test.ts; cli_start_worktree.test.ts                                           | verification.md, functional checks, row AC-14 | yes  |
| AC-15     | T-30                                                                                                      | cli.test.ts                                                                       | verification.md, functional checks, row AC-15 | yes  |
| AC-16     | T-30, T-41                                                                                                | cli.test.ts; cli_start_worktree.test.ts                                           | verification.md, functional checks, row AC-16 | yes  |
| AC-17     | T-1, T-2, T-3, T-4, T-7, T-10, T-11                                                                       | flows_quick.test.ts; gate_change_size.test.ts; engine_run_changes.test.ts         | verification.md, functional checks, row AC-17 | yes  |
| AC-18     | T-7, T-10                                                                                                 | flows_quick.test.ts; gate_change_size.test.ts                                     | verification.md, functional checks, row AC-18 | yes  |
| AC-19     | T-6, T-10, T-49, T-50                                                                                     | flows_quick.test.ts; gate_change_size.test.ts; engine_run_changes.test.ts         | verification.md, functional checks, row AC-19 | yes  |
| AC-20     | T-2, T-4, T-5, T-8, T-9, T-51                                                                             | flows_quick.test.ts; gate_change_size.test.ts; engine_run_changes.test.ts         | verification.md, functional checks, row AC-20 | yes  |
| AC-21     | T-23, T-24                                                                                                | flows_task.test.ts; flows.test.ts                                                 | verification.md, functional checks, row AC-21 | yes  |
| AC-22     | T-13, T-24                                                                                                | flows_task.test.ts                                                                | verification.md, functional checks, row AC-22 | yes  |
| AC-23     | T-21                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-23 | yes  |
| AC-24     | T-22                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-24 | yes  |
| AC-25     | T-13                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-25 | yes  |
| AC-26     | T-14                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-26 | yes  |
| AC-27     | T-15                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-27 | yes  |
| AC-28     | T-16                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-28 | yes  |
| AC-29     | T-16                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-29 | yes  |
| AC-30     | T-17                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-30 | yes  |
| AC-31     | T-17                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-31 | yes  |
| AC-32     | T-12, T-18, T-43                                                                                          | flows_task.test.ts                                                                | verification.md, functional checks, row AC-32 | yes  |
| AC-33     | T-18, T-45                                                                                                | flows_task.test.ts                                                                | verification.md, functional checks, row AC-33 | yes  |
| AC-34     | T-19, T-42                                                                                                | flows_task.test.ts                                                                | verification.md, functional checks, row AC-34 | yes  |
| AC-35     | T-19                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-35 | yes  |
| AC-36     | T-20, T-44                                                                                                | flows_task.test.ts                                                                | verification.md, functional checks, row AC-36 | yes  |
| AC-37     | T-21                                                                                                      | flows_task.test.ts                                                                | verification.md, functional checks, row AC-37 | yes  |
| AC-38     | T-32, T-33, T-36, T-48                                                                                    | flows_documents.test.ts                                                           | verification.md, functional checks, row AC-38 | yes  |
| AC-39     | T-33, T-35, T-36, T-37, T-46                                                                              | flows_documents.test.ts; docs.test.ts                                             | verification.md, functional checks, row AC-39 | yes  |
| AC-40     | T-34, T-47                                                                                                | flows_documents.test.ts                                                           | verification.md, functional checks, row AC-40 | yes  |

Checked that what was verified is what each criterion says. Three rows need a
word:

- **AC-12** has no task that changes the scanner gate, because the gate
  already judged only the scanners whose command is set. What this run built
  is the cause (T-26 empties the command), and the test and the verification
  are of the gate itself.
- **AC-33** says the run is sent back to its `build` phase. It is, by way of
  the `tests` phase: a review that does not approve returns the run to
  `tests`, which passes on a return visit, and the run is then in `build`.
  The test and the verification observe exactly that route. I count the
  criterion met, since the run does return to `build` and nothing passes
  review meanwhile; the owner may read the words more strictly. See Deviations.
- **AC-25 to AC-37** are verified by tests only. No model has worked the
  `task` flow, and the guide's status table says so (AC-40).

Coherent with the architecture: D-1 (quick is the default, `task` is started
by name, a gate measures the size); D-2 (the starting tree is in the payload
of `run.started`, `packages/core/src/engine/runs.ts`; the `events` table is
unchanged); D-3 (`runChanges()` is beside `changes()`, whose meaning is
unchanged, `packages/core/src/loop/gates.ts`); D-4 (`since: "run"` in the
loop, with the per-phase fallback said in the gate's message); D-5 (`task` is
built with `emit` and the shared phase builders, with one `check` phase and
three documents); D-6 (only the command line's `start` has a default;
`loop_start` still requires a loop); D-7 (`init` and `setup` leave a missing
scanner out; `flow install` by hand is as it was).

## Deviations

From the plan and the architecture:

1. **A failed `task` review returns through `tests`, not straight to `build`**
   (AC-33, review finding R-4). The shared `emit` wires every flow's failed
   review to the tests phase, so that a reviewer's finding about a test can be
   answered where tests may be edited. Kept, by decision `d_mxtm84pbdb8e9a`.
2. **A sixth work unit, U-6, was added during the first rework** (`turbo.json`
   and `packages/viewer/src/docs/sections/howto.ts`), for review findings R-9
   and R-10: the new documents test read two files turbo did not count as its
   inputs, and one guide section did not name `runChanges()`.
3. **Tasks T-38 to T-54 were added after the plan was audited**, one or more
   for each review finding. The plan's first 37 tasks are as audited.
4. **Three existing tests that list the shipped flows were corrected in a
   return visit to the tests phase**, not foreseen by the plan: once `task`
   existed, `flows.test.ts`, `flows_trace.test.ts` and
   `gate_citations_resolve.test.ts` each needed it in their lists.
5. **The run went back to the tests phase three times**: once for those three
   tests, and once after each of the first two reviews.

Review findings (three reviews, each by a session that did not write the
code; the third approves):

| Finding | Severity            | How it was resolved                                                                                                                             |
| ------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| R-1     | Important           | Resolved (T-38): the printed command carries every variable `init` set, so it changes only what it names                                        |
| R-2     | Important           | Resolved (T-39): `setup` says how to install `quick` where the project has none                                                                 |
| R-3     | Important           | Resolved (T-40): a `start` with neither a loop nor a goal is a usage error and starts nothing                                                   |
| R-4     | Important           | Kept by decision `d_mxtm84pbdb8e9a` (T-45): deviation 1 above; the review skill and the test now say the route                                  |
| R-5     | Important           | Resolved (T-42): the build skill says what to do when the run came back from `check`                                                            |
| R-6     | Important           | Resolved (T-51): a `since` the gate does not know is not judged and does not pass                                                               |
| R-7     | Important           | Resolved (T-50): tests hold the `runChanges` key of a `lilcaddie gate test` case                                                                |
| R-8     | Important           | Resolved (T-40, T-54): the default and its refusal are tested on the `--worktree` path                                                          |
| R-9     | Important           | Resolved (T-48, unit U-6): turbo counts the README and the guide as inputs of the harness tests                                                 |
| R-10    | Minor               | Resolved (T-46, T-49): the guide and the dashboard guide name `runChanges()`                                                                    |
| R-11    | Minor               | Resolved (T-41, T-46): the usage line is `start [<loop>]` in the command and the guide                                                          |
| R-12    | Minor               | Resolved (T-43): each flow names its reviewer instruction files; the generator no longer tests for the name `feature`                           |
| R-13    | Minor               | Resolved (T-44): the generator fails when the wording `task` replaces in the ship phase is gone                                                 |
| R-14    | Minor, pre-existing | Open, by decision (T-47): the guide still says `quick` has not been run by a model; the run that did so is on a branch not yet in `develop`     |
| R-15    | Important           | Resolved (T-52): `forcedInstall` is no longer exported                                                                                          |
| R-16    | Important           | Resolved (T-54): tests compare the whole printed line for `quick` and `feature`                                                                 |
| R-17    | Minor               | Resolved (T-54): no test name carries a review id                                                                                               |
| R-18    | Minor               | Resolved (T-53): the usage error says a goal starts `quick` "where the project has it"                                                          |
| R-19    | Minor               | Open, for the owner: `init` and `setup` print the command that changes the test command for `quick` only, while `feature` runs the same command |

Every Critical and Important finding is resolved or, for R-4, kept by a
recorded decision; none is open. Also recorded for the owner and not fixed in
this run: security finding SEC-1 (Low: a printed `--set` value is not escaped
if it holds a double quote); `setup` in a project with no `feature` loop still
suggests `start feature`; and the unrelated `hook_server.test.ts` timeout,
which failed two of five whole runs of `pnpm verify` here and passed the rest.

## Verdict

pass: every criterion has a task, a test and a verification that I can point to, and no Critical or Important review finding is open.
