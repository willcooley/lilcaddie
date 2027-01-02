# Clubhouse run documents — audit

## Traceability

| Criterion | Tasks                              | Tests                                                            | Verified by                                       | Met? |
| --------- | ---------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------- | ---- |
| AC-1      | T-7, T-33, T-35, T-78, T-79, T-82  | setting.test.ts; cli_clubhouse.test.ts                           | verification.md, functional check AC-1 (by test)  | yes  |
| AC-2      | T-7, T-35                          | setting.test.ts; cli_clubhouse.test.ts                           | verification.md, functional check AC-2 (by test)  | yes  |
| AC-3      | T-6                                | setting.test.ts; send_documents.test.ts                          | verification.md, functional check AC-3            | yes  |
| AC-4      | T-8, T-35                          | setting.test.ts; cli_clubhouse.test.ts                           | verification.md, functional check AC-4            | yes  |
| AC-5      | T-9, T-35                          | setting.test.ts; cli_clubhouse.test.ts                           | verification.md, functional check AC-5 (by test)  | yes  |
| AC-6      | T-25, T-77, T-79                   | send_documents.test.ts                                           | verification.md, functional check AC-6            | yes  |
| AC-7      | T-27                               | send_documents.test.ts                                           | verification.md, functional check AC-7            | yes  |
| AC-8      | T-25                               | send_documents.test.ts                                           | verification.md, functional check AC-8            | yes  |
| AC-9      | T-33, T-37                         | cli_clubhouse.test.ts                                            | verification.md, functional check AC-9            | yes  |
| AC-51     | T-36                               | cli_clubhouse.test.ts                                            | verification.md, functional check AC-51 (by test) | yes  |
| AC-10     | T-1, T-33, T-34, T-40, T-86        | run_documents.test.ts                                            | verification.md, functional check AC-10           | yes  |
| AC-11     | T-2, T-40                          | run_documents.test.ts                                            | verification.md, functional check AC-11           | yes  |
| AC-12     | T-3, T-40                          | run_documents.test.ts                                            | verification.md, functional check AC-12           | yes  |
| AC-13     | T-16                               | document_set.test.ts                                             | verification.md, functional check AC-13           | yes  |
| AC-14     | T-17                               | document_set.test.ts                                             | verification.md, functional check AC-14           | yes  |
| AC-15     | T-4, T-18                          | document_set.test.ts                                             | verification.md, functional check AC-15           | yes  |
| AC-16     | T-5, T-19                          | document_set.test.ts                                             | verification.md, functional check AC-16           | yes  |
| AC-17     | T-21, T-77, T-81                   | send_documents.test.ts                                           | verification.md, functional check AC-17           | yes  |
| AC-18     | T-24, T-33, T-38, T-78             | document_set.test.ts; cli_clubhouse.test.ts                      | verification.md, functional check AC-18           | yes  |
| AC-52     | T-21                               | document_set.test.ts; send_documents.test.ts                     | verification.md, functional check AC-52           | yes  |
| AC-53     | T-85, T-20                         | document_set.test.ts                                             | verification.md, functional check AC-53           | yes  |
| AC-49     | T-22                               | document_set.test.ts                                             | verification.md, functional check AC-49           | yes  |
| AC-19     | T-15, T-26, T-80                   | send_documents.test.ts                                           | verification.md, functional check AC-19           | yes  |
| AC-50     | T-10, T-14, T-28                   | send_documents.test.ts                                           | verification.md, functional check AC-50           | yes  |
| AC-20     | T-23                               | send_documents.test.ts                                           | verification.md, functional check AC-20           | yes  |
| AC-21     | T-30                               | send_documents.test.ts                                           | verification.md, functional check AC-21           | yes  |
| AC-22     | T-12, T-31                         | send_documents.test.ts                                           | verification.md, functional check AC-22           | yes  |
| AC-23     | T-29                               | send_documents.test.ts                                           | verification.md, functional check AC-23 (by test) | yes  |
| AC-24     | T-10, T-11, T-12, T-13, T-32, T-39 | send_documents.test.ts; store.test.ts; cli_clubhouse.test.ts     | verification.md, functional check AC-24           | yes  |
| AC-25     | T-26                               | send_documents.test.ts                                           | verification.md, functional check AC-25           | yes  |
| AC-26     | T-41, T-50, T-56, T-63, T-83       | SendingDocumentsTest.kt; SchemaTest.kt                           | verification.md, functional check AC-26           | yes  |
| AC-27     | T-41, T-50                         | SendingDocumentsTest.kt                                          | verification.md, functional check AC-27           | yes  |
| AC-28     | T-43, T-44, T-51, T-56, T-58       | SendingDocumentsTest.kt                                          | verification.md, functional check AC-28           | yes  |
| AC-29     | T-52, T-59                         | SendingDocumentsTest.kt                                          | verification.md, functional check AC-29           | yes  |
| AC-30     | T-44, T-45, T-48, T-58, T-83       | SendingDocumentsTest.kt                                          | verification.md, functional check AC-30           | yes  |
| AC-31     | T-46, T-47                         | SendingDocumentsTest.kt                                          | verification.md, functional check AC-31           | yes  |
| AC-32     | T-49                               | SendingDocumentsTest.kt                                          | verification.md, functional check AC-32           | yes  |
| AC-33     | T-53, T-83                         | SendingDocumentsTest.kt; DocumentQuotaTest.kt                    | verification.md, functional check AC-33           | yes  |
| AC-34     | T-43, T-53, T-59                   | SendingDocumentsTest.kt; DocumentQuotaTest.kt                    | verification.md, functional check AC-34           | yes  |
| AC-35     | T-57                               | SendingDocumentsTest.kt                                          | verification.md, functional check AC-35           | yes  |
| AC-36     | T-41, T-42, T-54, T-60, T-69       | ReadingDocumentsTest.kt; run_documents.test.ts                   | verification.md, functional check AC-36           | yes  |
| AC-37     | T-54, T-60                         | ReadingDocumentsTest.kt                                          | verification.md, functional check AC-37           | yes  |
| AC-38     | T-42, T-55, T-61                   | ReadingDocumentsTest.kt                                          | verification.md, functional check AC-38           | yes  |
| AC-39     | T-62                               | MembersDocumentsTest.kt                                          | verification.md, functional check AC-39           | yes  |
| AC-40     | T-64                               | ReadingDocumentsTest.kt                                          | verification.md, functional check AC-40           | yes  |
| AC-41     | T-60, T-64                         | ReadingDocumentsTest.kt                                          | verification.md, functional check AC-41           | yes  |
| AC-42     | T-60                               | ReadingDocumentsTest.kt                                          | verification.md, functional check AC-42           | yes  |
| AC-43     | T-65, T-67, T-69, T-76, T-84       | clubhouse_api.test.ts; run_documents.test.ts; run_page.test.ts   | verification.md, functional check AC-43           | yes  |
| AC-44     | T-70                               | run_documents.test.ts                                            | verification.md, functional check AC-44           | yes  |
| AC-45     | T-65, T-71                         | clubhouse_api.test.ts; run_documents.test.ts                     | verification.md, functional check AC-45           | yes  |
| AC-46     | T-66, T-68, T-72, T-75, T-84       | clubhouse_api.test.ts; run_parts.test.tsx; document_page.test.ts | verification.md, functional check AC-46           | yes  |
| AC-47     | T-67, T-73                         | document_page.test.ts                                            | verification.md, functional check AC-47           | yes  |
| AC-48     | T-74                               | document_page.test.ts                                            | verification.md, functional check AC-48           | yes  |

