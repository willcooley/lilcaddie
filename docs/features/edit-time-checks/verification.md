# Edit-time checks — verification

## Functional checks

Two kinds of check. "Tried" rows were done by hand on 2026-12-12: a throwaway project in a temporary folder with a loop of one phase (a grep gate `no-todo` marked quick, and an evidence gate), a live run, and the post-tool hook called from the source with the payload Claude Code sends for an `Edit`. "Test" rows rest on the named test, which calls the same hook the same way. Not tried: a real harness session, where the harness itself starts the hook.

| Criterion | What I did                                                                                      | What happened                                                                                                                          | Result |
| --------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-1      | Tried: sent the hook an `Edit` of `src/a.ts`, which holds `// TODO later`                       | The reply's added context named the file and line the gate matched                                                                     | pass   |
| AC-2      | Tried: read that reply                                                                          | `[no-todo] Remove these matches of /TODO/:` and `src/a.ts:1: // TODO later`, under the one-line header                                 | pass   |
| AC-3      | Tried: sent an `Edit` of `src/clean.ts`                                                         | The reply's output was null                                                                                                            | pass   |
| AC-4      | Tried: read the run's attempt before and after the two calls                                    | 0 before, 0 after                                                                                                                      | pass   |
| AC-5      | Tried: read the count of gate evaluations before and after                                      | 0 before, 0 after                                                                                                                      | pass   |
| AC-6      | Tried: read the run's phase and status before and after                                         | `do`, `active` both times                                                                                                              | pass   |
| AC-7      | Tried: read the run's activity                                                                  | One `gate:quick-check` row, `ok` false, actor `harness:claude`, with the gate, the file and what was found; none for the clean file    | pass   |
| AC-8      | Tried: had the gates judged in full after the quick checks                                      | Both gates were judged: `no-todo` false, `proof` false                                                                                 | pass   |
| AC-9      | Tried: the same edit in a project whose phase has no gate marked quick                          | Output null                                                                                                                            | pass   |
| AC-10     | Test: "runs no quick check when no run is live"                                                 | Passes                                                                                                                                 | pass   |
| AC-11     | Test: "runs no quick check for a file outside the repository"; "… after a tool that only reads" | Pass                                                                                                                                   | pass   |
| AC-12     | Test, with a given clock: the two-file and the one-file cases                                   | Pass. Not seen with a real slow read; under a fixed `LILCADDIE_NOW` the default clock does not move, so no check times out there (R-6) | pass   |
| AC-13     | Tried: broke the loop file, then sent the `Edit`                                                | Output null; the test beside it shows the failed round is recorded                                                                     | pass   |
| AC-14     | Test: "gives the checks the first 50 files of one tool call and says how many were left out"    | Passes                                                                                                                                 | pass   |
| AC-15     | Test: "shortens quick-check text longer than 4,000 characters and says so"                      | Passes                                                                                                                                 | pass   |
| AC-16     | Test: the three cases of "a gate marked as a quick check" in `definition.test.ts`               | Pass; the refusal names the gate and the phase                                                                                         | pass   |
| AC-17     | Test: "tells the agent the same in monitor mode"                                                | Passes                                                                                                                                 | pass   |
| AC-18     | Tried: read `src/a.ts` after the finding                                                        | Still `// TODO later`                                                                                                                  | pass   |

Time of one post-tool call, mean of 20 on this machine while other sessions were working on it (R-12): 22.3 ms with no run, 20.7 ms with a live run and no gate marked quick, 21.5 ms with a live run and one quick gate on a clean file. The call was not timed on `develop`, so the time this change adds is not isolated; the three figures do not differ by more than their noise.

The three harness tests that timed out in some full runs (R-13) pass when run by themselves: 175 of 175 in `hook_server.test.ts`, `flows.test.ts` and `flows_pr_sync.test.ts`.

## Visual checks

No user interface.

## Integration tests

`pnpm run test`, the project's one test command, run four times on 2026-12-12 while other agent sessions used the machine. No run exited 0: each failed on one test, a different one each time, each by a timeout or a reset connection, and each passes when its file is run alone (`cli_install.test.ts` before its PATH was stubbed; `applications.test.ts:188`; `instructions.test.ts:1141`; `hook_server.test.ts:168`). The last run: exit 1; shared 101 passed, mcp 90, cli 678, core 1373 and 1 skipped, viewer 310, harness 1177 passed and 1 failed. The feature's own files: core `src/loop` 155 passed, harness hook tests 90 passed.
