# The run's record travels with its commits

## Problem

lilcaddie keeps what happened in a run, and a person's signed approval of
it, in a record on the machine where the run was done. The commits that run
produced leave that machine: they are pushed, reviewed and merged somewhere
else. Whoever looks at them there, a reviewer or a check on a pull request,
has no way to tell which run made a commit, whether that run finished, or
whether a person approved it. The project's own roadmap names this as an
open gap: a run's record is not carried into a pull request, and nothing
checks its signatures there. Today the only way to move a record is to
export it to a file by hand and pass the file along beside the code.

## Who it is for

A developer who works with agents on one machine and merges through pull
requests, and a reviewer or an automated check on the other side, who wants
to know that the commits in front of them came out of a run whose gates
passed and that a person approved.

## Success looks like

- A commit made during a run says which run it belongs to, in a form a
  person can read in the commit's message.
- When a run completes, its record can be put where it travels with the
  repository's history, without adding files to the branch being worked on.
- Someone with a clone that has received the history can ask, for a commit
  or a range of commits, which runs they belong to and whether each run's
  record is present, whole and signed by an approver the repository knows.
- A check on a pull request can fail when a commit claims a run whose record
  is missing or does not verify.
- A person who does not want any of this sees no change: nothing is written
  to commits or to the repository's history unless they ask.

## Out of scope

- Deciding that every commit must belong to a run. A commit with no claim is
  not a failure here.
- Carrying the conversation, the prompts or the code map. Only the run's
  record as lilcaddie already exports it.
- Pushing anything. lilcaddie says what to push; a person or their own
  tooling pushes.
- Comments on a pull request, or any call to a code host.
- Rewriting commits that already exist.
