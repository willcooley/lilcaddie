# Live run status in Clubhouse — plan audit

## Spec coverage

| Criterion | Tasks                                          | Covered? |
| --------- | ---------------------------------------------- | -------- |
| AC-1      | T-2, T-9, T-11, T-13, T-16, T-32               | yes      |
| AC-2      | T-2, T-8, T-32                                 | yes      |
| AC-3      | T-3, T-8, T-32                                 | yes      |
| AC-4      | T-3, T-14, T-15, T-17                          | yes      |
| AC-5      | T-3, T-12                                      | yes      |
| AC-6      | T-3, T-12                                      | yes      |
| AC-7      | T-4                                            | yes      |
| AC-8      | T-3                                            | yes      |
| AC-9      | T-7, T-32                                      | yes      |
| AC-10     | T-1                                            | yes      |
| AC-11     | T-1                                            | yes      |
| AC-12     | T-7                                            | yes      |
| AC-13     | T-7, T-15                                      | yes      |
| AC-14     | T-5, T-6, T-32                                 | yes      |
| AC-15     | T-1, T-10, T-33                                | yes      |
| AC-16     | T-6                                            | yes      |
| AC-17     | T-1, T-33                                      | yes      |
| AC-18     | T-7                                            | yes      |
| AC-19     | T-7, T-11, T-12, T-13, T-14, T-16, T-17        | yes      |
| AC-20     | T-34                                           | yes      |
| AC-21     | T-34                                           | yes      |
| AC-22     | T-34                                           | yes      |
| AC-23     | T-26                                           | yes      |
| AC-24     | T-27                                           | yes      |
| AC-25     | T-20, T-26, T-27, T-28, T-29, T-35             | yes      |
| AC-26     | T-18, T-24                                     | yes      |
| AC-27     | T-20                                           | yes      |
| AC-28     | T-20                                           | yes      |
| AC-29     | T-18                                           | yes      |
| AC-30     | T-21, T-35                                     | yes      |
| AC-31     | T-26                                           | yes      |
| AC-32     | T-28                                           | yes      |
| AC-33     | T-19, T-20, T-25, T-26, T-28                   | yes      |
| AC-34     | T-22, T-23, T-25, T-28, T-29, T-30, T-31, T-35 | yes      |
| AC-35     | T-22                                           | yes      |
| AC-36     | T-31                                           | yes      |
| AC-37     | T-31                                           | yes      |
| AC-38     | T-34                                           | yes      |

After the audit, while the tests were written, T-10 and T-15 changed: a checkout just made for a run is never linked, and `device approve` serves the sandbox's own record. The coverage above was read again and holds; T-10 now serves AC-15. The audit took it that no checkout in the sandbox is linked; one can be, and since the first review T-42 sends there too.

AC-20 to AC-22 and AC-36 to AC-38 are delivered by the server as it is; their tasks write that down, and the server's tests prove it.

## Architecture conformance

All tasks conform: each names a file listed under "Components", and the one new file, `apps/clubhouse-web/src/app/keep_up.ts`, has its line under "File placement".

## Findings

| ID  | Severity | Where                       | Problem                                                                                                                                                                                | Recommendation                                                  |
| --- | -------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| F-1 | Minor    | architecture.md "Data flow" | A run started by the driver inside the sandbox is queued where that checkout is linked, and no task sent for it. The audit said that none is linked there, which is wrong: one can be. | Answered since by T-42, which sends as the driver starts a run. |
| F-2 | Minor    | plan.md T-7                 | Every phase of a run warns that records wait while a server is away, which can tire the reader.                                                                                        | Look at the wording in the review; AC-19 asks for it.           |
| F-3 | Minor    | spec.md AC-14               | A record too large to send within 2 seconds goes only when the run ends.                                                                                                               | Say it in the guide with T-32.                                  |

## Verdict

pass: every criterion has a task, and no finding is Critical or Important.
