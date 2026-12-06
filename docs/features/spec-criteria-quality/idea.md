# A specification is held to the quality of its acceptance criteria

## Problem

Today a feature's specification passes its phase once it has the right
headings and none of them is empty. Nothing looks at what the acceptance
criteria say. A criterion such as "the page is easy to use" passes, and so
does one that asserts something technical that nothing would show to be true,
and one whose check is a thing nobody can carry out. Every later phase is
built on those criteria: the tests are written from them, and the review asks
whether they were met. A criterion that cannot be judged is found late, by a
reviewer, or not at all. A review of the flows on 2026-12-05 against
published work found these three kinds of weak criterion to be what reviewers
of agent-written specifications most often object to; that has not been
measured in this project.

## Who it is for

A person who starts a feature run and leaves an agent to write its
specification, and who wants to know that each criterion they later approve
work against can be judged true or false. And the agent in the later phases,
which writes tests and reviews work from those criteria.

## Success looks like

- A specification whose criterion rests on a matter of taste, with nothing a
  person could observe, does not pass its phase.
- A specification whose criterion makes a technical claim, and names nothing
  that would prove it, does not pass its phase.
- A specification whose criterion names a check that cannot be carried out
  does not pass its phase.
- Each refusal names the criterion and says which of the three it is, so the
  agent can rewrite that criterion and nothing else.
- A specification whose every criterion is observable, proven and checkable
  passes as it does today.

## Out of scope

- Judging whether the criteria are the right ones for the feature, or whether
  any are missing. That stays with the person and the review.
- Clarifying the specification by asking the person questions. That is a
  separate piece of work.
- Giving criteria a priority or an order.
- Holding the documents of other phases, or of other flows, to the same bar.
- Rewriting a weak criterion for the agent. The refusal says what is wrong;
  the agent rewrites it.
