# The review method on the record — specification

## Summary

A code review recorded in a run says how it was made: by a separate session that did not write the change, or by the session that wrote it. A review by the session that wrote the change carries a caveat wherever the review's record is shown, and a loop can refuse it. What the run's checks set aside or could only half confirm is shown to the reviewer after its own judgment is on the record, and the record shows which came first.

In this document "review record" means evidence of kind `review` recorded in a run; "method" is one of the two words `separate` and `author`; "the checks' residue" is the list of waivers that set a finding aside in the run and of caveats on the run's evidence.

## Acceptance criteria

### Stating the method

- **AC-1** WHEN evidence is recorded with a method of `separate` THE SYSTEM SHALL keep the method with the record.
- **AC-2** WHEN evidence is recorded with a method of `author` THE SYSTEM SHALL keep the method with the record.
- **AC-3** WHEN evidence is recorded with a method of `author` THE SYSTEM SHALL keep with the record a caveat saying that it was made by the session that wrote the work.
- **AC-4** WHEN evidence is recorded with no method THE SYSTEM SHALL keep the record as it does today, with no method.
- **AC-5** IF evidence is recorded with a method that is neither `separate` nor `author` THEN THE SYSTEM SHALL refuse it and record nothing.
- **AC-6** WHEN a record that has a method is listed for a person or an agent THE SYSTEM SHALL show its method beside it.

### Gates

- **AC-7** WHEN a gate that counts evidence is set to need a stated method THE SYSTEM SHALL count only records that have one.
- **AC-8** IF such a gate finds records of its kind in the phase and none has a method THEN THE SYSTEM SHALL fail the gate with a message that says the record must state how the review was made and names the two methods.
- **AC-9** WHEN a gate that counts evidence passes on a record whose method is `author` THE SYSTEM SHALL state the caveat in the gate's message.
- **AC-10** WHEN a gate that counts evidence is set to refuse records with a caveat THE SYSTEM SHALL NOT count a record whose method is `author`.
- **AC-11** WHEN a gate that counts evidence is not set to need a stated method THE SYSTEM SHALL count records as it does today.
- **AC-12** WHEN the flows lilcaddie ships are installed THE SYSTEM SHALL set the code review phase of each to need a stated method.

### Where a person reads it

- **AC-13** WHEN a run's report is rendered and the run has a review record with a method THE SYSTEM SHALL show the method of each review record in the report.
- **AC-14** WHEN a run's report is rendered and the run's latest review record has the method `author` THE SYSTEM SHALL say in the report that the review was made by the session that wrote the work and carries less weight than a separate one.
- **AC-15** WHEN a run's report is rendered and the run has no review record with a method THE SYSTEM SHALL render the report as it does today.

### Judgment before the checks' residue

- **AC-16** WHEN lilcaddie writes the instructions a reviewer works from THE SYSTEM SHALL put in them no result of a gate, no waiver and no caveat of the run.
- **AC-17** WHEN a review record with a method is recorded THE SYSTEM SHALL answer with the checks' residue of the run: each waiver that set a finding aside, with its gate, scope and reason, and each caveat on the run's evidence, with the kind of the record.
- **AC-18** WHEN the run has no waiver that set a finding aside and no caveat THE SYSTEM SHALL answer that the checks left nothing aside.
- **AC-19** WHEN the checks' residue is given in answer to a review record THE SYSTEM SHALL keep with that record that it was shown and how many entries it had.
- **AC-20** WHEN a review record with a method is recorded in a visit to a phase in which the checks' residue has already been shown THE SYSTEM SHALL mark the record as made after the residue was shown.
- **AC-21** WHEN a run's report shows a review record with a method THE SYSTEM SHALL say whether the record was made before or after the checks' residue was shown.
- **AC-22** IF the checks' residue has more than 50 entries THEN THE SYSTEM SHALL give the first 50 and say how many there are in all.

### Who may, and limits

- **AC-23** WHEN an agent or a person may record evidence in a run today THE SYSTEM SHALL let them record evidence with a method, under the same rules.
- **AC-24** IF evidence with a method is recorded when no run is live THEN THE SYSTEM SHALL refuse it as it refuses evidence without one, and record nothing.
- **AC-25** IF evidence with a method is recorded by a session whose turn it is not, in a phase with roles, THEN THE SYSTEM SHALL refuse it as it refuses evidence without one, and record nothing.
- **AC-26** WHEN the method is stated on a record of a kind other than `review` THE SYSTEM SHALL keep it and treat the record by the same rules, without answering with the checks' residue.

### Documents

- **AC-27** WHEN a person reads the guide's account of evidence and of the code review THE SYSTEM SHALL show the two methods, the caveat, the gate settings and what the answer to a review record holds.
- **AC-28** WHEN an agent follows the code review skill of a shipped flow THE SYSTEM SHALL tell it to state `separate` when a session that did not write the change wrote the review, and `author` otherwise.

## Non-goals

- Proving the method. lilcaddie keeps what the recorder states; it does not check that a session which says `separate` did not write the change.
- Starting a reviewer session, or changing how one is started.
- The security review, the accessibility check and the final audit.
- Marking review records made before this change, or changing any past run.
- A new page, panel or control in the viewer. The run's page shows the caveat where it already shows a gate's message and a record's summary.
- Changing loops already installed in a repository; they need a stated method only once their flows are installed again and a person agrees to them.

## Assumptions

- The two methods are named `separate` and `author`. A review by a person at a terminal is `separate` when that person did not write the change; no third word is added for it.
- "Carries a caveat" uses the caveat evidence already has for a weak command run: a record with a caveat still counts unless the gate is set to refuse caveats.
- The limit of 50 entries for the checks' residue is chosen to match the 50 findings a gate's message names.
- `has_ui` is false: no screen, control or layout of the viewer changes. The words a gate's message and the report hold change, and the run's page shows those words where it already shows them.
- A record without a method is still accepted (AC-4), so loops written before this change keep working; "a review that does not say how it was made is not accepted" is held by the gate of the shipped flows (AC-8, AC-12), not by refusing the record.

## Open questions

None.
