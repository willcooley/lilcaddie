# Clarifying the specification as a step of the feature flow — specification

## Summary

The specification phase of a feature run gains a clarifying step. Before the phase can pass, the agent checks its draft against a fixed list of categories, asks the person the few questions only they can answer, and writes what was asked and answered into the specification. In a run with no person present the agent takes its own recommended answers and records them as unconfirmed.

In this document, "the clarification record" is the part of a feature's specification that lists the categories checked, the questions asked and the answers given. "A person is present" means the run is being worked in a conversation with a person; "an unattended run" is one that lilcaddie drives itself.

The categories are: behaviour in scope; terms and data; what a person sees; limits of speed, size and load; failure cases; who may do it; other systems it meets; how done is recognised.

## Acceptance criteria

- **AC-1** WHEN the specification phase of a feature run passes THE SYSTEM SHALL have a clarification record in that feature's specification.
- **AC-2** IF the specification of a feature run in its specification phase has no clarification record THEN THE SYSTEM SHALL refuse to pass the phase, naming the missing record.
- **AC-3** WHEN a clarification record is written THE SYSTEM SHALL list in it each of the eight categories with one of the words "clear", "asked" or "assumed".
- **AC-4** IF a clarification record leaves out one of the eight categories THEN THE SYSTEM SHALL refuse to pass the phase, naming the category.
- **AC-5** WHEN the check finds a point that has a reasonable default THE SYSTEM SHALL record the default under "Assumptions" without asking a question.
- **AC-6** WHEN the check finds points with no reasonable default and a person is present THE SYSTEM SHALL ask the person at most three questions in that phase.
- **AC-7** WHEN the check finds more than three points with no reasonable default THE SYSTEM SHALL ask about the three that most change scope, security, privacy or what a person sees.
- **AC-8** WHEN more than three such points are found THE SYSTEM SHALL record each point it did not ask about under "Assumptions", marked as not confirmed.
- **AC-9** WHEN a question has been asked THE SYSTEM SHALL wait for its answer before asking the next question.
- **AC-10** WHEN a question is asked THE SYSTEM SHALL offer two or three concrete answers, each with a letter.
- **AC-11** WHEN a question is asked THE SYSTEM SHALL name one of the offered answers as recommended, with its reason in one sentence.
- **AC-12** WHEN the person answers a question THE SYSTEM SHALL write the question, the answer and the date into the clarification record.
- **AC-13** WHEN an answer is written into the clarification record THE SYSTEM SHALL name beside it the id of each acceptance criterion the answer added or changed.
- **AC-14** WHEN an answer adds an acceptance criterion THE SYSTEM SHALL give it the next unused id, leaving every existing id as it was.
- **AC-15** IF the clarification record holds a question with no answer THEN THE SYSTEM SHALL refuse to pass the phase, naming the question.
- **AC-16** WHEN the check finds no point without a reasonable default THE SYSTEM SHALL ask no question.
- **AC-17** WHEN no question was asked THE SYSTEM SHALL state in the clarification record that nothing needed asking.
- **AC-18** WHEN the check finds points with no reasonable default in an unattended run THE SYSTEM SHALL write each question into the clarification record with its recommended answer, marked "not confirmed by a person".
- **AC-19** WHEN an unattended run has recorded its unconfirmed answers THE SYSTEM SHALL let the specification phase pass without waiting for a person.
- **AC-20** WHEN the separate clarify command is used on a specification that already has a clarification record THE SYSTEM SHALL add its questions and answers to that record.
- **AC-21** WHEN a feature run whose specification phase passed before this change reaches a later phase THE SYSTEM SHALL judge that phase as it did before this change.
- **AC-22** WHEN the feature flow is written out for Claude Code, Codex, Gemini CLI or OpenCode THE SYSTEM SHALL include the clarifying step in the specification phase's instructions for that harness.

## Non-goals

- Checking the quality of each acceptance criterion by rule, such as refusing a subjective one.
- Changing how any flow other than the feature flow writes its requirements.
- Questions about how the feature will be built.
- Removing the separate clarify command.
- Rewording the existing instructions of the specification phase beyond what this step needs.
- Showing unconfirmed answers again at shipping approval. The owner chose that they are recorded and no more.

## Assumptions

- The limit stays at three questions, as the separate clarify command has today. The most used specification tool allows five; nothing measured here says five is better.
- The separate clarify command stays, for a specification already written, and writes to the same record.
- Eight categories are used: the four the clarify command looks for today, widened with those of the tool the review compared it to, with overlapping ones merged.
- An answer is text a person gives the agent in conversation. It has no size limit of its own, so there is no criterion for an answer that is too large.
- Anyone working the run may answer. lilcaddie does not tell one person from another here, so there is no criterion for a caller who may not.
- A person who replies with only the letter of an answer, or "recommended", has answered.

## Clarifications

Checked on 2026-12-05.

- Behaviour in scope: clear
- Terms and data: clear
- What a person sees: clear
- Limits of speed, size and load: assumed
- Failure cases: asked
- Who may do it: assumed
- Other systems it meets: clear
- How done is recognised: clear

- Q (2026-12-05): When the specification phase has clarifying questions but no person is there to answer, what should happen? A: Wait for a person (recommended). B: Assume and record. C: Assume, and flag at shipping approval. → Answer: B, assume and record. Criteria: AC-18, AC-19.

## Open questions

None.
