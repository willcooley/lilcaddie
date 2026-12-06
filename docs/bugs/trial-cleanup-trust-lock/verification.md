# A trial's cleanup fails when the trust record cannot be changed — verification

## Functional checks

A trial could not be run by hand in this session, and was not: making a trial repository installs hooks, which lilcaddie refuses to an agent (`E_HUMAN_ONLY`: "Refusing to install hooks from inside an agent process (CLAUDECODE is set)."), and `lilcaddie harness try` is a human-only command. What was observed is the fixed code run by its tests, which follow the report's steps with a stand-in for the harness's program, and that refusal itself. A person's own try is not done; it is, with `trusted.json.lock` created by hand in the lilcaddie directory while the trial runs: `node apps/cli/dist/lilcaddie.js harness try claude --keep`.

| Criterion | What I did                                                                                                                                                                                | What happened                                                                                                                             | Result |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-1      | Ran `runTrial > removes the trial repository and gives the result when the record of what was agreed to cannot be changed`: the lock is created while the trial runs, then the trial ends | The trial gave its result, `leftover` was `null`, and the temporary folder was empty                                                      | pass   |
| AC-2      | Ran `runTrial > reports why the trial failed part-way, not that the record of what was agreed to could not be changed`: the lock is created, then the trial throws                        | The error thrown was `stopped part-way`, and the temporary folder was empty                                                               | pass   |
| R-1       | Ran `runTrial > says the trial repository is still agreed to …` (lock held, `--keep`) and `cli_trial.test.ts`                                                                             | `stillAgreed` and `kept` were both the trial folder, `trusted.json` still named it; the printed line and the `--json` document carried it | pass   |

Neighbouring cases, each run by its test: no lock held (`names no repository as still agreed to when the trial repository was forgotten`: `stillAgreed` is `null`); the folder cannot be removed (`keeps the result and says where the folder was left when it cannot be removed`: passes as before); a trial that fails part-way with no lock (`removes the trial repository and forgets it when the trial fails part-way`: passes as before). `root-cause.md` lists no other place with the mistake; the tests of the record itself, `packages/core/src/project/trust.test.ts`, pass, 16 of 16.

## Visual checks

No user interface.

## Integration tests

`pnpm run test`, run in the run-tests phase after the last change to the code: exit code 0, 206 test files and 3215 tests passed, none failed. `pnpm verify` after it: exit code 0, 27 of 27 tasks. Run again by name in this phase: `packages/harness/src/trial.test.ts` 23 passed, `apps/cli/src/cli_trial.test.ts` 18 passed, `packages/core/src/project/trust.test.ts` 16 passed. The gate of this phase runs the whole command again.
