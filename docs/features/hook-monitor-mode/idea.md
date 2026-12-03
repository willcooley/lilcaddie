# Monitor mode for hooks

## Problem

Today lilcaddie's guard has two positions: it refuses an agent's action, or it
is not installed and holds nothing. A team trying lilcaddie on real work
cannot see what it would refuse before it starts refusing, so the first sign
of a guard that is wrong for their repository is an agent stopped in the
middle of its work. The project also has no refusal on record that came from
someone's actual work: every case it keeps of a guard blocking wrongly was
found by reading, not by use. Both are known from the project's own roadmap,
which lists the missing real cases as an open gap.

## Who it is for

A developer adopting lilcaddie in a repository that already has agents
working in it, who wants to learn what the guard would stop before letting it
stop anything. And the people who maintain lilcaddie's guards, who need real
examples of a guard being wrong.

## Success looks like

- A person can put a repository into a mode where the guard never refuses an
  agent's action.
- In that mode, each action the guard would have refused is let through, and
  the agent is told that it would have been refused and why.
- Each such action is kept on the record, with the reason, and can be told
  apart from a real refusal.
- A person can list what would have been refused over a period, and see that
  the repository is in this mode whenever they check its setup or catch up on
  it.
- Leaving the mode is one change by a person, and the guard refuses again
  from the next action.

## Out of scope

- Judging whether a would-be refusal was right or wrong. A person reads the
  list and decides.
- Turning a recorded would-be refusal into a test case automatically.
- Softening the gates that end a phase: a phase still does not pass until its
  gates do. This is about the guard on an agent's actions only.
- Letting an agent choose the mode. Only a person does.
- A third position between warning and refusing, such as refusing some kinds
  of action and warning on others.
