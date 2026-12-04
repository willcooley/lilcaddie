# One attention item when a run stops for a person

## Problem

When a run stops for a person, what they are shown is thin and what they
can answer is one bit. A held decision appears in a catch-up as a single
sentence, the question and what the agent would choose, with one command
that approves it. The agent's reason and the other options it named are in
the record and are not shown. If the person wants a different option, the
only moves are to reject, which tells the agent nothing about what they
want instead, or to approve and then explain in a chat the agent may never
read again. A run that stopped because its gates kept failing says only
that it stopped and why in a phrase; which checks failed and what they last
said is a second command away. For someone answering from a phone between
other things, that is the difference between deciding now and deciding
later.

## Who it is for

A developer who is away from the machine and is asked to decide something,
and the agent that then has to carry on from what they decided.

## Success looks like

- A held decision is shown as one item: the question, why the agent asks,
  what it recommends, the options it named, and for each choice the exact
  command that makes it.
- The person can approve with a choice of their own, one of the options or
  their own words, in one command.
- The agent is then shown what the person chose and that a person chose it.
- A run stopped by failing checks is shown with the checks that failed and
  what each last said, and the commands that continue or end it.
- Approving without naming a choice works exactly as it does today.

## Out of scope

- A page of the web viewer. This is the catch-up a person reads in a
  terminal or a chat.
- Letting an agent answer for a person, or approve anything.
- A conversation: one question, one answer.
- Asking the agent to recommend something when its checks fail. It may
  record a decision, as today.
- Changing which decisions are held for a person.
