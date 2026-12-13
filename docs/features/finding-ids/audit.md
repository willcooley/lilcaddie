# Review findings keep their ids — audit

## Traceability

In the Tests column `kept` is `packages/core/src/loop/kept_review.test.ts`, `core` is `packages/core/src/engine/review_findings.test.ts`, `carry` is `packages/core/src/loop/gates_kept_review.test.ts`, `gate` is `packages/harness/src/gate_findings_answered.test.ts`, `engine` is `packages/harness/src/gate_findings_answered_engine.test.ts` and `flows` is `packages/harness/src/flows_finding_ids.test.ts`. All 33 tasks of plan.md are ticked.

| Criterion | Tasks                              | Tests                                                                                                                                         | Verified by                              | Met?                |
| --------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------- |
| AC-1      | T-1 to T-4, T-14, T-20, T-30, T-33 | gate "keeps each row of the findings table: its id, severity and problem"; core "is written into the event of the judging…"; carry, six tests | verification.md AC-1, tried              | yes                 |
| AC-2      | T-1, T-4, T-20, T-31               | core "is written into the event of the judging, with its verdict, findings and answers"                                                       | verification.md AC-2, tried              | yes                 |
| AC-3      | T-4                                | engine "does not pass with a document rewritten without the earlier findings"                                                                 | verification.md AC-3, test only          | yes                 |
| AC-4      | T-5                                | core "count a visit as its last judging kept it"                                                                                              | verification.md AC-4, test only          | yes                 |
| AC-5      | T-15                               | gate "fails on an id two rows have, naming it, and keeps nothing"                                                                             | verification.md AC-5, test only          | yes                 |
| AC-6      | T-2, T-16                          | gate, the tests of 200 and 201 findings; kept, the limit of the schema                                                                        | verification.md AC-6, test only          | yes                 |
| AC-7      | T-4                                | core, the refusal of a caller who may not advance, with nothing kept                                                                          | verification.md AC-7, test only          | yes                 |
| AC-8      | T-6, T-18                          | gate "asks for none when there is no earlier finding"; engine "is asked for no answer"                                                        | verification.md AC-8, tried              | yes                 |
| AC-9      | T-7, T-17                          | gate "passes when every earlier finding is answered, and keeps the answers"                                                                   | verification.md AC-9, tried              | yes                 |
| AC-10     | T-7, T-18                          | gate "fails when an earlier finding has no answer, naming it and showing the line to write"                                                   | verification.md AC-10, tried             | yes                 |
| AC-11     | T-18                               | gate, the test of 25 unanswered findings named as 20 with the total                                                                           | verification.md AC-11, tried             | yes                 |
| AC-12     | T-18, T-22                         | gate "fails when an earlier finding has no answer, naming it and showing the line to write"                                                   | verification.md AC-12, tried             | yes                 |
| AC-13     | T-17                               | gate, the answers with another word for a status                                                                                              | verification.md AC-13, test only         | yes                 |
| AC-14     | T-17                               | gate, the answers with no explanation                                                                                                         | verification.md AC-14, test only         | yes                 |
| AC-15     | T-19                               | engine "does not approve over a Critical finding answered open"                                                                               | verification.md AC-15, tried             | yes                 |
| AC-16     | T-19                               | gate "does not fail a review that sends the work back for leaving a finding open"; the Minor case                                             | verification.md AC-16, tried             | yes                 |
| AC-17     | T-6, T-19                          | gate "judges a finding by the severity it was kept with, not the one the document gives it now"                                               | verification.md AC-17, test only         | yes                 |
| AC-18     | T-6                                | engine "asks again on a third visit for what the second closed"                                                                               | verification.md AC-18, test only         | yes                 |
| AC-19     | T-8, T-9, T-10                     | core "lists each earlier finding with its id, severity and problem"; engine "is told in the status which findings to answer"                  | verification.md AC-19, test only         | yes, see deviations |
| AC-20     | T-2, T-9, T-32                     | core "prints a finding on one line, without control characters"; "print an earlier problem without angle brackets…"                           | verification.md AC-20, test only         | yes                 |
| AC-21     | T-12, T-23                         | core "lists each finding of a review that sent the work back, with how it ended"                                                              | verification.md AC-21, test only         | yes, see deviations |
| AC-22     | T-12, T-23                         | core "says in one line when no review sent the work back"                                                                                     | verification.md AC-22, test only         | yes                 |
| AC-23     | T-3                                | carry "is absent from the result of a gate that hands none back"; "is left out when it does not fit…"                                         | verification.md AC-23, test only         | yes                 |
| AC-24     | T-21, T-24                         | flows, the five flows' review phases and the installed gate file; the corrected list in `flows.test.ts`                                       | verification.md AC-24, tried             | yes                 |
| AC-25     | T-5                                | core, a judging event with no kept review reads as none                                                                                       | verification.md AC-25, tried on this run | yes                 |
| AC-26     | T-11                               | core, nine visits of 200 findings within 500 ms                                                                                               | verification.md AC-26, test only         | yes                 |
| AC-27     | T-13, T-22, T-25 to T-29           | flows, the words of the skills, reports and instructions                                                                                      | verification.md AC-27, read              | yes                 |

