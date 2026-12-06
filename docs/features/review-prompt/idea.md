# A review's instructions written by lilcaddie, not by the builder

## Problem

When a run reaches a phase that reviews or audits the work, the session that judges it is today the one that built it, or one that the builder briefs in its own words. The builder knows what it meant to do, what it found hard and what it chose to leave, and all of that reaches the reviewer: in the conversation they share, or in the wording of the request the builder writes for it. A reviewer told "check that the change is sound; the tricky part is already handled" looks where it is pointed and passes what it is told is fine. Nothing in a run checks where the reviewer's instructions came from, so a review can pass that never weighed the change against what was asked for. A review of the flows on 2026-12-05 against other specification tools and 2026 studies named this as one of eight gaps: the tools that do best give the reviewer only the change and the requirements, in a session that saw nothing of the building.

## Who it is for

The person who starts a run and relies on its review and audit before approving the result. They want a review that would have been the same whoever built the change, and to be able to see what the reviewer was told. It is also for the reviewing session, which needs everything required to judge the change, and nothing that tells it what to conclude.

## Success looks like

- At a review or audit phase, lilcaddie produces the reviewer's instructions itself, and they hold the change that was made and the specification it is to be judged against.
- The instructions are the same for the same change and specification, whichever session asks for them and whatever was said while the work was built.
- Nothing the builder wrote about its own work, other than the change itself and the agreed specification, appears in them.
- The instructions say they are for a session that did not build the work, and a session that has only them can carry out the review.
- A person can read afterwards exactly what the reviewer was told, and a review phase does not pass on a review made from other instructions.

## Out of scope

- Splitting a review into one pass for meeting the specification and another for the quality of the code. That is separate work in the queue.
- Changing what a review looks for, or how severe a finding must be to send the work back.
- Reviews in flows that have no specification to judge against.
- Choosing a different model or harness for the reviewer than for the builder.
- Rewording the instructions of the phases that build the work.
