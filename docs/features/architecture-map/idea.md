# Architecture map

## Problem

The dashboard shows the work done on an application, but not the application
itself. Someone who opens it cannot see what the application is made of, how
its parts connect, or how it works, so they have to read source and documents
to find out. The facts that could tell them (which parts there are, what
depends on what, which parts most others lean on) are already given to agents
as lists of text, and a person never sees them. The project's own written
rules and standards have the same trouble: they say how the code must be
built, but nothing shows, on the part concerned, where the code departs from
them. So weak spots and broken rules are found one at a time, by whoever
happens to be working there.

## Who it is for

- **A person who owns, joins or reviews an application**, and wants to
  understand it cold: what it is made of, how it works, where it is weak and
  where it breaks its own rules.
- **A coding agent about to change it**, which needs the same picture before
  it plans or edits, in a form it can read, so that it works from the same
  facts the person sees.

## Success looks like

- A person opens an application in the dashboard and sees it as a network
  diagram of its main parts and their connections. They open a part to see
  what is inside it, down to a single feature, and always know where they are
  and how to go back up.
- At every level, plain language says what the part does, how it works with
  its neighbours, and which topics of its architecture matter most, and says
  which of those statements were measured and which were written by someone.
- At every level, the map gives advice on where to improve, most useful
  first. Each piece of advice names the part, the evidence for it and what to
  do about it.
- Where the code does not comply with a rule or standard that the project's
  own files set, the part is marked. The mark names the rule, where it is
  written and where it is broken. A rule that was not checked is shown as not
  checked, never as met.
- An agent asks for any part of the map and gets the same parts, connections,
  explanations, advice and compliance results that the person sees.

## Out of scope

- Drawing or editing the architecture by hand: the map shows the application
  as it is, not a design someone would like.
- Changing code: the map gives advice and names broken rules, and fixes
  nothing itself.
- Stopping work: a broken rule shown on the map does not block a run. The
  checks that do so today stay as they are.
- Watching the application while it runs: no traffic, timings or errors from
  a live system.
- One map across several applications: each application has a map of its own.
- Writing new rules or standards for a project: the map reads those it has.
