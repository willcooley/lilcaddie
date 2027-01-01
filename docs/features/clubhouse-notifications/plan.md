# Notifications from Clubhouse — plan

`S/` in a sentence is `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`.

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion, but for R-7, which the setting's own check and the guide answer, and R-8, which T-14 answers. No conflicts.
- research.md against investigation.md: the option without a dependency fits the transaction, the clock and the tests there are. No conflicts.
- Unknowns carried forward: no message is posted to a real chat; how many runs wait at one moment in real use.
- Names: investigation.md names `S/time/Clock.kt`, whose file is `S/time/ServerClock.kt`. The functions are as it says.
- review.md, first visit: R-1 is T-23. R-2 and R-3 were weak tests, corrected in the tests phase. R-4 is dealt with where T-18 was: the program of the tests gives the store its waits, and the default goes. R-5 is a sentence of the threat model, put right in U-3.

## Approach

U-1 comes first: it stands by itself, with the setting, the table and the thread that posts. U-2 then lets a kept record begin a wait. U-3 says in the documents what the server does, and can be written at the same time as U-2.

## Work units

### U-1 Telling of a wait

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ThisMachine.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/Webhook.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitText.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitTeller.kt`, `apps/clubhouse-api/src/main/resources/db/migration/V8__waits_to_tell.sql`, `apps/clubhouse-api/src/main/resources/application.yaml`, `apps/clubhouse-api/compose.yaml`
Depends on: none

- [x] T-1 [AC-24] Move `isThisMachine` out of its one caller, `CompanySignIn.kt`, to a file of the folder every folder may use, leaving what it does as it is (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ThisMachine.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)
- [x] T-2 [AC-25] Add the setting `clubhouse.webhook`, given by `CLUBHOUSE_WEBHOOK`, empty where not given (`apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-3 [AC-26] Pass `CLUBHOUSE_WEBHOOK` on to the server (`apps/clubhouse-api/compose.yaml`)
- [x] T-4 [AC-24] [AC-25] Read the address with `secretOrNull`, refusing one that is not taken in words that show nothing of it (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/Webhook.kt`)
- [x] T-5 [AC-8] Post a text as the one field of a JSON object (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/Webhook.kt`)
- [x] T-6 [AC-13] [AC-14] Answer why a text was not taken: no answer in 10 seconds, no connection, or a status outside 200 to 299, following no redirect (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/Webhook.kt`)
- [x] T-7 [AC-19] Add the table of waits that are to be told, one row to a run (`apps/clubhouse-api/src/main/resources/db/migration/V8__waits_to_tell.sql`)
- [x] T-8 [AC-7] [AC-11] Begin a wait, in place of an earlier one of the same run, where the server has an address (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitStore.kt`)
- [x] T-9 [AC-3] [AC-17] [AC-18] Give the wait due first with what its message names, dropping each due one whose run no longer waits or whose checkout is revoked (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitStore.kt`)
- [x] T-10 [AC-15] [AC-16] Put a wait off to its next try, or drop it after the sixth, unless the run has a later wait by then (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitStore.kt`)
- [x] T-11 [AC-2] [AC-3] [AC-4] [AC-5] Write the message from the names, the keys of the tickets and the address of the run's page (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitText.kt`)
- [x] T-12 [AC-9] [AC-10] Write a name in the characters allowed, cut to 100 (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitText.kt`)
- [x] T-13 [AC-1] [AC-12] [AC-20] Post what is due from a thread of its own, one message every two seconds at most (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitTeller.kt`)
- [x] T-14 [AC-19] [AC-22] Go on after a failure of the storage, and end at once with the server, leaving the wait due (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitTeller.kt`)
- [x] T-15 [AC-21] [AC-22] [AC-23] Write in the log where the server posts and each message not taken, with the host alone (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitTeller.kt`)
- [x] T-16 [AC-11] Drop the waits left from before where the server starts without an address (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitTeller.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/WaitStore.kt`)
- [x] T-23 [R-1] [AC-15] [AC-16] Count an exchange that failed in any way as a message not taken (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/wait/Webhook.kt`)

### U-2 A record that shows a new wait

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunWait.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`
Depends on: U-1

- [x] T-17 [AC-1] [AC-6] [AC-7] Find the wait a record shows that the record held before did not, with the phase it is in (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunWait.kt`)
- [x] T-18 [AC-1] [AC-12] Begin that wait in the transaction that keeps the record (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`)

### U-3 What the documents say

Files: `apps/clubhouse-api/README.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/THREAT_MODEL.md`
Depends on: U-1

- [x] T-19 [AC-24] [AC-26] Say how to give the address, what is posted, to whom that shows names, and what the log says (`apps/clubhouse-api/README.md`)
- [x] T-20 [AC-1] Say in the guide that a server can tell a chat of a run that waits (`docs/GUIDE.md`)
- [x] T-21 [AC-15] Say how the server posts, and what keeps a wait from being told twice or never (`docs/ARCHITECTURE.md`)
- [x] T-22 [AC-5] [AC-23] Say what a place learns, and what whoever holds its address can do (`docs/THREAT_MODEL.md`)
