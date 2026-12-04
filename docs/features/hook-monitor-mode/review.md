# Monitor mode for hooks — code review

## Scope

The working-tree changes of this run, read as a diff against the tree the
run started on, and run where needed:
`packages/core/src/project/project.ts`, `packages/core/src/store/ledger.ts`,
`packages/core/src/store/schema.ts`, the generated migration
`packages/core/drizzle/0010_would_be_refusals.sql`,
`packages/core/src/guard/would_refuse.ts` and its README,
`packages/core/src/engine/engine.ts`, `packages/core/src/index.ts`,
`packages/harness/src/hooks.ts`, `apps/cli/src/commands/guard.ts`,
`apps/cli/src/commands/brief.ts`, `apps/cli/src/commands/doctor.ts`,
`apps/cli/src/cli.ts`, `apps/cli/src/json.ts`, the five test files, and the
documents (`docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, the
viewer's guide sections). Reviewed against `spec.md`, `architecture.md`,
`plan.md`, `plan-audit.md` and `docs/ENGINEERING.md`. Lint and typecheck were
run and are clean; the whole test suite passes (2,437 tests).

This is the second visit. The first found six Important findings (R-1 to
R-6) and returned the work; it was changed and the whole diff was read
again, with the changes made since: `packages/shared/src/env.ts`,
`packages/core/src/engine/report.ts`, `packages/core/src/activity/activity.ts`,
`packages/core/src/activity/usage.ts`, `packages/core/src/store/ledger.ts`,
`packages/core/src/guard/would_refuse.ts`, `apps/cli/src/commands/guard.ts`
and six added tests.

Not in scope: the uncommitted tune work that shares this checkout
(`apps/cli/src/commands/tune.ts`, `packages/core/src/project/tune.ts` and
others), which is another session's.

Pass 1: every criterion AC-1 to AC-20 has code that delivers it, and each was
followed in the code. The search the plan audit asked for (F-3) was done: no
shipped skill, command or flow tells an agent to edit `config.json`.

This is now the third visit. The security review returned the work for two
scanner findings in test files, and suppressed ten others; the changes since
the second visit were read as a diff (14 files, 37 lines added, 2 removed):
a scanner directive with a one-line reason at ten places in files outside the
feature, one directive moved two lines down in
`apps/cli/src/commands/sandbox.ts`, the made-up token of one test joined from
two parts, and a directive in `packages/shared/src/theme.test.ts`. Each
"no shell" reason was checked: none of the five files passes `shell` to the
call it annotates. No behaviour changed; `pnpm verify` exits 0 and all three
scanners exit 0.

## Findings

Findings R-1 to R-8 were raised on the first visit and are closed; each row
says what was checked on this one. R-9 to R-14 are open and Minor.

| ID   | Severity                      | Where                                                                            | Problem                                                                                                                                                                                                                                                                        | Recommendation                                                                                      |
| ---- | ----------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| R-1  | Minor (was Important; closed) | `packages/core/src/engine/report.ts:99`                                          | The hours check was written three times. Now one `checkedHours`, called by `insightsReport` and `listWouldRefusals`; `hoursAsked` in `apps/cli/src/commands/guard.ts:13` passes a number or `NaN` and holds no message.                                                        | None.                                                                                               |
| R-2  | Minor (was Important; closed) | `packages/shared/src/env.ts:147`                                                 | `HOUR_MS` had three copies. Now exported once and imported by `report.ts`, `usage.ts` and `would_refuse.ts`.                                                                                                                                                                   | None.                                                                                               |
| R-3  | Minor (was Important; closed) | `packages/core/src/store/ledger.ts:111`                                          | The live-run lookup was copied. Now one `liveRun`, called by `recordActivity` and `recordWouldRefuse`.                                                                                                                                                                         | None.                                                                                               |
| R-4  | Minor (was Important; closed) | `packages/core/src/guard/would_refuse.ts:12`                                     | `MAX_WOULD_REFUSE_REASON_CHARS` was exported and unused elsewhere. No longer exported.                                                                                                                                                                                         | None.                                                                                               |
| R-5  | Minor (was Important; closed) | `packages/core/src/guard/would_refuse.test.ts`                                   | The cut of a tool name and a session id had no test. Two tests now sit at each limit and one past it; removing either `slice` fails one.                                                                                                                                       | None.                                                                                               |
| R-6  | Minor (was Important; closed) | `packages/core/src/guard/would_refuse.test.ts`, `apps/cli/src/cli_guard.test.ts` | `more`, "[cut]" and the sentence that there are more had no test. Four tests now hold them, at 500 and 501 rows.                                                                                                                                                               | None.                                                                                               |
| R-7  | Minor (closed)                | `docs/GUIDE.md:1542`                                                             | The guide said "below" for a section above. Corrected.                                                                                                                                                                                                                         | None.                                                                                               |
| R-8  | Minor (closed)                | the run's `summary` output                                                       | It was out of date. Set again.                                                                                                                                                                                                                                                 | None.                                                                                               |
| R-9  | Minor                         | `packages/harness/src/hooks.ts:489`                                              | `settingsWrite` refuses any tool not in `READ_TOOLS` whose input names the settings file, so a reading tool the list does not know is refused too. `reservedFile` has the same limit already.                                                                                  | Leave as it is; add the tool to `READ_TOOLS` when one is met.                                       |
| R-10 | Minor                         | `packages/harness/src/hooks.ts:837`                                              | With `checkout.oneWriter` and monitor mode together, every write by the second session keeps one more would-be refusal.                                                                                                                                                        | Left as it is; the guide's limits now say so.                                                       |
| R-11 | Minor                         | `packages/harness/src/hooks.ts:837`                                              | When keeping the would-be refusal fails, the hook's existing `catch` lets the call through and records the failure; that path is tested for other failures, not for this one.                                                                                                  | No change.                                                                                          |
| R-12 | Minor                         | `apps/cli/src/commands/guard.ts:16`                                              | `--hours soon` is answered "NaN is not a number of hours to list would-be refusals for", which names `NaN` and not what was typed. The hint beside it is right.                                                                                                                | Leave, or have `checkedHours` take the text that was typed; not worth a second message.             |
| R-13 | Minor                         | `packages/core/src/guard/would_refuse.ts:6`                                      | The `guard` folder imports `checkedHours` from the `engine` folder, and the engine imports the `guard` folder. Other folders of `core` do the same (`work` and `engine`), so it follows the surroundings; it is noted because the limit on hours now lives in a report's file. | Leave; move `checkedHours` and `MAX_REPORT_HOURS` to a file of their own if a third caller appears. |
| R-14 | Minor                         | `apps/cli/src/commands/sandbox.ts:1472`                                          | The directive that was moved has no reason beside it, where the ten added on this visit each have one. The four older directives in the repository have none either.                                                                                                           | Leave: it matches the older ones. Add reasons to all of them together if the owner wants them.      |

## Verdict

approve: no Critical or Important finding is open; the six Important findings of the first visit are fixed and were checked in the code, and six Minor ones are noted.
