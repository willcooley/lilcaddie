# Clubhouse shows runs while they are under way

## Problem

A Clubhouse server learns of a run by itself only once the run has ended. Until
then its board cannot say that an agent is working, and a run that waits for a
person's approval is not listed under what needs a person, unless somebody
sends its record by hand. So the two columns a product owner looks at first are
empty or wrong while the work happens. What a page shows also stays as it was
when it was opened, and nothing tells a reader that a run said to be under way
was last heard from long ago. The guide says when a record is sent, and a
review of the product on 28 December 2026 found the consequence.

## Who it is for

- A product owner, who wants to open the board and see what agents are working
  on now and what waits for a person.
- A developer whose agents do the work, who wants their team to see that a run
  waits for an approval without sending anything by hand.

## Success looks like

- A run started on a ticket shows under "Agent working" while it is under way,
  without anybody sending its record.
- A run that comes to wait for a person shows under "Needs you" while it waits,
  and leaves it once a person has let it go on.
- A board left open shows such a change without being loaded again.
- A run said to be under way that has sent nothing for a long time is shown as
  not heard from, and not as if it were certainly still going.
- An agent's work goes on the same, and no slower that a person would notice,
  where the server is slow or cannot be reached.

## Out of scope

- Sending anything more of a run than its record holds today, or at a level a
  person did not choose.
- Showing what an agent does between two phases, such as its commands or
  messages.
- Telling anybody by email, chat or otherwise that a run waits. That is a
  feature of its own.
- Approving, rejecting, starting or stopping a run from Clubhouse.
- Sending from a checkout that is not linked, or where the level is off.
