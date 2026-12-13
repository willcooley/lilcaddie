# Review findings keep their ids — specification

## Summary

When a code review phase is judged, the findings in its review document are kept on the record under their ids. If the work is sent back and reviewed again, the later review must answer every kept finding by its id, closed or open, before the phase can pass, and an earlier serious finding that is still open cannot pass with an approving verdict. The reviewer is shown the findings to answer, and the run's report says how each one ended.

Words used here. A **finding** is one row of the review document's findings: an id of the form `R-<number>`, a severity (`Critical`, `Important` or `Minor`) and the text of the problem. A **visit** is one stay of a run in the review phase, from entering it to leaving it. A finding is **kept** when it is on the run's record. An **earlier finding** is one kept during an earlier visit of the same run to the same phase. An **answer** is a statement in the later review document, for one earlier finding's id, of a status, `closed` or `open`, with an explanation that is not empty. A **serious** finding is one kept as `Critical` or `Important`.

## Acceptance criteria

Keeping findings:

- **AC-1** WHEN a review phase that asks for it is judged THE SYSTEM SHALL keep on the run's record, for each finding in the review document, its id, its severity and the first 300 characters of its problem.
- **AC-2** WHEN findings are kept THE SYSTEM SHALL keep with them the verdict the review gave at that judging.
- **AC-3** WHEN a review document is changed after a judging THE SYSTEM SHALL still hold the findings of that judging as they were kept.
- **AC-4** WHEN the same finding is kept at two judgings of one visit THE SYSTEM SHALL count it once for that visit, as it was kept last.
- **AC-5** IF the review document has two findings with the same id THEN THE SYSTEM SHALL not pass the phase, naming the id.
- **AC-6** IF the review document has more than 200 findings THEN THE SYSTEM SHALL not pass the phase, saying that 200 is the most it takes.
- **AC-7** IF the caller may not advance the run (there is no live run, or it is another agent's turn) THEN THE SYSTEM SHALL refuse as it does today and keep nothing.

Answering earlier findings:

- **AC-8** WHEN a review phase is judged on a visit with no earlier finding THE SYSTEM SHALL ask for no answer.
- **AC-9** WHEN a review phase is judged and every earlier finding has an answer THE SYSTEM SHALL treat the earlier findings as answered.
- **AC-10** IF an earlier finding has no answer THEN THE SYSTEM SHALL not pass the phase.
- **AC-11** WHEN the phase does not pass for a missing answer THE SYSTEM SHALL name each earlier finding that has none, up to 20 ids, with the total.
- **AC-12** WHEN the phase does not pass for a missing answer THE SYSTEM SHALL say how an answer is written.
- **AC-13** IF an answer gives a status other than `closed` or `open` THEN THE SYSTEM SHALL count that finding as having no answer.
- **AC-14** IF an answer has no explanation THEN THE SYSTEM SHALL count that finding as having no answer.
- **AC-15** IF a serious earlier finding is answered `open` and the verdict is `approve` THEN THE SYSTEM SHALL not pass the phase, naming the finding.
- **AC-16** WHEN a `Minor` earlier finding is answered `open` THE SYSTEM SHALL let the phase pass on that account.
- **AC-17** WHEN a later review document gives an earlier finding's id a severity other than the one kept THE SYSTEM SHALL judge that finding by the severity kept first.
- **AC-18** WHEN an earlier finding was answered `closed` on one visit and the work is sent back again THE SYSTEM SHALL ask for an answer to it again on the next visit.

Showing the reviewer and the approver:

- **AC-19** WHEN a run is in a review phase on a visit with earlier findings THE SYSTEM SHALL show, in the status of the run, each earlier finding's id, severity and problem, up to 50 findings, with the total.
- **AC-20** WHEN an earlier finding is shown or named THE SYSTEM SHALL print its problem on one line without control characters.
- **AC-21** WHEN the run's report is rendered THE SYSTEM SHALL list each finding kept on a visit that ended with the work sent back, with its severity and how it ended: `closed`, `open`, or not answered.
- **AC-22** WHEN the run's report is rendered for a run in which no review sent the work back THE SYSTEM SHALL say so in one line.

What does not change:

- **AC-23** WHEN a review phase that does not ask for it is judged THE SYSTEM SHALL keep no finding and ask for no answer, as before this change.
- **AC-24** WHEN one of the five shipped flows with a code review (feature, bug, migration, security, tech debt) is installed THE SYSTEM SHALL have its review phase ask for it.
- **AC-25** WHEN a run started before this change reaches its review phase THE SYSTEM SHALL judge it without error.

Speed and the guide:

- **AC-26** WHEN a review document of 200 findings is judged on the tenth visit of a run THE SYSTEM SHALL add no more than 500 milliseconds to the judging, measured around the judging in the engine on the machine that runs the tests.
- **AC-27** WHEN a person reads the guide THE SYSTEM SHALL have told them what is kept, how an earlier finding is answered, and that whether a finding is truly closed is the reviewer's word.

## Non-goals

- Judging whether a finding is truly closed.
- Findings of the security review, the plan audit and the final audit.
- Findings carried from one run to another.
- Showing findings in the dashboard.
- Changing how many times a review may be attempted or where the work goes when sent back.
- Holding a reviewer to the same wording for a finding across visits; only its id and its first severity are held.

## Assumptions

- A phase "asks for it" through its loop file, the way a phase asks for a stated review method. How is for the plan.
- A finding's id is taken as the reviewer wrote it; ids need not be consecutive.
- A later review may add findings; nothing here forces their ids to be higher than earlier ones, because a row with an earlier id is read as that earlier finding restated (AC-17).
- The verdict is the `review_verdict` output as it stands when the phase is judged.
- An answer to an id that was never kept is ignored.
- 300 characters of a problem are enough to recognise it; the review document keeps the whole.
- The report's line for a finding takes its ending from the last judging of the phase in the run.

## Open questions

None.
