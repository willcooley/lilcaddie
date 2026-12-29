# Clubhouse shows runs while they are under way — specification

## Summary

A linked checkout sends the record of a run while the run is under way, at each
point where what Clubhouse shows of it would change, and not only when it ends.
The Clubhouse pages that say whose move it is keep themselves up to date while
they are open, and say when a run said to be under way has not been heard from.

Words used here: a run is _under way_ while its state is "active". A run
_waits for a person_ while its state is "escalated". A _linked checkout_ is one
with a link to a server and a level of `results` or `full`. _Sending_ is trying
to have the server take the record of a run as it stands. The _pages that keep
up_ are the Board, Needs you and a ticket's page. A run is _not heard from_
where it is under way and its latest record was received more than 4 hours ago.

## Acceptance criteria

When a record is sent

- **AC-1** WHEN a run is started in a linked checkout THE SYSTEM SHALL send its record.
- **AC-2** WHEN a run enters another phase in a linked checkout THE SYSTEM SHALL send its record.
- **AC-3** WHEN a run comes to wait for a person in a linked checkout THE SYSTEM SHALL send its record.
- **AC-4** WHEN a person's approval lets a waiting run go on in a linked checkout THE SYSTEM SHALL send its record.
- **AC-5** WHEN a run is paused in a linked checkout THE SYSTEM SHALL send its record.
- **AC-6** WHEN a paused run is resumed in a linked checkout THE SYSTEM SHALL send its record.
- **AC-7** WHEN a run ends in a linked checkout THE SYSTEM SHALL send its record, as it does today.
- **AC-8** WHEN a phase is judged and the run stays in that phase, still under way, THE SYSTEM SHALL send nothing.
- **AC-9** WHEN the record of a run under way is sent THE SYSTEM SHALL send it at the level chosen for the repository, holding no field that a record of that level sent at the end of a run would not hold.

When nothing is sent

- **AC-10** IF a checkout is not linked THEN THE SYSTEM SHALL queue no record at any of these points.
- **AC-11** IF the level is `off` THEN THE SYSTEM SHALL queue no record at any of these points.
- **AC-12** IF a person has not trusted the repository's settings as they are now THEN THE SYSTEM SHALL send nothing, the record waiting as one of an ended run does today.

When the server is slow or away

- **AC-13** IF the server does not answer THEN THE SYSTEM SHALL carry out the start, the change of phase, the wait, the approval, the pause or the resumption as if it had answered.
- **AC-14** IF the server does not answer THEN THE SYSTEM SHALL go on after at most 2 seconds spent on sending, for a run that has not ended, measured in the checkout.
- **AC-15** WHEN a record of a run waits and the run reaches another of these points at the same level THE SYSTEM SHALL keep one waiting record of that run, not two.
- **AC-16** WHEN a record that waited is sent THE SYSTEM SHALL send the run as it stands then.
- **AC-17** IF a run changes while its record is being sent THEN THE SYSTEM SHALL send the changed run afterwards, at the latest with the next sending.
- **AC-18** IF the record of a run that has not ended is refused by the server for good THEN THE SYSTEM SHALL still send the record of that run at its next point.
- **AC-19** WHEN a record of a run that has not ended could not be sent THE SYSTEM SHALL say so where it says today that records wait.

What the server does with it

- **AC-20** WHEN the first record of a run that names a ticket arrives while the run is under way THE SYSTEM SHALL put the run on that ticket.
- **AC-21** WHEN that ticket is open THE SYSTEM SHALL give it the state "in progress".
- **AC-22** WHEN a later record of a run arrives THE SYSTEM SHALL show the run in the state that record gives.

What the pages show

- **AC-23** WHEN a ticket's latest run is under way THE SYSTEM SHALL show the ticket in the Board's column "Agent working".
- **AC-24** WHEN a ticket's latest run waits for a person THE SYSTEM SHALL list the ticket on Needs you.
- **AC-25** WHILE one of the pages that keep up is open and visible, WHEN 30 seconds have passed since it last asked THE SYSTEM SHALL ask the server again for what it shows.
- **AC-26** WHEN such an answer differs from what is shown THE SYSTEM SHALL show the new answer without the page being loaded again.
- **AC-27** WHILE such a page is not visible, THE SYSTEM SHALL ask the server for nothing by itself.
- **AC-28** WHEN such a page becomes visible again and 30 seconds or more have passed since it last asked THE SYSTEM SHALL ask at once.
- **AC-29** IF an answer asked for by the page itself does not come THEN THE SYSTEM SHALL go on showing what it showed.
- **AC-30** IF an answer asked for by the page itself does not come THEN THE SYSTEM SHALL say since when the page has not been brought up to date, in a region a screen reader announces.
- **AC-31** WHEN a page brings itself up to date THE SYSTEM SHALL leave the keyboard's focus where it is, where what holds it is still shown.
- **AC-32** WHILE a person has text not yet saved on a ticket's page, THE SYSTEM SHALL keep that text as they wrote it.
- **AC-33** WHILE a person moves a card, or has a dialog of the page open, THE SYSTEM SHALL not change what the page shows by itself.
- **AC-34** WHEN a run is not heard from THE SYSTEM SHALL say so where it shows that run on the pages that keep up and on the run's own page, with when it was last heard from.
- **AC-35** WHEN a run waits for a person, is paused or has ended THE SYSTEM SHALL not say it is not heard from, however old its latest record is.

Who may see it

- **AC-36** WHEN a person asks for a run under way THE SYSTEM SHALL show it to those who may see the runs of its checkout.
- **AC-37** IF a person who may not see the runs of a checkout asks for a run under way there THEN THE SYSTEM SHALL answer with status 404, as for a run that does not exist, changing nothing.
- **AC-38** IF the record of a run under way is larger than 32 MiB or holds more than 20,000 events THEN THE SYSTEM SHALL refuse it as it refuses such a record of an ended run, keeping the record held before.

## Non-goals

- Sending anything of a run that its record does not hold today.
- Sending between two of the points above, such as at each command of an agent.
- Telling anybody by email, chat or otherwise that a run waits.
- Approving, rejecting, starting or stopping a run from Clubhouse.
- Keeping other pages up to date: Projects, Tickets, Repositories, Runs, People.
- Sending from inside the sandbox where that is not done today.

## Assumptions

- 4 hours without a record is long enough to call a run not heard from. An agent
  can work in one phase for hours, so less would say it of runs that go well.
- 30 seconds between two askings is often enough for a board and light enough
  for a server: 20 people with the Board open ask about 40 times a minute.
- 2 seconds is what a start or a change of phase may cost where the server is
  away. An ended run keeps its limit of 5 seconds.
- A level chosen before this feature covers it. What leaves is the same record,
  sent sooner and more than once, and the guide says so.

## Open questions

None.
