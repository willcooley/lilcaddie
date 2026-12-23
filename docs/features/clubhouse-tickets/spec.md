# Clubhouse tickets — specification

## Summary

A Clubhouse server holds tickets. A person a project names makes a ticket in it, changes it, says how far along it is and gives it to one of the project's people; only an administrator deletes one. A ticket shows the runs that worked on it, each with its outcome and trust mark: a run that named the ticket when it started is added when its first record arrives, and a person adds or removes runs on the ticket's page.

Words used here: a _ticket_ is a piece of work written down in one project: a title, a description, a state and at most one assignee. Its _key_ is `T-` and a number, such as `T-12`. Its _state_ is one of "open", "in progress" and "done". Its _assignee_ is the person it is given to, by email address. A _project person_ is a signed-in person whom the ticket's project names. An _editor_ of a ticket is an administrator or a project person. The _reader_ is whoever signed in with the reader's key. A _run of the project_ is a run of a checkout of a repository the project lists. A run _names_ a ticket where it was started with the ticket's key.

## Acceptance criteria

Making a ticket

- **AC-1** WHEN an administrator or a person a project names makes a ticket in that project with a title of 1 to 200 characters THE SYSTEM SHALL keep the ticket and answer with its key.
- **AC-2** WHEN a ticket is made THE SYSTEM SHALL give it the key `T-` followed by the next whole number, counted from 1 for the whole server.
- **AC-3** WHEN a ticket is made THE SYSTEM SHALL give it the state "open".
- **AC-4** WHEN a ticket is made THE SYSTEM SHALL give it no assignee.
- **AC-5** WHEN a ticket is made with a description of at most 10,000 characters THE SYSTEM SHALL keep the description as it was written, line breaks included.
- **AC-6** IF the title is empty, is only spaces, is longer than 200 characters or holds a line break or another character a reader would not see THEN THE SYSTEM SHALL refuse the ticket with status 400, making nothing.
- **AC-7** IF the description is longer than 10,000 characters or holds a control character other than a line break or a tab THEN THE SYSTEM SHALL refuse the ticket with status 400, making nothing.
- **AC-8** IF a request that makes or changes a ticket is larger than 64 KiB THEN THE SYSTEM SHALL refuse it with status 413, changing nothing.
- **AC-9** IF the project holds 5,000 tickets THEN THE SYSTEM SHALL refuse a new one with status 409, making nothing.
- **AC-10** IF a signed-in person whom the project does not name, and who is no administrator, makes a ticket in it THEN THE SYSTEM SHALL refuse with status 404, as for a project that does not exist, making nothing.
- **AC-11** IF the reader makes a ticket THEN THE SYSTEM SHALL refuse with status 403, making nothing.
- **AC-12** IF nobody is signed in THEN THE SYSTEM SHALL refuse every request about tickets with status 401, changing nothing.

Reading tickets

- **AC-13** WHEN an administrator or the reader asks for the tickets THE SYSTEM SHALL list the tickets of every project, the newest key first, 100 to a page.
- **AC-14** WHEN a signed-in person who is no administrator asks for the tickets THE SYSTEM SHALL list only the tickets of the projects that name them.
- **AC-15** WHEN the tickets of one project are asked for THE SYSTEM SHALL list only that project's tickets, to whoever may read them.
- **AC-16** WHEN a list of tickets is given THE SYSTEM SHALL give for each its key, title, state, assignee and the name of its project.
- **AC-17** WHEN a ticket is opened by whoever may read it THE SYSTEM SHALL give its key, title, description, state, assignee, the name of its project, who made it, when it was made and when it was last changed.
- **AC-18** IF a signed-in person who is no administrator opens a ticket of a project that does not name them THEN THE SYSTEM SHALL answer with status 404, as for a ticket that does not exist.

Changing a ticket

