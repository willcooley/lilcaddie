# Honest verdicts

## Problem

A passed gate can say more than was checked. A read of the project on
2026-12-18, set against the threat model of Anthropic's Rattle language, found
six places where this happens. A command lilcaddie runs and records as observed
is tied to the state of the work only after it finishes, so an edit made while
it ran leaves a record that looks current but describes older work. A mutation
score is taken on the agent's word, and the pass message does not say so. A
gate's command is held fixed as text, while the project's own settings that
decide what that text does are free to change. The report a person approves
from leaves out the exceptions the run rested on: waivers, break-glass, repins,
and which passes stood on the agent's own report or on an exit code alone. What
lilcaddie trusts and what it is known not to catch is written in four places
and nowhere as one list. And lilcaddie's own rules for moving a run, and its
record of what happened, are tested by examples only: nothing compares them
with a plain statement of what they should do.

## Who it is for

The person who approves a run. They decide from the report and the approval
prompt, and need to see what each pass rested on and what was set aside,
without reading the record by hand. Second, the person deciding whether to
rely on lilcaddie at all, who needs one page saying what it trusts and where
it is known to fall short. Third, whoever changes lilcaddie's engine, who needs
a wrong change to its rules to be caught by a test.

## Success looks like

1. A command lilcaddie observes is refused as proof when the work changed while
   it ran, and the answer says so and says to run it again.
2. The run report and the approval prompt both list every waiver, break-glass,
   repin and accepted change of the run, and mark each pass that stood on the
   agent's own report, on an exit code alone, or on a check that was not
   enforced. A run with none of these says "none".
3. A pass on a mutation score says where the score came from, and a score the
   agent reported is never shown as one lilcaddie measured.
4. A loop can name the project files that give its gate commands their meaning,
   and a change to one of them during the run is caught the way a change to a
   gate is caught today.
5. One page lists what a passed run guarantees, what lilcaddie trusts, and the
   holes known today, and the other documents point to it. Tests compare the
   rules for moving a run, and the record rebuilt from its history, with a
   plain model of each.

## Out of scope

- Making lilcaddie a security boundary against an agent that sets out to defeat
  it. It stays a set of guardrails, and the new page says so.
- Changing the shipped flows to demand observed proof where they accept the
  agent's report today. This work makes the basis visible; raising the bar is a
  later decision.
- Proving anything formally, or using Rattle or any proof tool.
- Fixing every hole the new page lists. Holes not named above are written down
  and left open.
- Mutation testing of lilcaddie's own test suites.
