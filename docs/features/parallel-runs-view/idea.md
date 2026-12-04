# Parallel runs, seen in one place

## Problem

A person often has several pieces of work going at once: one agent in the
main folder, others in copies of the repository made for them, and more in
other applications. The dashboard's first page shows only the run in the
folder it was started from. To learn what else is going, the person has to
open another page for each place, or start another dashboard there. This
was seen on 2026-12-03: three sessions worked in one repository, one run
was held for a person, a second ran beside it in a copy, and the first page
showed one of them. Starting that second run also took several steps by
hand, because a new copy of the repository does not come ready for a run.

## Who it is for

A developer who runs several agents at once, on one repository or several,
and opens the dashboard to answer one question: what is going right now,
where, and does any of it wait on me?

## Success looks like

- The first page lists every run going now, in every copy of this
  repository and in every application on the person's list.
- Each listed run says where it is, what it is for, how far it has got, and
  whether it is working or waiting on a person.
- A run that waits on a person stands out from those that are working, and
  says in which place the person has to act.
- A person starts a piece of work beside the one already going with one
  step, in a copy of its own, and it appears on the first page without the
  dashboard being restarted.
- The list keeps itself up to date while the page is open.

## Out of scope

- More than one run at a time in the same folder. One run to a copy stays
  the rule; the owner chose this on 2026-12-03.
- Approving, stopping or changing a run from the dashboard. It stays a
  page for looking.
- Runs on another machine, or in a sandbox whose record this machine
  cannot read.
- Runs that have ended. They stay where they are shown today.
