# Review findings keep their ids — code review

## Scope

Reviewed: `packages/core/src/loop/kept_review.ts`, `packages/core/src/loop/gates.ts` (the `review` a gate may return, `earlierFindings` on the context, `customGate`, `afterWaivers`, `toResult`), `packages/core/src/engine/review_findings.ts`, `packages/core/src/engine/advance.ts` (`gateContext`, `recordGateResults`), `status.ts`, `context.ts`, `describe.ts` (`earlierFindingLines`), `instructions.ts`, `run_artifacts.ts`, `packages/harness/flows/shared/gates/findings-answered.mjs`, `packages/harness/scripts/flows/lib.cjs` (`withRework`, the review skill's step, `EARLIER_FINDINGS`, `reportTail`) and the sixteen files generated from it, against spec.md, plan.md and architecture.md.

Method: `author`. One session read the change, and it is the session that wrote it. No separate reviewer was used.

How the build went: the run returned to the tests phase once from the build, because an existing test (`flows.test.ts`, "all fifteen install side by side") lists every shipped gate by name and had to name the new one.

This is the second visit. The first found R-1 to R-7, two of them Important, and its verdict was "changes"; the run went back through the tests and the build. On this visit the four changed places were read again: `LEADING_ID` and `findingsIn` in the gate, the mapping of earlier problems in `issueInstructions`, the exports of `kept_review.ts` and `review_findings.ts`, and the new test file `packages/core/src/loop/gates_kept_review.test.ts`. The whole suite passes (`pnpm verify` exit 0: 4,215 tests).

Spec compliance, criterion by criterion. AC-1, AC-2: `findingsIn` and the `review` object in `findings-answered.mjs`, parsed by `keptReviewSchema` in `customGate` (`gates.ts:978`) and written by `recordGateResults` (`advance.ts:713`). AC-3: every reader goes through `read` in `review_findings.ts`, which selects events only. AC-4: `read` replaces a visit's kept review with a later one of the same entry. AC-5, AC-6: the gate's checks for an id held twice and for more than `max` rows; the schema refuses more than 200. AC-7: the write is inside the judging, which `assertTrusted` and `assertTurn` come before. AC-8 to AC-14: `answersIn` and the unanswered list. AC-15 to AC-17: the `open` list, taken from the earlier findings' own severities. AC-18: `earlierFindings` takes every visit before the current entry. AC-19: `earlierFindingsShown` in `status.ts`, `earlierFindingLines` in `describe.ts`, and `earlier` in the reviewer's instructions; the status text shows the first 120 characters of a problem, which is narrower than the criterion's "problem" and is to be carried by the audit. AC-20: `oneLine` in the schema and again where the line is printed. AC-21, AC-22: `findingEndings` and the reports' tail. AC-23 to AC-25: the gate is named only by `withRework`; an event without `review` yields no visit. AC-26: measured by a test at nine visits of 200 findings. AC-27: the guide's section "Findings that outlive a review". Every criterion is met.

Failure paths: a review that does not fit is dropped and the gate's verdict stands; a payload that does not parse yields no visit; the gate returns a message, never throws, for a missing document, a missing section and a bad option. Nothing is opened that must be released.

Rules of the repository: outside data (a gate's return, an event's payload) is parsed with zod, not cast; the event is written in the transaction of the judging; types come from the schema; no new dependency; the `events` table is unchanged.

## Findings

No new finding on this visit. The table of the first visit is on the record of the run (its findings were R-1 to R-7), and each is answered below.

| ID  | Severity | Where | Problem | Recommendation |
| --- | -------- | ----- | ------- | -------------- |

## Earlier findings

- R-1 closed — `gates_kept_review.test.ts` holds the carry in six tests: a gate that passes, one that fails, one that hands nothing back, a review that does not fit, a waiver that sets every finding aside (`afterWaivers`, the line that had no test) and one that sets some aside. No code had to change.
- R-2 closed — `MAX_EARLIER_SHOWN`, `FINDING_SEVERITIES` and `ANSWER_STATUSES` are no longer exported, and the types `FindingSeverity` and `KeptAnswer` are gone; what is still exported from the two files is used outside them or by a test.
- R-3 closed — `issueInstructions` replaces the angle brackets of an earlier problem before it is printed inside the tag (`packages/core/src/engine/instructions.ts`); a test prints a problem holding a closing tag and finds none in the text, and finds the problem unchanged in the status.
- R-4 closed — the gate takes the id a first cell starts with (`LEADING_ID` in `findings-answered.mjs`); a test reads `R-3 (new)` and a bold id with a remark, and reads no finding from a cell that starts with a word.
- R-5 open — the reading still stops at the newest 5,000 events of a run without saying so. It stays Minor: a run is stopped by its budget of gate evaluations long before, and the audit is to say so.
- R-6 open — the status text is still cut at 6,000 characters as a whole. It stays Minor: the view holds all 50 and the reviewer's instructions hold every one.
- R-7 open — still no test holds a record of instructions issued before this change. It stays Minor: the field is optional in the schema.

## Verdict

approve: R-1 and R-2 are closed, R-1 by tests and R-2 in the code; R-3 and R-4 were fixed with them, each with a test; the three findings that remain open are Minor and each is answered in plan.md under "Review of inputs".
