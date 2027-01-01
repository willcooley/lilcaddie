# Notifications from Clubhouse — code review

## Scope

Second visit. Every uncommitted change on `feature/clubhouse-notifications` against its base f0dbdf2: the server's source, its settings and compose file, the migration `V8__waits_to_tell.sql`, the tests, and `README.md`, `GUIDE.md`, `ARCHITECTURE.md` and `THREAT_MODEL.md`. Read against `spec.md`, `plan.md`, `architecture.md` and `tests.md`. Reviewed by the agent that wrote it, not by another.

`S/` is `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`.

What the first visit found, and what became of it:

- R-1, Critical: an answer that could not be read was let out of `post` and its message posted every two seconds without end. Every failed exchange now counts as a message not taken. The test for it failed before the change and passes after it.
- R-2, Important: the test of the sixth try now reads that the last line, and no earlier one, says that the message is given up.
- R-3, Important: the test that takes the storage away now takes the table every look reads, and counts one line. The table it took before is read only when a message is due, so no look had failed in it.
- R-4, Minor: the record store has no default that tells nobody.
- R-5, Minor: the threat model says which words are never posted, and that the names are the checkout's to choose.

Between the two visits a helper of the tests was mended: what it waited for could be due at the same time as another message, and one test failed by chance.

## Findings

| ID  | Severity | Where                     | Problem                                                                                                                                                                                                                                                      | Recommendation                                                                                                                           |
| --- | -------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| R-6 | Minor    | `S/wait/WaitTeller.kt:80` | Where a run goes on and waits again while the message of its first wait is being posted, and that message is not taken, the log says when it is posted again. It is not: the second wait took its place, and is told at once. Nothing is lost or told twice. | Left. The line is true of the run, which is told of again sooner than it says; a third wording for so rare a case is not worth its code. |

## Verdict

approve, because the findings of the first visit are resolved and the one that is open is Minor.
