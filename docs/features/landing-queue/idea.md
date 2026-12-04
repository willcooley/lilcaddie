# Land the branches finished work came back on

## Problem

lilcaddie can take several pieces of accepted work from its queue while a
person is away and bring each back as a branch of its own. There it stops.
Each branch passed its own run's gates on its own copy of the repository,
and nothing has checked that they hold together: two pieces can each be
right and break each other. A person coming back to five branches has to
merge them one at a time, run the checks after each, and work out by hand
which one is at fault when the result fails. The roadmap describes the
queue as bringing work "back on a branch" and marking it done; what happens
between those branches and the main line is not built. Other tools in this
space treat that step as its own stage: a queue that tests finished work
together before it lands, and splits a failing batch to find the piece that
breaks it.

## Who it is for

A developer who let several pieces of work be done unattended and now has
that many branches to bring together.

## Success looks like

- One command takes a set of finished branches, builds one combined branch
  from them on top of the main line, and judges it with the repository's
  own gates.
- If the combination holds, the person is left with one branch that holds
  all of them, ready to merge.
- If it does not, lilcaddie finds which branch or branches break it, leaves
  a combined branch of the ones that hold, and names the ones left out and
  why.
- A branch that does not merge cleanly is left out and named, without
  stopping the rest.
- The main line itself, and every branch given, is left exactly as it was.

## Out of scope

- Merging into the main line, or pushing anything. The person does that
  with the branch lilcaddie leaves.
- Resolving a conflict, or asking an agent to.
- Sending a branch that was left out back to an agent to be fixed.
- Pull requests on a code host: this is local branches.
- Deciding the order work should land in beyond the order given.
