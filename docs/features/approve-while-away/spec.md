# Approve while away — specification

## Summary

The owner of a repository answers what waits for them from a phone they have
enrolled: they approve or reject a held decision, and approve a waiting run.
Each answer carries a proof made on that phone, which nothing on the computer
can make, so an agent session can neither give an answer nor change one.

Words used below, each with one meaning:

- **Owner**: a person enrolled as an approver of the repository.
- **Phone**: a device the owner enrolled at the computer, once, beforehand.
- **Agent**: a process lilcaddie recognises as an agent session, or anything
  it starts.
- **Answer**: an approval of one held decision, a rejection of one held
  decision, or an approval of one run.
- **Request**: what the phone is shown to answer: one item of one run.
- **Proof**: what the phone makes when the owner agrees to a request.

## Acceptance criteria

### Answering

- **AC-1** WHEN the owner approves a held decision on the phone THE SYSTEM SHALL record that decision as approved by that phone's name.
- **AC-2** WHEN the owner rejects a held decision on the phone THE SYSTEM SHALL record that decision as rejected by that phone's name.
- **AC-3** WHEN the owner approves a run with no held decision on the phone THE SYSTEM SHALL record an approval of that run's current phase by that phone's name.
- **AC-4** WHEN an escalated run is approved from the phone THE SYSTEM SHALL set the run to active, as an approval at a terminal does.
- **AC-5** IF a run still holds a decision when its approval is asked for on the phone THEN THE SYSTEM SHALL refuse to approve the run, naming each held decision to answer first.
- **AC-6** WHEN several items wait THE SYSTEM SHALL let the owner answer each with a request of its own.

### What the phone shows

- **AC-7** WHEN the phone shows a request about a decision THE SYSTEM SHALL show its question, what was chosen, the reason given, the run's goal, the repository's name.
- **AC-8** WHEN the phone shows a request about a run THE SYSTEM SHALL show the run's goal, its phase, what the run rested on, the repository's name.
- **AC-9** WHEN an answer from the phone is recorded THE SYSTEM SHALL have checked that the proof covers the text the phone showed.
- **AC-10** IF what a run rested on cannot be read THEN THE SYSTEM SHALL offer no request to approve that run.
- **AC-11** IF the text of a request is longer than 6,000 characters THEN THE SYSTEM SHALL mark on the phone where the text was cut.

### Only the owner

- **AC-12** IF an agent submits an answer without a proof THEN THE SYSTEM SHALL refuse it with `E_HUMAN_ONLY`, recording nothing.
- **AC-13** IF an answer carries a proof not made by an enrolled phone THEN THE SYSTEM SHALL refuse it, recording nothing.
- **AC-14** IF a proof made for one request is given for another decision, run, phase or kind of answer THEN THE SYSTEM SHALL refuse it, recording nothing.
- **AC-15** IF a proof that was already accepted is given again THEN THE SYSTEM SHALL refuse it, recording nothing.
- **AC-16** IF the run has recorded anything but activity since the request was made THEN THE SYSTEM SHALL refuse the answer, saying to ask for a new request.
- **AC-17** IF the working tree changed since a request to approve a run was made THEN THE SYSTEM SHALL refuse the answer, saying to ask for a new request.
- **AC-18** IF a request is older than its time limit THEN THE SYSTEM SHALL refuse the answer, saying to ask for a new request.
- **AC-19** IF an agent tries to enroll a phone THEN THE SYSTEM SHALL refuse with `E_HUMAN_ONLY`, changing nothing.
- **AC-20** IF an agent runs `lilcaddie approve` or `lilcaddie reject` THEN THE SYSTEM SHALL refuse as it does today, recording nothing.
- **AC-21** IF an answer is larger than 32 KB THEN THE SYSTEM SHALL refuse it before reading its contents.

### Around it

- **AC-22** IF no phone is enrolled in a repository THEN THE SYSTEM SHALL offer no request, saying how the owner enrolls one at the computer.
- **AC-23** WHEN an answer given from the phone is recorded THE SYSTEM SHALL store its proof in the record.
- **AC-24** WHEN the record is checked afterwards THE SYSTEM SHALL verify the proof of each answer given from a phone.
- **AC-25** WHEN a run waits for the owner in a repository with an enrolled phone THE SYSTEM SHALL say in the run's status how the owner answers from the phone.

## Non-goals

- Enrolling the first phone from anywhere but the computer.
- `trust`, `abort`, `repin`, `break-glass`, waivers and work acceptance from a phone.
- A choice of the owner's own words, or another listed option, given from the phone.
- Approving in advance, or several items with one proof.
- Runs whose record is kept apart from the repository's own (`--kept`).
- Taking a chat message as an approval.

## Assumptions

- A phone is a passkey the owner enrolled, as the repository's phones are
  enrolled today; no second kind of phone is added.
- The time limit of a request is one hour unless the design chosen in the
  architecture phase gives a reason for less.
- A person who controls the owner's unlocked phone is taken to be the owner.
- What one phone may answer is every item of the repository it is enrolled in.

## Open questions

None.
