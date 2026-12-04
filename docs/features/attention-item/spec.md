# One attention item when a run stops for a person — specification

## Summary

A catch-up shows each thing that waits for a person as one item with what a
decision needs: the question, the agent's reason, its recommendation, the
options and the command for each. A person can approve a held decision with
a choice of their own, which is recorded in place of the agent's and shown
to the agent afterwards. A run stopped by failing checks is shown with those
checks and what they last said.

Words used here: a **held decision** is one that waits for a person; the
agent's **recommendation** is what it recorded as chosen; a person's
**choice** is the text they approve it with.

## Acceptance criteria

- **AC-1** WHEN a person catches up and a decision is held THE SYSTEM SHALL show for it the question, the agent's reason, its recommendation and each option it named.
- **AC-2** WHEN a held decision is shown in a catch-up THE SYSTEM SHALL give the command that approves the recommendation, the command that approves each other option, and the command that rejects it.
- **AC-3** WHEN a held decision names more than 6 options THE SYSTEM SHALL show the first 6 and say how many more there are.
- **AC-4** WHEN a person approves a held decision with a choice THE SYSTEM SHALL record the decision as approved with that choice.
- **AC-5** WHEN a decision is approved with a choice THE SYSTEM SHALL keep the agent's recommendation in the record, told apart from the person's choice.
- **AC-6** WHEN a decision is approved with a choice that is not one of its options THE SYSTEM SHALL accept it.
- **AC-7** IF the choice given is empty or longer than 2,000 characters THEN THE SYSTEM SHALL refuse the approval, naming the limit, with nothing changed.
- **AC-8** IF an agent asks to approve a decision, with or without a choice THEN THE SYSTEM SHALL refuse, with nothing changed.
- **AC-9** IF a choice is given while approving a run and not one decision THEN THE SYSTEM SHALL refuse, saying a choice answers one decision, with nothing changed.
- **AC-10** IF a choice is given while rejecting a decision THEN THE SYSTEM SHALL refuse, with nothing changed.
- **AC-11** WHEN a decision is approved without a choice THE SYSTEM SHALL record it exactly as it does today.
- **AC-12** WHEN the repository accepts only signed actions and a decision is approved with a choice THE SYSTEM SHALL include the choice in what is signed.
- **AC-13** WHEN a decision has been approved with a choice THE SYSTEM SHALL show the agent, wherever it would have been shown the decision as approved, the person's choice and that a person made it.
- **AC-14** WHEN a decision has been approved with a choice THE SYSTEM SHALL say, in answer to the approval, what was chosen and what the agent had recommended.
- **AC-15** WHEN a person catches up and the run has stopped with no decision held THE SYSTEM SHALL show why the run stopped and, for at most 3 of the checks that last failed, the check and the first 300 characters of what it said.
- **AC-16** WHEN a stopped run is shown in a catch-up THE SYSTEM SHALL give the command that lets it continue and the command that ends it.
- **AC-17** WHEN a catch-up is asked for in the form a script reads THE SYSTEM SHALL give each item's parts separately, with every text an agent wrote marked as such.
- **AC-18** WHEN nothing waits for a person THE SYSTEM SHALL say so exactly as it does today.
- **AC-19** WHEN a catch-up gives a command THE SYSTEM SHALL put into it no text an agent wrote: an option is named there by its number.
- **AC-20** IF the number given for an option is not that of an option the decision names THEN THE SYSTEM SHALL refuse the approval, naming how many options there are, with nothing changed.
- **AC-21** IF a choice is given for a held decision that an agent did not record, such as a lesson to keep or a memory to retire THEN THE SYSTEM SHALL refuse the approval, with nothing changed.

## Non-goals

- The web viewer's pages.
- An answer from anyone but a person at a terminal: the approval stays human-only and signed as today.
- More than one answer to a decision, or a reply to an answer.
- A recommendation where no decision was recorded.
- Changing which decisions are held.

## Assumptions

- Who may approve is decided as today: a person, at a terminal, signed where the repository enrolls approvers. An agent is refused (AC-8). Anyone who can run the command line in the repository may read a catch-up, as today.
- "Wherever it would have been shown the decision as approved" is the memory an approved decision becomes: it then states the person's choice.
- 2,000 characters is the limit a decision's own text already has for what is chosen, if it has one; otherwise it is chosen here.
- Six options and three checks keep an item readable on a phone.
- A person sees the change in a terminal only, so `has_ui` is false.

## Open questions

None.
