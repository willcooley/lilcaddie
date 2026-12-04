# A gate that judges the pull request

## Problem

A lilcaddie run ends when its own gates pass, on the machine where the work
was done. What decides whether the work can merge happens afterwards and
somewhere else: the checks a code host runs on the pull request, and what a
reviewer says there. Today nothing connects the two. An agent finishes its
run, the pull request's checks fail an hour later, and nobody is told until
a person looks; the agent that could have fixed it has already been told it
was done. The project's roadmap lists this among what is open for pull
requests, and other tools in this space make it their main loop: a failed
check or a review comment goes back to the agent that owns the branch until
the pull request is ready.

## Who it is for

A developer whose loop ends in a pull request, and who wants the run to
stay open, and the agent kept at work, until that pull request is ready to
merge.

## Success looks like

- A loop can have a phase that passes only when the branch's pull request
  has every check passing and no reviewer asking for changes.
- When it does not pass, the agent is told which checks failed, or that a
  reviewer asked for changes, and how to read the details.
- Checks that are still running are told apart from checks that failed, and
  a person can have the gate wait for them for a while.
- A machine without the code host's tool, or not signed in to it, is told
  so plainly and the phase is not counted as failed work.
- The gate reads from the code host and changes nothing there.

## Out of scope

- Opening, updating, merging or commenting on a pull request. The gate only
  looks.
- Code hosts other than GitHub in what ships; the commands it runs are
  settings, so another tool that answers in the same form could stand in.
- Reading review comments into the run. The agent is told how to read them.
- Adding the phase to the flows that ship. A person adds it to their loop.
- Deciding whether a failing check is the change's fault.