AC-1, AC-2, AC-5 and AC-51 are commands for a person, which refuse an agent, and AC-23 needs a run that another checkout did. Their verification is the run of their tests, not a try by hand.

Decisions: D-1 to D-11 hold. The record, its seal and its mark are as they were (D-1). The choice is a field beside the level, false by default (D-2, D-3). The storage changes by `V9` and by migration `0018` (D-4, D-5), and the `events` table does not. The rule for a run's documents is in core, and the viewer uses it (D-6). Whoever sees a run reads its documents (D-7), and the latest set alone is kept (D-8). One row holds the record and its documents while they wait (D-9), a set that was taken is not sent again (D-10), and documents are read by requests of their own (D-11).

## Deviations

- **Tasks added after the first verification.** T-85 and T-86 were no part of the audited plan. AC-53 had failed for a file the run rendered under a name of more than 400 characters. It is fixed, with a test that failed before.
- **The architecture on the preview** (R-6). It says that `document_set.ts` gives the lines of the preview; it gives the data, and the command line puts it into words. The document was left as it is.
- **The reviewer is the author.** Nobody else reviewed the change.

Findings of the code review:

| Finding | Severity  | Resolution                                                             |
| ------- | --------- | ---------------------------------------------------------------------- |
| R-1     | Minor     | Open: the steps of taking a signed request stand in three routes.      |
| R-2     | Minor     | Open: two functions of the viewer take a root they no longer use.      |
| R-3     | Minor     | Open: two pages put a size into words.                                 |
| R-4     | Minor     | Open by design: each side writes the limits down, and tests hold both. |
| R-5     | Minor     | Open: two comments speak of a record alone.                            |
| R-6     | Minor     | Open: as above.                                                        |
| R-7     | Important | Fixed, and seen on the running server.                                 |

Accepted by the security review: SEC-1 (Medium), a secret of no known shape leaves with the document that holds it, which the owner approved as a decision of its own and the threat model names; SEC-2, SEC-3 and SEC-4 (Low).

Noted by the visual review, all Minor and open: V-1, the sections below the documents move down once when they arrive; V-2, lines of up to 100 characters at 1280; V-3, joined signs in the font.

## Verdict

pass: every criterion has a task, a test and a verification, and the one Important finding is fixed.