- **AC-19** WHEN an editor of a ticket changes its title to one of 1 to 200 characters THE SYSTEM SHALL keep the new title.
- **AC-20** WHEN an editor of a ticket changes its description to one of at most 10,000 characters THE SYSTEM SHALL keep the new description.
- **AC-21** WHEN an editor of a ticket changes its state to "open", "in progress" or "done" THE SYSTEM SHALL keep the new state.
- **AC-22** IF a change names a state that is none of the three THEN THE SYSTEM SHALL refuse it with status 400, changing nothing.
- **AC-23** IF a change gives a title or a description that a new ticket would be refused for THEN THE SYSTEM SHALL refuse it with status 400, changing nothing.
- **AC-24** IF the ticket was changed after the editor read it THEN THE SYSTEM SHALL refuse the change with status 409, changing nothing.
- **AC-25** IF the reader changes, assigns or deletes a ticket, or adds a run to one or removes one from it, THEN THE SYSTEM SHALL refuse with status 403, changing nothing.
- **AC-26** IF a signed-in person who is no administrator changes or assigns a ticket of a project that does not name them, or adds a run to it or removes one from it, THEN THE SYSTEM SHALL refuse with status 404, changing nothing.

Assigning

- **AC-27** WHEN an editor of a ticket assigns it to an email address its project names THE SYSTEM SHALL keep that address as the ticket's assignee.
- **AC-28** WHEN an editor of a ticket assigns it to nobody THE SYSTEM SHALL keep the ticket without an assignee.
- **AC-29** IF a ticket is assigned to an email address its project does not name THEN THE SYSTEM SHALL refuse with status 409, changing nothing.
- **AC-30** WHEN a ticket's assignee is no longer named by its project THE SYSTEM SHALL go on giving the assignee, marked as no longer in the project.

Deleting

- **AC-31** WHEN an administrator deletes a ticket THE SYSTEM SHALL list and open it no longer.
- **AC-32** WHEN a ticket is deleted THE SYSTEM SHALL keep every run that was on it, with its record.
- **AC-33** WHEN a ticket is deleted THE SYSTEM SHALL give its key to no later ticket.
- **AC-34** IF a signed-in person who is no administrator deletes a ticket THEN THE SYSTEM SHALL refuse with status 403, deleting nothing.

The runs of a ticket

- **AC-35** WHEN an editor of a ticket adds a run of the project to it THE SYSTEM SHALL keep the run on the ticket.
- **AC-36** WHEN a ticket is opened THE SYSTEM SHALL give the runs on it, the most recently received first, each with its checkout, repository, kind of work, state, trust mark and the time its latest record was received.
- **AC-37** IF the run to add is no run of the project, or does not exist, THEN THE SYSTEM SHALL refuse with status 404, changing nothing.
- **AC-38** IF the run to add is on the ticket already THEN THE SYSTEM SHALL refuse with status 409, changing nothing.
- **AC-39** IF the ticket has 200 runs THEN THE SYSTEM SHALL refuse another with status 409, changing nothing.
- **AC-40** WHEN an editor of a ticket removes a run from it THE SYSTEM SHALL give the run on the ticket no longer, keeping the run and its record.
- **AC-41** WHEN an editor of a ticket asks which runs can be added THE SYSTEM SHALL give the 50 most recently received runs of the project that are not on the ticket.
- **AC-42** WHEN the first record of a run arrives, and the run names a ticket of a project that lists the checkout's repository, THE SYSTEM SHALL keep the run on that ticket.
- **AC-43** IF the run names a key that no ticket has, or a ticket of a project that does not list the checkout's repository, or a ticket that has 200 runs, THEN THE SYSTEM SHALL keep the record as any other and add the run to no ticket.
- **AC-44** WHEN a later record of a run arrives THE SYSTEM SHALL add the run to no ticket, so that a run a person removed stays removed.
- **AC-45** WHEN a repository is taken out of a project THE SYSTEM SHALL give its checkouts' runs on that project's tickets no longer.
- **AC-46** WHEN a run is opened THE SYSTEM SHALL give the key and title of each ticket it is on that the caller may read.

Starting a run for a ticket

