# The driver recovers from a stalled or failed round — code review

## Scope

The changes of this run, read as a diff and run where needed:
`packages/core/src/loop/gates.ts`, `packages/core/src/project/drive.ts`,
`packages/harness/src/acp.ts`, `apps/cli/src/commands/drive.ts`, the four
test files, and the documents (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`,
`docs/ROADMAP.md`, the viewer's command section, two READMEs). Reviewed
against `spec.md`, `architecture.md`, `plan.md` and `docs/ENGINEERING.md`.
`pnpm verify` exits 0 with 2,475 tests.

This is the second visit. The first found four Important findings and
returned the work. The whole diff was read again with the changes since:
`watchForQuiet` in `packages/core/src/project/drive.ts`, six names no longer
exported there, `MINUTE_MS` moved to `packages/shared/src/env.ts` and used by
the driver and `packages/core/src/engine/report.ts`, and two added tests.

Not in scope: the files this worktree carries from the monitor-mode run's
uncommitted changes (scanner directives and that run's documents).

Pass 1: each of AC-1 to AC-23 has code that delivers it; each was followed in
`driveRun`, `driveRecovery`, `roundEnding`, `retryWaitSeconds` and
`watchForQuiet`.

## Findings

R-1 to R-5 were raised on the first visit and are closed; each row says what
was checked on this one. R-6 to R-9 are open and Minor.

| ID  | Severity                      | Where                                                  | Problem                                                                                                                                                                                            | Recommendation                                                      |
| --- | ----------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| R-1 | Minor (was Important; closed) | `packages/core/src/project/drive.ts` (`watchForQuiet`) | A failed read in the watch was thrown from its timer. It is now caught there and stops nothing; "is not stopped, and the driving goes on, when the record cannot be read" fails without the catch. | None.                                                               |
| R-2 | Minor (was Important; closed) | `packages/core/src/project/drive.ts`                   | Six names were exported and unused elsewhere. None is exported now; the types the exported interfaces use still are.                                                                               | None.                                                               |
| R-3 | Minor (was Important; closed) | `packages/shared/src/env.ts:148`                       | `MINUTE_MS` had two named copies and a bare `60_000` beside one. It is exported once and used by the driver, for both of its waits, and by the report.                                             | None.                                                               |
| R-4 | Minor (was Important; closed) | `apps/cli/src/cli_drive.test.ts`                       | The stalled round's line had no test. "stops a round that has recorded nothing for the stall time, and says so" now holds it and the last line.                                                    | None.                                                               |
| R-5 | Minor (closed)                | `packages/core/src/project/drive.ts` (`watchForQuiet`) | The watch went on firing. It now clears itself when it fires.                                                                                                                                      | None.                                                               |
| R-6 | Minor                         | `apps/cli/src/commands/drive.ts`                       | A driving that handed on prints both the older "Handed on from …" line and the new "Rounds that did not work: …".                                                                                  | Leave both.                                                         |
| R-7 | Minor                         | `packages/core/src/loop/gates.ts` (`execCommand`)      | A command sent through the sandbox's runner ignores the signal; a driving is refused there.                                                                                                        | Leave; in the roadmap's limits.                                     |
| R-8 | Minor                         | `docs/features/driver-stall-recovery/impact.md`        | It says the existing tests "must pass unchanged"; one gained a field.                                                                                                                              | Left as written; said in the tests document and the audit.          |
| R-9 | Minor                         | `apps/cli/src/cli_drive.test.ts`                       | Two of the new tests wait in real time, ten and about sixteen seconds, because the command line has no way to shorten a retry's wait or the watch's interval.                                      | Leave; a shorter way would be an option that exists only for tests. |

## Verdict

approve: no Critical or Important finding is open; the four Important findings of the first visit are fixed and were checked in the code, and four Minor ones are noted.
