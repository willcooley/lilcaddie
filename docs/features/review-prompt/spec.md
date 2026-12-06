# A review's instructions written by lilcaddie, not by the builder — specification

## Summary

In the code review and final audit phases of a feature run, lilcaddie writes the reviewer's instructions itself, from the specification and the change alone. The session that built the work asks for them and passes them unchanged to a session that saw nothing of the building. The phase passes only on a review made from the instructions lilcaddie last issued for the change as it stands, and a person can read exactly what the reviewer was told.

In this document, "the instructions" are the text lilcaddie writes for the reviewing session; "the change" is everything that differs in the checkout from the commit the run began on; "the fingerprint" is a short value lilcaddie derives from the instructions' text; "a visit" is one stay of a run in a phase.

## Acceptance criteria

What the instructions are:

- **AC-1** WHEN a session asks for the instructions while a feature run is in its code review phase THE SYSTEM SHALL write instructions for a code review to a file and return the file's path and the instructions' fingerprint.
- **AC-2** WHEN a session asks for the instructions while a feature run is in its final audit phase THE SYSTEM SHALL write instructions for an audit to a file and return the file's path and the instructions' fingerprint.
- **AC-3** WHEN the instructions are returned THE SYSTEM SHALL include in them the whole text of the run's specification.
- **AC-4** WHEN the instructions are returned THE SYSTEM SHALL include in them the text of the change, for a change of up to 200,000 characters.
- **AC-5** IF the text of the change is longer than 200,000 characters THEN THE SYSTEM SHALL include in the instructions, in its place, the list of changed files with a statement that the reader must obtain each file's difference itself.
- **AC-6** WHEN the instructions are returned THE SYSTEM SHALL state in them that the reader did not build the work.
- **AC-7** WHEN the instructions are returned THE SYSTEM SHALL name in them the document the reader is to write, with its required sections.
- **AC-8** WHEN the instructions are returned THE SYSTEM SHALL include in them the fingerprint that the review must be recorded with.
- **AC-9** WHEN the instructions are asked for twice for the same specification, the same change and the same phase THE SYSTEM SHALL return the same text both times, character for character.
- **AC-10** WHEN the instructions are returned THE SYSTEM SHALL include no text taken from the run's other documents, its evidence, its decisions, its goal or the memory of earlier sessions.

What is kept:

- **AC-11** WHEN the instructions are returned THE SYSTEM SHALL record in the run's history that they were issued, with the phase, the visit and the fingerprint.
- **AC-12** WHEN a person asks to see the instructions last issued in a run THE SYSTEM SHALL show their text exactly as it was returned.
- **AC-13** IF a person asks to see the instructions of a run in which none were issued THEN THE SYSTEM SHALL say that none were issued.

What the phase passes on:

- **AC-14** WHEN the code review phase is judged, the review is recorded with the fingerprint of the instructions last issued in this visit, and the change has not altered since they were issued THE SYSTEM SHALL count the review as made.
- **AC-15** WHEN the final audit phase is judged, the audit is recorded with the fingerprint of the instructions last issued in this visit, and the change has not altered since they were issued THE SYSTEM SHALL count the audit as made.
- **AC-16** IF the phase is judged and no instructions were issued in this visit THEN THE SYSTEM SHALL refuse to pass it, saying that the instructions must be asked for.
- **AC-17** IF the phase is judged and the review is recorded with no fingerprint, or with one other than that of the instructions last issued in this visit, THEN THE SYSTEM SHALL refuse to pass it, naming the fingerprint it expects.
- **AC-18** IF the phase is judged and the change has altered since the instructions were issued THEN THE SYSTEM SHALL refuse to pass it, saying that the instructions must be asked for again.

What is refused when asking:

- **AC-19** IF the instructions are asked for where no run is live THEN THE SYSTEM SHALL refuse, record nothing, and say that there is no run.
- **AC-20** IF the instructions are asked for while the run is in a phase other than the code review or the final audit of a feature run THEN THE SYSTEM SHALL refuse, record nothing, and name the phases that have instructions.
- **AC-21** IF the instructions are asked for and the run's specification cannot be read THEN THE SYSTEM SHALL refuse, record nothing, and name the file it looked for.
- **AC-22** IF the instructions are asked for and nothing has changed since the run began THEN THE SYSTEM SHALL refuse, record nothing, and say that there is nothing to review.
- **AC-23** IF the run's specification is longer than 100,000 characters THEN THE SYSTEM SHALL refuse, record nothing, and state the limit.

What the builder is told:

- **AC-24** WHEN a feature run enters its code review phase THE SYSTEM SHALL tell the session to ask for the instructions and to pass them, unchanged and with nothing added, to a session that has not seen the building of the work.
- **AC-25** WHEN a feature run enters its final audit phase THE SYSTEM SHALL tell the session to ask for the instructions and to pass them, unchanged and with nothing added, to a session that has not seen the building of the work.

## Non-goals

- Starting the reviewing session. The session that built the work passes the instructions on; lilcaddie does not launch a reviewer, under the driver or otherwise.
- Proving that the reviewing session was fresh. lilcaddie holds the phase to the instructions it issued; it cannot see what else a harness gave the reviewer.
- Splitting a review into one pass for meeting the specification and another for the quality of the code. That is separate work in the queue.
- Changing what a code review looks for, or how severe a finding must be to send the work back. The final audit is the one exception: its reviewer is given only the specification and the change, so it judges each acceptance criterion against the change alone (the code that delivers it and the test that proves it) and no longer reads the plan, the architecture or the other phases' documents. The building agent still checks, before the audit passes, that every Critical and Important finding of the review is resolved.
- The plan audit of the feature flow, and the reviews of every other flow.
- Choosing a different model or harness for the reviewer than for the builder.
- Showing the instructions in the web viewer.

## Assumptions

- Anyone who can work on the run in its checkout may ask for the instructions, and anyone who can read the run may see them; there is no narrower permission, as with a run's other records.
- The reviewer is given the specification and the change only, as the accepted goal says. Today's review also reads the plan and the architecture; where a check needs them (whether the code fits the design), the reviewer judges fit against the code around the change instead.
- The change includes work not yet committed, since a feature run does not commit until its last phase.
- A person reads the issued instructions at the command line. Nothing on a screen changes, so `has_ui` is false.
- The reviewing session writes the review document; the session that asked records the verdict and the fingerprint the reviewer returns, since a session started by a harness may have no lilcaddie tools.
- The limits (200,000 characters of change, 100,000 of specification) are chosen so the instructions fit in one session's context with room to work; a larger change is still reviewed, from the files.

## Clarifications

Asked on 2026-12-05:

- Q: Once lilcaddie has built the instructions, who starts the session that reviews from them? A: The builder hands them over; lilcaddie does not start the reviewer.
- Q: Which phases get lilcaddie-built instructions in this piece of work? A: The feature flow's code review and final audit.

## Open questions

None.
