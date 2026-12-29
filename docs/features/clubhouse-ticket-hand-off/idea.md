# Handing a ticket to an agent

## Problem

A person writes in a Clubhouse ticket what is wanted, in a title and a
description. To have an agent work on it they copy a command from the ticket,
and that command carries nothing of what they wrote: it names the ticket by its
key and leaves a blank, "what to build", for them to fill in again. An agent
that is given only the key cannot look the ticket up, so it works from one
retyped sentence, and the details in the description are lost unless somebody
pastes them by hand. The owner was asked on 29 December 2026 how the words
should reach the agent, and chose that the checkout reads the ticket itself,
which it may not do today.

## Who it is for

- A person who hands a ticket to an agent, and wants to copy one command and
  run it as it is, in whatever terminal they use.
- An agent that starts or takes over work on a ticket, in the first session or
  a later one, and needs to know what was asked for.
- An administrator, who wants to be sure that a linked checkout is given no
  ticket that is none of its business.

## Success looks like

- The command copied from a ticket runs as it was copied, with nothing to fill
  in, and the run it starts is about what the ticket says.
- An agent working on that run sees the ticket's title and description, in the
  first session and in every later one, and sees that they are the words of a
  ticket: they say what is wanted and give no permission for anything.
- The person who starts the run sees which ticket was read before the agent
  starts on it.
- A checkout is given only the tickets of the projects its repository belongs
  to. For any other ticket it hears the same as for one that does not exist.
- When the ticket cannot be read, the person is told why and what to do, and no
  run is started about something else.

## Out of scope

- Starting a run from the Clubhouse page. A run is started where its checkout
  is, as today.
- Changing a ticket from a checkout, or listing tickets there.
- Following a ticket that is changed after the run started.
- Reading comments, attachments or the other runs of a ticket.
- Handing a ticket to an agent in a checkout that is not linked, other than
  with a goal written by hand, as today.
