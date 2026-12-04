# A run's decisions stop crowding later runs

## Problem

Every decision an agent records during a run is kept as a memory for the
whole loop, and every later run of that loop is shown it. The decisions of
one piece of work are mostly about that piece of work, so they pile up in
front of agents doing something else. The project measured this on four
real runs of one loop: by the fourth, six of the eight memories shown were
earlier runs' answers to their own questions; one carried a rule forward
usefully and the rest were about other work. A status shows only a handful
of memories, so each stale decision pushes out a lesson, a correction or a
warning that would have helped. The roadmap records the finding and says
whether it should stay this way is the owner's to decide.

## Who it is for

An agent starting a run, which should be shown what bears on its work, and
the developer who pays for every line an agent is shown and acts on.

## Success looks like

- A decision recorded in a run is shown throughout that run, as today.
- A decision from an earlier run is shown to the next few runs of the loop
  and then stops being shown.
- A decision that is no longer shown can still be found by searching the
  memories, and still appears in the list of all of them.
- Lessons, corrections, warnings, facts and preferences are shown as they
  are today.
- A person can say how many later runs see a decision, including none and
  "as before".

## Out of scope

- Deleting or retiring any memory. Nothing is removed.
- Deciding by a model whether a decision is still relevant.
- Changing how memories other than decisions are chosen or ordered.
- Summarising old decisions into one.
- Turning a decision into a lasting rule automatically; a person does that
  with the commands that exist.
