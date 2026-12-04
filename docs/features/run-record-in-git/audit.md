# The run's record travels with its commits — audit

## Traceability

"By test" under "Verified by" means the row of `verification.md` that names
the criterion. The three commands that are a person's were not typed at a
terminal by the agent that built them.

| Criterion | Tasks                                                          | Tests                                                                     | Verified by                                    | Met? |
| --------- | -------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------- | ---- |
| AC-1      | T-19, T-23, T-24, T-25, T-30, T-33                             | git_claim.test.ts; cli_claim.test.ts                                      | verification.md, AC-1, a real commit           | yes  |
| AC-2      | T-23, T-24                                                     | cli_claim.test.ts                                                         | verification.md, AC-2, a real commit           | yes  |
| AC-3      | T-23                                                           | git_claim.test.ts; cli_claim.test.ts                                      | verification.md, AC-3, by test                 | yes  |
| AC-4      | T-19                                                           | git_claim.test.ts; cli_claim.test.ts                                      | verification.md, AC-4, by test                 | yes  |
| AC-5      | T-21, T-25                                                     | git_claim.test.ts; cli_claim.test.ts                                      | verification.md, AC-5, by test                 | yes  |
| AC-6      | T-25                                                           | cli_claim.test.ts                                                         | verification.md, AC-6, by test                 | yes  |
| AC-7      | T-22, T-24                                                     | git_claim.test.ts; cli_claim.test.ts                                      | verification.md, AC-7, by test                 | yes  |
| AC-8      | T-2, T-6, T-11, T-17, T-18, T-20, T-26, T-31, T-33, T-34, T-35 | git_record.test.ts; attach.test.ts; git_claim.test.ts; cli_attach.test.ts | verification.md, AC-8, by test                 | yes  |
| AC-9      | T-1, T-7, T-9, T-10                                            | git_record.test.ts; attach.test.ts                                        | verification.md, AC-9, by test                 | yes  |
| AC-10     | T-1, T-9                                                       | git_record.test.ts                                                        | verification.md, AC-10, with a small limit     | yes  |
| AC-11     | T-8, T-26                                                      | attach.test.ts; cli_attach.test.ts                                        | verification.md, AC-11, by test                | yes  |
| AC-12     | T-5, T-12, T-26                                                | git_record.test.ts; attach.test.ts; cli_attach.test.ts                    | verification.md, AC-12, by test                | yes  |
| AC-13     | T-2, T-11                                                      | git_record.test.ts; attach.test.ts                                        | verification.md, AC-13, by test                | yes  |
| AC-14     | T-26, T-36                                                     | cli_attach.test.ts                                                        | verification.md, AC-14, by test                | yes  |
| AC-15     | T-4, T-16, T-17, T-27, T-32, T-33                              | git_record.test.ts; claims.test.ts; cli_attach.test.ts                    | verification.md, AC-15 to AC-19, by test       | yes  |
| AC-16     | T-13, T-15                                                     | claims.test.ts                                                            | verification.md, AC-15 to AC-19, by test       | yes  |
| AC-17     | T-3, T-14                                                      | git_record.test.ts; claims.test.ts                                        | verification.md, AC-15 to AC-19, by test       | yes  |
| AC-18     | T-13, T-38                                                     | claims.test.ts                                                            | verification.md, AC-15 to AC-19, by test       | yes  |
| AC-19     | T-13                                                           | claims.test.ts                                                            | verification.md, AC-15 to AC-19, by test       | yes  |
| AC-20     | T-27                                                           | cli_attach.test.ts                                                        | verification.md, AC-20 to AC-23, by test       | yes  |
| AC-21     | T-27                                                           | cli_attach.test.ts                                                        | verification.md, AC-20 to AC-23, by test       | yes  |
| AC-22     | T-27                                                           | cli_attach.test.ts                                                        | verification.md, AC-20 to AC-23, by test       | yes  |
| AC-23     | T-4, T-16                                                      | git_record.test.ts; claims.test.ts; cli_attach.test.ts                    | verification.md, AC-23, the built command line | yes  |
| AC-24     | T-29                                                           | cli_attach.test.ts                                                        | verification.md, AC-24, the built command line | yes  |
| AC-25     | T-4                                                            | git_record.test.ts                                                        | verification.md, AC-25, with a small limit     | yes  |
| AC-26     | T-4                                                            | git_record.test.ts; cli_attach.test.ts                                    | verification.md, AC-26, the built command line | yes  |
| AC-27     | T-3, T-14                                                      | git_record.test.ts; claims.test.ts                                        | verification.md, AC-27, by test                | yes  |
| AC-28     | T-16, T-28                                                     | claims.test.ts; cli_attach.test.ts                                        | verification.md, AC-28, by test                | yes  |

## Deviations

What a reader should hold against the "yes" above:

- **Tried on one Windows machine, in repositories the tests make.** No
  record has been pushed to or fetched from a remote, no code host has
  squashed or rebased a claiming commit, no CI job has run the check, and
  nothing was tried on macOS or Linux. The step is a POSIX shell script;
  that it runs under git on those systems is expected, not seen.
- `claim on`, `claim off` and `bundle attach` are a person's commands. They
  were run in-process by tests, never typed at a terminal by the agent.
- AC-10 and AC-25: the limits are tested one past a small number, and the
  constants are held at 500 and 1,000. Histories that long were not built.
- AC-16: a record in which no person acted has nothing signed and is
  `verified` on its hashes alone, so anyone who can push a ref can write one
  (`security.md`, SEC-1). The guide says so. It is the one thing here the
  owner should decide whether to accept.
- A failed write of the step after the repository's own was moved puts the
  old one back; no test brings that failure about.

Built differently from the plan or the architecture:

- `packages/harness/src/commands.ts` was changed outside the plan's first
  units: its `git` helper is exported as `gitIn`. The plan's unit now names
  it.
- After the review, `packages/core/src/orchestrator/git_copy.ts` joined the
  first unit: its git runner is exported and shared, which also makes five
  of its names part of what the package gives to others (review, R-9), and
  gives the record's git commands the runner's limit of 10 minutes where
  they had 60 seconds (R-10).
- `claim add` opens the whole project to find the live run, where the
  architecture spoke of reading the record alone.
- This is the first time lilcaddie writes into a repository's git hooks
  folder. Only a person can turn it on, and `claim off` undoes it.

## Verdict

pass: every criterion is met by a task, a test and a check, with the limits above said plainly.
