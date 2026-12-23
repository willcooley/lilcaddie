# Clubhouse — problem

## Problem statement

A product owner in an enterprise whose software is built by coding agents
cannot tell whether work an agent reports as done was really done, because the
proof stays inside one harness session on one developer's machine and the
tracker holds only a status somebody typed, which costs them either the time
to check every piece of work by hand or the risk of shipping work nobody
checked.

## Users

- **Product owner of an agent-built product** — wants to write an idea or a
  specification, see it become work, and see proof it was built as specified.
- **Developer driving agents** — wants to hand over finished work with its
  evidence, without writing a status update.
- **Approver of a release** — wants one place listing what waits on a person,
  with the checks behind each item.
- **Team lead across several repositories** — wants to know what each team's
  agents are doing and what is stuck.
- **Security or audit reviewer** — wants to know who approved what, on what
  evidence, and that the record was not edited afterwards.
- **Platform administrator** — wants to run it on the company's own servers,
  with the company's sign-in.
- **Owner of a repository** — wants to decide how much of the record of work
  in that repository may leave developers' machines.

## Evidence

- The owner, who works as a product owner in AI, states that trust in agents
  is the current issue in the industry and that he wants lilcaddie's proof of
  work on the ticket in order to trust it. Source: the owner, in the session
  of 2026-12-14. One person's observation; no interview, survey or number
  stands behind it yet. Asked the same day whether anyone else's evidence
  exists, the owner answered that it is only his own view.
- lilcaddie records loop state, gate results, evidence and decisions in an
  append-only, hash-chained ledger kept outside the harness, in one SQLite
  file beside one checkout. Source: `docs/ARCHITECTURE.md`, sections 1 and 2.
- That record has been used by one person on one machine. No run's record has
  crossed machines, and only Claude Code has run lilcaddie's hooks or been
  driven by it. Source: the status table in `docs/GUIDE.md`.
- lilcaddie's viewer already shows applications, work, runs, documents and
  agents, to one person, on the machine the work runs on. Source: the same
  status table.
- No conversation with a second organisation, team or product owner about
  this problem is on record. Source: `docs/ROADMAP.md`, where every request
  comes from the owner.

## Assumptions

- **A-1** Product owners and approvers in enterprises do not trust agents'
  reports of finished work, and this slows or blocks their use of agents.
- **A-2** Seeing a recorded, verifiable trail on the ticket (gates passed,
  evidence, signed approvals) would make those people trust the work more
  than a typed status does.
- **A-3** An enterprise will run lilcaddie on every repository and checkout
  where agents work, which the product needs before it can show anything.
- **A-4** An enterprise that keeps its established tracker will accept a second application
  beside it, and one without such a tracker will accept this as its tracker.
- **A-5** Organisations will let records of agents' work (states, results,
  and where they opt in, documents and activity) leave developers' machines
  for a shared server they host.
- **A-6** A record forwarded from many checkouts can be verified, attributed
  to the checkout that made it, and kept in step, including after a checkout
  has been offline.
- **A-7** Harnesses other than Claude Code produce a record through lilcaddie
  that is complete enough to show as proof.
- **A-8** A product owner can read the proof without engineering help: a
  17-phase run can be shown in plain language without losing what it proves.
- **A-9** A person can approve from a browser in a way lilcaddie can verify
  on the checkout, so that the server cannot approve on its own.
- **A-10** One owner working with agents can build and support a self-hosted
  product of this size.
- **A-11** Organisations will pay for it, or it pays for itself some other
  way, by enough to cover supporting self-hosted installs.
- **A-12** Nothing already on the market shows verifiable proof of agents'
  work on a ticket well enough that this would be redundant.
