# Clubhouse tickets

## Problem

A Clubhouse server shows the runs it received, by repository and by project,
and nothing says what each run was for. A team that plans its work has to keep
that in another tool, and somebody reading a run there has no way from the work
that was asked for to the proof that it was done. The owner asked, on 21
December 2026, for tickets on the server itself, so that Clubhouse can be used
on its own and not only beside another tracker: a ticket says what is wanted
and who has it, and shows the runs that worked on it.

## Who it is for

- A person a project names, who wants to write down a piece of work, give it to
  somebody in the project, and see afterwards which runs did it and how each
  ended.
- A person who starts a run for a piece of work, who wants the run to show under
  its ticket without anybody adding it by hand.
- An administrator, who wants to remove a ticket that should not be there.

## Success looks like

- A person a project names makes a ticket in it with a title and a description,
  changes either later, and says how far along it is.
- They give the ticket to one of the project's people, give it to another, or
  take it back so that nobody has it.
- A run that named the ticket when it started shows on the ticket's page once
  its record arrives, with its outcome and its trust mark. A person adds another
  run of the project to the ticket, or takes one off.
- Only an administrator deletes a ticket, after being asked whether they mean
  it. Whoever signed in with the reader's key reads tickets and changes none.
- A person sees the tickets of the projects that name them and of no others.

## Out of scope

- Showing the documents a run wrote. That is the feature that follows this one.
- Comments on a ticket, attachments, labels, priorities, due dates and
  sub-tickets.
- Telling anybody by email or otherwise that a ticket was given to them.
- Copying tickets to or from another tracker such as Jira.
- Starting a run from a ticket. A run is started where its checkout is, as
  today.
- Searching tickets by their words.
