# Clubhouse: a checkout's record reaches the organisation's server

## Problem

lilcaddie records what an agent did and what checked it, but the record stays
beside one checkout on one developer's machine. Anyone else has to take the
agent's, or the developer's, word that work is done. The owner stated this
problem and approved a first version on 2026-12-14; no one else has confirmed
it yet (A-1 in the product brief). No record has so far been received on
another machine, so everything else planned for Clubhouse rests on this step.
This is the first slice of that version: features F-1 and F-2.

## Who it is for

- A developer driving agents, who wants their work believed without writing a
  status report.
- The owner of a repository, who must decide how much of its record may leave
  the machine before any of it does.
- A colleague who was not there, and wants to see that a record arrived and
  whether it has been changed since it was made.

## Success looks like

- A developer links a checkout once, and its finished and running work then
  appears on the organisation's server.
- Nothing leaves a machine until the repository's owner has chosen a level,
  and the owner can see exactly what was sent.
- A colleague opens a page in a browser and sees each linked checkout, what
  was received from it, when, and whether it verified.
- A record that was altered, has a piece missing, or comes from a checkout
  that is not linked is refused, and the page shows that it was refused.
- With the server unreachable, the developer's work carries on unharmed and
  the record arrives later, once.

## Out of scope

- Company sign-in, roles and separate projects (F-3). Until they exist this
  slice is for one trusted group on one private server, not for general use.
- The proof page for a piece of work (F-4) and criteria matched to tests
  (F-5).
- Anything in another tracker (F-6).
- Writing ideas, specifications or tickets in Clubhouse.
- Approving, accepting or starting work from the browser, or sending anything
  down to a checkout.
- Forwarding the activity log: the prompts given to agents and their calls.
