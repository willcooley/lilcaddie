# Handing a ticket to an agent — specification

## Summary

A run started with a ticket's key in a linked checkout reads the ticket's title and description from the Clubhouse server, keeps them with the run and shows them to the agent in every session of it. The title becomes the run's goal where no goal was given, so the command a person copies from a ticket runs as it is. A checkout is given only the tickets of the projects that list its repository.

Words used here: the _words_ of a ticket are its title and its description. A _reading_ is one request of a checkout for the words of one ticket. A checkout _may ask_ when it is linked to a server, its level is not `off`, its setting names the server it is linked to and a person agreed to the repository's files: what sending a record needs. To _name a ticket_ is to start a run with its key, at the command line with `--ticket` or by an agent through `loop_start`. A _ticket of the checkout_ is one whose project lists the checkout's repository at the time of the reading.

## Acceptance criteria

What the server gives a checkout

- **AC-1** WHEN a linked checkout asks, signed with its key, for a ticket of the checkout THE SYSTEM SHALL answer with the ticket's key, title and description.
- **AC-2** IF the ticket asked for is not a ticket of the checkout THEN THE SYSTEM SHALL refuse with status 404, in the same words as for a ticket that does not exist.
- **AC-3** IF a reading is not signed by the key of a linked checkout, or that checkout was revoked, THEN THE SYSTEM SHALL refuse with status 403, giving nothing of any ticket.
- **AC-4** IF a reading was signed for another server THEN THE SYSTEM SHALL refuse with status 403, giving nothing of any ticket.
- **AC-5** IF a reading was signed more than 5 minutes from the server's time THEN THE SYSTEM SHALL refuse with status 403, giving nothing of any ticket.
- **AC-6** IF what a checkout signed was made to send a record or to be linked THEN THE SYSTEM SHALL refuse it as a reading with status 403.
- **AC-7** IF a checkout made 60 readings in the last minute THEN THE SYSTEM SHALL refuse another with status 429.
- **AC-8** IF the body of a reading is larger than 4 KiB THEN THE SYSTEM SHALL refuse it with status 413.
- **AC-9** IF the body of a reading is not of the form a reading has, or names no ticket's key, THEN THE SYSTEM SHALL refuse it with status 400.
- **AC-10** WHEN a reading is answered THE SYSTEM SHALL leave the ticket, its state and its runs as they were.

Starting a run

- **AC-11** WHEN a run names a ticket in a checkout that may ask THE SYSTEM SHALL read the ticket before the run is started.
- **AC-12** WHEN the ticket was read and no goal was given THE SYSTEM SHALL start the run with the ticket's title as its goal.
- **AC-13** WHEN the ticket was read and a goal was given THE SYSTEM SHALL start the run with the goal that was given.
- **AC-14** WHEN the ticket was read THE SYSTEM SHALL record its words with the run's start.
- **AC-15** WHEN the ticket was read at the command line THE SYSTEM SHALL print its key, its title and the address of the server it was read from.
- **AC-16** IF no goal was given and the ticket could not be read THEN THE SYSTEM SHALL refuse to start the run, saying why and that a goal can be given, and start nothing.
- **AC-17** IF a goal was given and a checkout that is linked could not read the ticket THEN THE SYSTEM SHALL start the run with a warning that says why the ticket was not read.
- **AC-18** WHEN a goal was given in a checkout that is not linked THE SYSTEM SHALL start the run as before, asking no server and giving no warning.
- **AC-19** IF the server has not answered within 5 seconds THEN THE SYSTEM SHALL take the ticket as not read.
- **AC-20** IF the server's answer is not the words of the ticket that was asked for, with a title of 1 to 200 characters and a description of at most 10,000 characters, THEN THE SYSTEM SHALL take the ticket as not read.
- **AC-21** IF a checkout is linked but may not ask THEN THE SYSTEM SHALL take the ticket as not read, without sending anything.
- **AC-22** WHEN the words of a ticket hold what lilcaddie takes for a secret THE SYSTEM SHALL keep them with that part replaced.
- **AC-23** WHEN the words of a ticket hold a character that a reader would not see, other than a line break or a tab, THE SYSTEM SHALL keep them without that character.
- **AC-24** WHEN a run that names a ticket is started in a new checkout beside the repository THE SYSTEM SHALL read the ticket as the checkout it was started from, and record its words with the new run.
- **AC-25** WHEN a run is started without a ticket THE SYSTEM SHALL start it as before, asking no server for a ticket.

What the agent sees

- **AC-26** WHEN the status of a live run whose ticket was read is shown THE SYSTEM SHALL show the ticket's key, its title and the first 1,000 characters of its description.
- **AC-27** WHEN the words of a ticket are shown to an agent THE SYSTEM SHALL say that they were written by people in Clubhouse, say what is wanted, and approve or permit nothing.
- **AC-28** WHEN the words of a ticket are shown to an agent THE SYSTEM SHALL mark every line of them as quoted, so that no line of them reads as a heading or a line of the status.
- **AC-29** WHEN the description is longer than 1,000 characters THE SYSTEM SHALL say in the status how long it is and how to read all of it.
- **AC-30** WHEN the whole ticket is asked for, at the command line or by an agent, THE SYSTEM SHALL give its key, its title and its whole description as they were read when the run started.
- **AC-31** IF the whole ticket is asked for and the run has none that was read THEN THE SYSTEM SHALL say so.
- **AC-32** WHEN the status of a run is shown whose ticket was not read THE SYSTEM SHALL show the ticket's key as before.

What leaves the machine

- **AC-33** WHEN a record of a run is made at the level `results` THE SYSTEM SHALL leave the ticket's words out of it.

On the page

- **AC-34** WHEN a person opens "Hand to an agent" on a ticket THE SYSTEM SHALL show the command `lilcaddie start feature --ticket <key>` with the ticket's key and nothing to fill in.
- **AC-35** WHEN a person opens "Hand to an agent" on a ticket THE SYSTEM SHALL say that lilcaddie reads the ticket's title and description there, and the agent is given them.
- **AC-36** WHEN a person opens "Hand to an agent" on a ticket THE SYSTEM SHALL say what to add to the command where the checkout is not linked.

## Non-goals

- Starting a run from the page.
- Changing or listing tickets from a checkout.
- Reading a ticket again after the run started, or telling a run that its ticket was changed.
- Reading who a ticket is given to, its state, its runs or its history from a checkout.
- Naming a ticket when a run is started by `lilcaddie run`, by a route or in the sandbox's own start.
- Recording each reading in the server's record of use, which holds changes and not what anybody read.

## Assumptions

- The owner chose on 29 December 2026 that a linked checkout may read tickets, limited to the projects that list its repository. Nothing else is opened to a checkout.
- Asking for a ticket needs what sending a record needs. A person who set the level to `off` wants nothing to leave, and the request itself says which checkout works on which ticket.
- Starting with a key, without a goal, in a checkout that is not linked was possible and took over the goal of the run before, or none. It is refused now (AC-16), since the run would be about something else than its ticket.
- The words are kept as they were when the run started, as the goal is, so every session of a run works from the same text and the record shows what the agent was given.
- At the level `full` the ticket's words go to the server with the rest of the run's start. They came from that server.
- The status of a run has 6,000 characters for everything it says, so a long description cannot stand in it whole.
- 60 readings a minute is what a checkout may send of records. A start makes one.

## Open questions

None.