Review findings: R-1 to R-4 are tasks T-30 to T-33 and are answered closed in review.md; R-5 to R-7 are Minor, answered open there and in plan.md under "Review of inputs". Security findings SEC-1 to SEC-3 are Low and accepted in security.md.

## Deviations

From the specification:

- **Two rules were added that the specification does not have.** A severity that is not Critical, Important or Minor fails the gate (plan-audit F-1): without it a finding would be kept with no severity to judge it by. A review whose verdict sends the work back with no finding written as a table row fails the gate (decided when the tests were written): without it nothing would be kept and the next review would be asked nothing.
- **AC-19 is met in the status view and narrowed in the status text.** The view holds up to 50 earlier findings with the whole problem as kept. The text an agent reads shows the first 120 characters of each problem, and the status text as a whole is cut at 6,000 characters, so the end of a long list can be cut (R-6). The reviewer's instructions of the feature flow hold every finding.
- **AC-21, "a visit that ended with the work sent back", is read as** a visit whose last kept review did not approve. A visit has no record of its own of how it ended.
- **The first cell of a finding's row may say more than the id** (R-4): the id it starts with is taken.

From the plan and the architecture:

- **An existing test had to be corrected** (`flows.test.ts`, the list of shipped gates), which the tests phase had missed. Tests are protected in the build, so the build was failed four times on purpose with no task ticked to return to the tests phase.
- **The code review sent the work back once** (R-1, R-2), which added tasks T-30 to T-33 and the test file `gates_kept_review.test.ts`.
- **The reading stops at the newest 5,000 events of a run** and says nothing beyond that (R-5, SEC-3, plan-audit F-4); no test reaches it.
- **An earlier problem is printed in the reviewer's instructions with its angle brackets replaced** (R-3, T-32); the plan printed it as kept.
- **The build was done by one session, without a subagent per unit**, and **both code reviews were made by the session that wrote the work** (recorded with the method `author`), because this session was not asked to start others.
- **This run was not itself held by the new gate.** The loop installed in this repository is the earlier one; installing the new one is a person's (`lilcaddie update`, then `lilcaddie trust`). The gate was instead called by hand on this run's own review (verification.md).
- **The viewer does not show kept findings**, as the architecture says.

Not run: a whole trusted run by hand through two reviews with the new loop. One earlier full run of the tests failed a timing test of another feature under load (`drift.test.ts`, 3.6 s against 2 s) while other sessions were working in the checkout; it passes alone and in the run after.

## Verdict

pass: every criterion is met, three of them with a reading recorded above; no Critical, Important or High finding is open.