- **AC-47** WHEN a run is started with a ticket's key, at the command line with `--ticket` or by an agent through `loop_start`, THE SYSTEM SHALL record the key with the run's start.
- **AC-48** WHEN a record of that run is made, at the level `results` as at `full`, THE SYSTEM SHALL carry the key in it.
- **AC-49** IF the text given as a ticket's key is not `T-` followed by a whole number from 1 to 999,999,999 without a leading zero THEN THE SYSTEM SHALL refuse to start the run, saying what a key looks like, and start nothing.
- **AC-50** WHEN the status of a run that names a ticket is shown THE SYSTEM SHALL show the key.

The record of use

- **AC-51** WHEN a ticket is made, changed, assigned or deleted, or a run is added to one or removed from it, by a signed-in caller THE SYSTEM SHALL add one row to the record of use that names the caller and the ticket's key.
- **AC-52** WHEN a run is added to the ticket it names THE SYSTEM SHALL add one row to the record of use that names the ticket's key and the run, and no person.

On the page

- **AC-53** WHEN anybody is signed in THE SYSTEM SHALL show "Tickets" in the navigation bar.
- **AC-54** WHEN the Tickets page is opened THE SYSTEM SHALL show the tickets the caller may read as a table of key, title, state, assignee and project, each key linking to the ticket's page.
- **AC-55** WHEN a list holds more tickets than one page THE SYSTEM SHALL show a "Show more" button that adds the next page below.
- **AC-56** WHEN an administrator, or a person at least one project names, opens the Tickets page THE SYSTEM SHALL show a "Make a ticket" form that takes a project, a title and a description.
- **AC-57** WHEN the reader, or a person no project names, opens the Tickets page THE SYSTEM SHALL show no form for making a ticket.
- **AC-58** WHEN a ticket's page is opened by an editor THE SYSTEM SHALL show controls to change its title, description, state and assignee, the assignee chosen from the project's people.
- **AC-59** WHEN a ticket's page is opened by the reader THE SYSTEM SHALL show the ticket and its runs without any control that changes them.
- **AC-60** WHEN a ticket's page is opened by an administrator THE SYSTEM SHALL show a "Delete" button, which asks in a dialog that names the ticket before anything is deleted.
- **AC-61** WHEN a ticket's page is opened by an editor THE SYSTEM SHALL show an "Add a run" control that lists the runs that can be added, and a "Remove" button beside each run on the ticket.
- **AC-62** WHEN a ticket's page shows a description THE SYSTEM SHALL show it as plain text with its line breaks, treating nothing in it as markup.
- **AC-63** WHEN a project's page is opened THE SYSTEM SHALL show a link to that project's tickets.
- **AC-64** WHEN a run's page is opened THE SYSTEM SHALL show the tickets the run is on, each linking to its page, or nothing about tickets where it is on none.
- **AC-65** IF the server refuses a change made on a page THEN THE SYSTEM SHALL show the server's reason beside the control, in a region a screen reader announces, keeping what the person typed.

## Non-goals

- Showing the documents a run wrote.
- Comments, attachments, labels, priorities, due dates and sub-tickets.
- Telling anybody that a ticket was assigned to them.
- Copying tickets to or from another tracker.
- Starting a run from a ticket.
- Searching tickets by their words, or filtering a list by state or assignee.
- Moving a ticket to another project.
- Bringing a deleted ticket back.

## Assumptions

- Keys are counted for the whole server, not for each project, so that a checkout names a ticket without knowing its project.
- A ticket's state is one of three fixed words. No project defines its own.
- Tickets work the same on a server with company sign-in as on one with accounts: an assignee is any email address the project names, whether that person has signed in yet or not.
- The reader reads every ticket, as the reader's key reads every checkout and run, though it reads no project: a list of tickets gives each project's name and nothing else of the project.
- Removing a person from a project leaves the tickets assigned to them as they are (AC-30); an editor gives them to somebody else.
- A run is on a ticket by the pair of its checkout and its own id. One run may be on several tickets.
- A run names at most one ticket. A ticket that is made after the run's first record arrived is not found by it; a person adds the run.
- The key a run names leaves the machine at the level `results` too. It is a text the person starting the run typed, of a fixed form, and holds nothing of the code.
- A list of tickets holds no description; only a ticket's own page does.
- Deleting a ticket removes it from the server's storage. Its rows in the record of use stay.

## Open questions

None.
