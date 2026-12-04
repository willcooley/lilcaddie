# The run's record travels with its commits — verification

What was run: this tree's tests, which make real git repositories and real
commits on this Windows machine, one of them a real `git commit` through
the installed step; and, from the built command line, the read-only
`bundle check` in this worktree.

What was not run: `lilcaddie claim on`, `claim off` and `bundle attach` as
commands typed at a terminal. They are for a person, and I did not run
them from this session; the tests run the same code in-process, as a
person and as an agent. **No record has been pushed to or fetched from a
remote, no code host has squashed or rebased a claiming commit, no CI job
has run the check, and nothing was tried on macOS or Linux.**

A person can try it, from a checkout with a completed run, with Node 22.18
or newer:

```sh
node apps/cli/dist/lilcaddie.js claim on
node apps/cli/dist/lilcaddie.js bundle attach <run-id>
node apps/cli/dist/lilcaddie.js bundle check origin/develop..HEAD
```

## Functional checks

| Criterion         | What I did                                                                                                          | What happened                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| AC-1, AC-2        | `cli_claim.test.ts`: a real `git commit` with the step installed, with a live run and with none                     | The commit's message carries `LilCaddie-Run: <run-id>` with a live run, and is as written with none                           |
| AC-3              | `git_claim.test.ts`, `cli_claim.test.ts`: a message that already carries the line                                   | Left as written                                                                                                               |
| AC-4, AC-5        | `git_claim.test.ts`: a step of the repository's own, then on, then off                                              | Kept and run first; put back as it was by off                                                                                 |
| AC-6, AC-12       | `cli_claim.test.ts`, `cli_attach.test.ts` as an agent                                                               | Refused, nothing changed, nothing written                                                                                     |
| AC-7              | A file outside the git folder, one past a megabyte, no file, no project                                             | Exit 0, nothing changed                                                                                                       |
| AC-8, AC-9, AC-14 | `attach.test.ts`, `cli_attach.test.ts`: a completed run attached                                                    | The record is under `refs/lilcaddie/runs/<run-id>`, names the commits since the start, no branch moved, the push line printed |
| AC-10, AC-25      | `git_record.test.ts`: one commit past a small limit; the constants read                                             | Refused naming the limit; 500 and 1,000 are the constants. Histories of 501 and 1,001 commits were not built                  |
| AC-11             | A run that is still active                                                                                          | Refused, saying `active`, nothing written                                                                                     |
| AC-13             | Attached twice                                                                                                      | The second record replaces the first                                                                                          |
| AC-15 to AC-19    | `claims.test.ts`: verified, missing, invalid (changed, not a bundle, another run, not completed, unsigned), unnamed | One outcome per claim, each with its reason                                                                                   |
| AC-20 to AC-23    | `cli_attach.test.ts`                                                                                                | Exit 0 when verified; 2 on missing or invalid; unnamed is 0, and 2 with `--strict`; unclaimed is counted only                 |
| AC-23             | Built command line: `bundle check HEAD~3..HEAD` in this worktree                                                    | "No commit in the range claims a run." and "3 commits in the range claim no run."; exit 0                                     |
| AC-24             | Built command line: `bundle check HEAD~2..HEAD --json`; and the test with an invalid record                         | One document, `lilcaddie.bundle-check/1`, `ok: true`, `unclaimed: 2`; a reason is marked as untrusted text                    |
| AC-26             | Built command line: `bundle check no-such..HEAD`                                                                    | "git cannot resolve "no-such..HEAD" as a range of commits here.", with what to do; exit 1                                     |
| AC-27             | A record one byte past the limit                                                                                    | `invalid`, not read                                                                                                           |
| AC-28             | The refs, the status and the ledger before and after a check                                                        | The same                                                                                                                      |
| R-2 (review)      | A record whose run id carries an escape sequence                                                                    | The reason has a space where the escape was                                                                                   |

## Visual checks

No user interface.

## Integration tests

`pnpm run verify` exits 0 after the last change to the code: 2,533 tests
pass (shared 85, core 1,028, harness 667, command line 503, MCP server 75,
viewer 175). `cli_claim.test.ts` holds the one end-to-end path: git itself
runs the installed step, which runs the built `lilcaddie claim add`.
