# Edit-time checks

## Problem

An agent learns that its work breaks a phase's checks only when the phase is
judged: when the session pauses or when the agent says the phase is finished.
Each failed judging uses one of the phase's few attempts. On 2026-12-05 a
feature run escalated in its investigation phase, and another was sent back
from building to test-writing with the code already written, because the
checks were judged while the work was still in progress. The agent had no
earlier, cheaper way to hear what was wrong with the files it had just
changed.

## Who it is for

A person who leaves an agent working through a run and does not want to be
called back to clear attempts spent on mistakes the agent could have put
right at once. And the agent itself, which is trying to finish a phase
within its attempts.

## Success looks like

- Straight after an agent changes files, it is told what the phase's quick
  checks found in those files, in the same words a failing check uses.
- Hearing this uses none of the phase's attempts and none of the run's
  budget of judgings, however many edits are made.
- When the quick checks find nothing, the agent is told nothing.
- The full checks are still judged when the session pauses and when the
  agent says the phase is finished, exactly as before; a quick check that
  passed never stands in for them.
- A person reading the run's history can see that quick checks ran and what
  they found.

## Out of scope

- Stopping or undoing an edit. A quick check reports; it never refuses a
  change.
- Checks that are slow or that judge the whole change, such as running the
  test suite, scanners or a browser. Those stay with the full judging.
- Changing how many attempts a phase has, or when the full checks are
  judged.
- New kinds of check. This only gives existing checks an earlier, cheaper
  moment to speak.
