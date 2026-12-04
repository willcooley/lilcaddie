# Parallel runs, seen in one place — specification

## Summary

The dashboard's first page lists every run going now, in every checkout of
this repository and of each application on the person's list, with where
each is and whether it waits on a person. A person starts a workflow in a
checkout of its own with one command, so that it runs beside whatever is
already going.

In this document a **checkout** is one folder holding a copy of a
repository's files, and a **live run** is a run that is working, paused or
waiting on a person.

## Acceptance criteria

- **AC-1** WHEN the first page is opened THE SYSTEM SHALL list every live run in each checkout of this repository.
- **AC-2** WHEN the first page is opened THE SYSTEM SHALL list every live run in each checkout of each application on the person's list.
- **AC-3** WHEN a live run is listed THE SYSTEM SHALL show the application's name, the checkout's branch and the checkout's folder.
- **AC-4** WHEN a live run is listed THE SYSTEM SHALL show the run's goal, its workflow's name and its current phase as a position, such as "3 of 17".
- **AC-5** WHEN a live run is listed THE SYSTEM SHALL show whether the run is working, paused or waiting on a person.
- **AC-6** WHEN a listed run waits on a person THE SYSTEM SHALL place it before every run that does not.
- **AC-7** WHEN a listed run waits on a person THE SYSTEM SHALL show the folder in which the person has to act.
- **AC-8** WHEN a run starts, ends or changes phase in a listed checkout while the first page is open THE SYSTEM SHALL show the change within 10 seconds, measured in the browser, without the page being reloaded.
- **AC-9** IF no run is live in any checkout THEN THE SYSTEM SHALL say on the first page that nothing is going now.
- **AC-10** IF a checkout's record cannot be read THEN THE SYSTEM SHALL list the live runs of the other checkouts.
- **AC-11** IF a checkout's record cannot be read THEN THE SYSTEM SHALL name that checkout on the first page as not read.
- **AC-12** IF more than 50 runs are live THEN THE SYSTEM SHALL list 50 of them, those waiting on a person first, then the most recently active.
- **AC-13** IF more than 50 runs are live THEN THE SYSTEM SHALL say how many are not listed.
- **AC-14** IF the list of live runs is asked for without the dashboard's key THEN THE SYSTEM SHALL refuse with status 401.
- **AC-15** IF the list of live runs is asked for without the dashboard's key THEN THE SYSTEM SHALL send no run.
- **AC-16** WHEN a listed run is chosen THE SYSTEM SHALL open that run's page, showing its checkout's record.
- **AC-17** WHEN a person asks to start a workflow in a checkout of its own THE SYSTEM SHALL make a new checkout of the repository in a folder beside it, on a new branch.
- **AC-18** WHEN a person asks to start a workflow in a checkout of its own THE SYSTEM SHALL give the new checkout the definitions the repository has.
- **AC-19** WHEN a person asks to start a workflow in a checkout of its own THE SYSTEM SHALL start a run of that workflow in the new checkout with the goal given.
- **AC-20** WHEN a run is started in a checkout of its own THE SYSTEM SHALL print the new checkout's folder, its branch and the run's id.
- **AC-21** IF an agent asks to start a workflow in a checkout of its own THEN THE SYSTEM SHALL refuse, making no checkout and no branch.
- **AC-22** IF the repository's definitions are not ones a person has agreed to run THEN THE SYSTEM SHALL refuse to start a workflow in a checkout of its own, making no checkout and no branch.
- **AC-23** IF the goal given is longer than 2,000 characters THEN THE SYSTEM SHALL refuse to start a workflow in a checkout of its own, making no checkout and no branch.
- **AC-24** IF the folder or the branch the new checkout would take already exists THEN THE SYSTEM SHALL refuse, changing neither.
- **AC-25** IF the folder is not a git repository with a commit THEN THE SYSTEM SHALL refuse to start a workflow in a checkout of its own.

## Non-goals

- More than one live run in the same checkout. One run to a checkout stays
  the rule.
- Approving, stopping or changing a run from the dashboard.
- Runs on another machine, or in a sandbox whose record this machine cannot
  read.
- Runs that have ended: they stay on the pages that show them today.

## Assumptions

- Who may read the list: anyone holding the dashboard's key, as for every
  other page. No one else (AC-14, AC-15).
- Who may start a workflow in a checkout of its own: a person at a
  terminal, as for the one existing command that makes a checkout. Not an
  agent (AC-21).
- "The person's list" is the list of applications the dashboard already
  keeps, and a repository's checkouts are those its git lists.
- The goal's limit, 2,000 characters, is the limit a goal has today.
- 50 is the most the first page lists; the Work and Applications pages
  still show every checkout.
- The new checkout starts from the commit the repository is at. Work not
  yet committed is not carried into it.
- A workflow started this way needs the workflow's name; there is no
  default.

## Open questions

None.
