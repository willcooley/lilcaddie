# A piece of work names where it came from

## Problem

Every piece of work in the queue looks the same today: nothing on it says
whether a person or an agent filed it on this machine, or whether it stands
for something kept elsewhere. The owner has agreed a team board, where a
repository's GitHub issues are the list of work every teammate's agents take
from, and each machine's queue holds a copy of the pieces it has taken in.
That cannot be built until a piece can say which issue it stands for: without
it, the same issue could be taken in twice, a later change to the issue could
not be noticed, and a person reading the queue could not tell a piece of
their own from one that came from the board. This is the first of the
board's six steps, and the only one that needs no network.

## Who it is for

The owner of a repository and their teammates, who read the queue to decide
what to accept and what to work on, and the agents that read it to find
work. Both need to see, for each piece, whether it is local or stands for an
issue, and which one. It is also for the later steps of the team board,
which add and compare linked pieces and rely on this record being there.

## Success looks like

- A piece filed as it is today is recorded as local, and names no issue.
- A queue recorded before this change opens as before, and every piece in
  it reads as local.
- A piece can be added that names one GitHub issue, and what the issue's
  text was when it was taken in is kept with it, in the piece and in the
  record of its being added.
- A second piece naming an issue that another piece already names is
  refused, saying which piece has it, and nothing is recorded.
- Wherever the queue is shown, to a person at the command line, as a
  document, to an agent, or in the dashboard, a linked piece says which
  issue it names.

## Out of scope

- Reading anything from GitHub, or starting any program to do so. In this
  step a linked piece is added only by a test.
- `lilcaddie work sync`, the board's setting, and taking issues in.
- A GitHub login on an approver, and who a claimant is.
- Claiming, keeping or releasing a piece across machines, and anything
  written on an issue.
- Closing a linked piece from a merged pull request.
- Any host but GitHub.
