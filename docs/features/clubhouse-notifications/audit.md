# Notifications from Clubhouse — audit

## Traceability

| Criterion | Tasks                  | Tests                                          | Verified by                             | Met? |
| --------- | ---------------------- | ---------------------------------------------- | --------------------------------------- | ---- |
| AC-1      | T-13, T-17, T-18, T-20 | ToldWaitsTest.kt                               | verification.md, functional check AC-1  | yes  |
| AC-2      | T-11                   | ToldWaitsTest.kt                               | verification.md, functional check AC-2  | yes  |
| AC-3      | T-9, T-11              | ToldWaitsTest.kt                               | verification.md, functional check AC-3  | yes  |
| AC-4      | T-11                   | ToldWaitsTest.kt                               | verification.md, functional check AC-4  | yes  |
| AC-5      | T-11, T-22             | ToldWaitsTest.kt                               | verification.md, functional check AC-5  | yes  |
| AC-6      | T-17                   | ToldWaitsTest.kt                               | verification.md, functional check AC-6  | yes  |
| AC-7      | T-8, T-17              | ToldWaitsTest.kt; MessagesNotTakenTest.kt      | verification.md, functional check AC-7  | yes  |
| AC-8      | T-5                    | ToldWaitsTest.kt                               | verification.md, functional check AC-8  | yes  |
| AC-9      | T-12                   | ToldWaitsTest.kt                               | verification.md, functional check AC-9  | yes  |
| AC-10     | T-12                   | ToldWaitsTest.kt                               | verification.md, functional check AC-10 | yes  |
| AC-11     | T-8, T-16              | WaitsAcrossStartsTest.kt                       | verification.md, functional check AC-11 | yes  |
| AC-12     | T-13, T-18             | ToldWaitsTest.kt                               | verification.md, functional check AC-12 | yes  |
| AC-13     | T-6                    | MessagesNotTakenTest.kt                        | verification.md, functional check AC-13 | yes  |
| AC-14     | T-6                    | MessagesNotTakenTest.kt                        | verification.md, functional check AC-14 | yes  |
| AC-15     | T-10, T-23, T-21       | MessagesNotTakenTest.kt                        | verification.md, functional check AC-15 | yes  |
| AC-16     | T-10, T-23             | MessagesNotTakenTest.kt                        | verification.md, functional check AC-16 | yes  |
| AC-17     | T-9                    | MessagesNotTakenTest.kt                        | verification.md, functional check AC-17 | yes  |
| AC-18     | T-9                    | MessagesNotTakenTest.kt                        | verification.md, functional check AC-18 | yes  |
| AC-19     | T-7, T-14              | WaitsAcrossStartsTest.kt                       | verification.md, functional check AC-19 | yes  |
| AC-20     | T-13                   | ToldWaitsTest.kt                               | verification.md, functional check AC-20 | yes  |
| AC-21     | T-15                   | WebhookSettingTest.kt                          | verification.md, functional check AC-21 | yes  |
| AC-22     | T-14, T-15             | MessagesNotTakenTest.kt                        | verification.md, functional check AC-22 | yes  |
| AC-23     | T-15, T-22             | MessagesNotTakenTest.kt; WebhookSettingTest.kt | verification.md, functional check AC-23 | yes  |
| AC-24     | T-1, T-4, T-19         | WebhookSettingTest.kt                          | verification.md, functional check AC-24 | yes  |
| AC-25     | T-2, T-4               | WaitsAcrossStartsTest.kt                       | verification.md, functional check AC-25 | yes  |
| AC-26     | T-3, T-19              | WebhookSettingTest.kt                          | verification.md, functional check AC-26 | yes  |

AC-15 was watched for its first minute alone; the four later times were read from the row, and the test holds all five on a clock it moves.

The code against the decisions of architecture.md: D-1 and D-2 are `WaitStore`, `WaitTeller` and `V8__waits_to_tell.sql`, with no dependency added; D-3 is `newWaitIn` and the column `event`; D-4 is the table's key and `on conflict` in `begin`; D-5 is `messageOf` and `plainName`; D-6 is `secretOrNull` in `Webhook`; D-7 is `addressIn`; D-8 is `SECONDS_BETWEEN` in `WaitTeller`.

## Deviations

- investigation.md names `S/time/Clock.kt`; the file is `S/time/ServerClock.kt`. The plan says so.
- The run came back once from the code review. R-1, Critical (an answer that could not be read had its message posted without end and held up every other), is resolved by T-23 and a test. R-2 and R-3, Important (two things the log says were held by no test), are resolved in the tests. R-4 and R-5, Minor, are resolved. R-6, Minor (in a rare case the log says a message is posted again when a later one took its place), is open and left.
- On that visit a helper of the tests was mended, which had let one test fail by chance.
- The plan's audit asked that the README say which characters a name keeps (F-1). It does.
- Security findings: SEC-1 (everybody in the channel learns the names) and SEC-2 (a checkout chooses names that appear there) are Low, open, and in the threat model as known holes.
- No real chat was tried. A workflow of Microsoft Teams does not take the message as it is; the README says so.
- The building, the review and the checks were all done by one agent. Nobody else has read the change.

## Verdict

pass, because every criterion has a task, a test and a check on the built server, and no Critical or Important finding is open.
