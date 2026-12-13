# The review method on the record

## Problem

A code review in a run is meant to be made by someone who did not write the code. Whether it was is not recorded anywhere a gate or a person can rely on. In the last three feature runs of this repository the review was made by the session that wrote the code, both times it was asked for; that was said in a sentence of the review document and in the closing message, and nowhere else. The run's page, its report and the gates treated those reviews exactly as they would a review by a separate reviewer. A second weakness sits beside it: the reviewer is shown what the scanners and gates found before it has formed a view of its own, so its findings tend to repeat theirs, and nothing shows what it saw by itself.

## Who it is for

The person who approves a run, who needs to know how much weight the review can carry before reading it. And the agent making the review, which today has no way to say plainly "this was me reviewing my own work" that the record keeps.

## Success looks like

- Every review recorded in a run says how it was made: by a separate session, or by the session that wrote the code.
- A review made by the session that wrote the code is marked as weaker wherever the review is shown: in the report a person reads before approving, and on the run's page.
- A review that does not say how it was made is not accepted as a review.
- The reviewer's own judgment is on the record before the findings of scanners and gates are shown to it, and the record shows which came first.
- A person can decide, for a loop, that only a review by a separate session will do, and a run then waits for one.

## Out of scope

- Proving that a session which says it is separate truly is. The record holds what the reviewer states and what lilcaddie can observe about who recorded it; it is not a proof against a reviewer that lies.
- Starting a reviewer session. How a separate reviewer is started stays as it is.
- The security review, the accessibility check and the final audit. This is about the code review only; the same idea may be carried to them later.
- Changing the verdict of past runs, or marking reviews recorded before this change.
