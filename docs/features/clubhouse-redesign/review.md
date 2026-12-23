# Clubhouse page redesign — code review

## Scope

This is the seventh review, done after the return visit for the sixth review (R-99 to R-101). That visit changed no code: it added two tests to `apps/clubhouse-web/src/app/app.test.ts` (lines 1146-1231) and answered R-99 to R-101 in `tests.md` and `plan.md`. There is no git diff, because the Clubhouse app is not yet committed, so those lines and both documents were read in full, together with the code the tests exercise (`app.ts:187-259`), which is unchanged since the sixth review.

The whole suite ran fresh in the run-tests phase: exit 0, with 414 page tests passing; the server's test task was replayed from the build cache, its inputs unchanged since the 468 tests of the sixth review's run (evidence #172 and #175).

They were reviewed against:

- `spec.md`
- `plan.md` (the sixth review's lines under "Review of inputs")
- `architecture.md`
- `tests.md`
- `docs/ENGINEERING.md`
- `AGENTS.md`

## Findings

### Earlier findings

R-1 and R-3 to R-98 stand as the earlier reviews recorded them.

| ID    | Status                                                                                                                                                                                                                                                                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-2   | Open until verification records a time, also for `GET /api/projects` with many checkouts a repository (R-73).                                                                                                                                                                                            |
| R-99  | Resolved: `app.test.ts:1146-1188` sends a second 429 for a session lost and gained 29 s after the first, then shows a page 31 s after it, and expects no asking; it fails with the `clearTimeout` in `waitAsTold` removed (evidence #174). `app.test.ts:1189-1231` shows the boundary a minute after it. |
| R-100 | Left, as `plan.md` records: the timer it would leave could only set a field on a destroyed frame.                                                                                                                                                                                                        |
| R-101 | Left, as `plan.md` records: the outcome is a string, so no link is given a new value on each check.                                                                                                                                                                                                      |

### New findings

| ID    | Severity | Where                                   | Problem                                                                                                                                                                                                                                                                                 | Recommendation                                                                                                                                                     |
| ----- | -------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R-102 | Minor    | `app.test.ts:1148-1172` and `1191-1215` | The two tests repeat the same 25 lines that lose and gain the session; only the time waited after them differs. The test rules ask each test to keep its input, action and expected value in view and allow mechanical set-up to be shared, so this is mechanical set-up that could be. | Where a third test needs a session lost and gained, move those lines into a helper beside `openedWithEachAskingLeft`, keeping the 429s and the times in each test. |

## Verdict

approve: no Critical or Important finding is open; R-102 is Minor, and R-2 stays open until verification measures it.
