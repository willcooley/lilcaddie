# A code review asks first whether the change does what was asked

## Problem

The code review in the feature, bug, migration and debt flows is one list of ten passes, done in one sitting. Whether the change meets its criteria is the first pass, and code quality is checked in the same sitting and goes into the same table. A reviewer can spend its attention on naming, repetition and placement in code that does not do what was asked, and can approve with no record of whether each criterion was checked. Nothing checks that a criterion was looked at. The review of the flows on 2026-12-05 named this as a candidate improvement: review against the specification before judging code quality, as Superpowers does with its two reviewers.

## Who it is for

- The person who approves a run. They want to know that each thing they asked for was checked against the code, before anyone polished it.
- The agent that reviews. It needs to know which criterion to look at first, and that code quality comes second.

## Success looks like

- A review document says, for every criterion of the run, whether the change meets it and where.
- A review that leaves a criterion out, or finds one not met, does not pass its phase, and the refusal names the criterion.
- When a criterion is not met, the review does not go on to judge code quality. It says so, and the work goes back.
- When every criterion is met, the review judges code quality as it does today, and says what it found.
- The person reads the two answers apart in the review: does it do what was asked, and is the code good.

## Out of scope

- Who writes the reviewer's instructions, and whether the reviewer is a fresh session. That is separate work.
- The security flow's review of its fixes, which is held to its findings rather than to criteria.
- Changing the ten things a review looks for, or adding new ones.
- Giving criteria a priority.
- Judging whether a criterion is met with anything but the reviewer's own reading of the code.
