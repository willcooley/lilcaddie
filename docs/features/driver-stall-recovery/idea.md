# The driver recovers from a stalled or failed round

## Problem

When lilcaddie drives a harness on its own and a round goes wrong, it gives
up on that harness at once. A round that ends with an error, or runs out of
its hour, puts the harness aside; with one harness named, the driving stops
there, unjudged, and waits for a person. It cannot tell a harness that was
never found from one that hit a passing fault, so it treats both the same.
And it has no notion of a harness that has gone quiet: one that hangs sits
for the whole of its round's time, an hour unless told otherwise, before
anything happens. The roadmap says this of the driver: it "stops, unjudged,
when a round ends with an error", and the watch that notices silence only
sends a notice. A person who left work running comes back to find it
stopped at the first hiccup.

## Who it is for

A developer who starts a driving and walks away, and wants it to get past
the faults that pass by themselves without their being there.

## Success looks like

- Every round that does not work is said to have ended in one of a small,
  fixed set of ways, and the driving's last lines name it for each.
- A harness that has recorded nothing for a time the person chose is
  stopped, without waiting out the whole round.
- A round that failed in a way that may pass is tried again with the same
  harness, after a wait that grows each time and has a ceiling.
- A harness that could not be started at all is not tried again.
- Someone who asks for none of this gets the driving exactly as it is today.

## Out of scope

- Knowing why a harness failed from what it printed: a usage limit, a lost
  login. The ending is told from how the round ended, not from its text.
- Changing how a round that worked is judged.
- Judging what a failed round left behind.
- Driving outside the sandbox.
- Restarting a harness that a person is typing into.
