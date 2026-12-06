# A specification is held to the quality of its acceptance criteria — specification

## Summary

A feature's specification no longer passes its phase on headings alone. Each
acceptance criterion says how it is verified, and the phase is refused while
any criterion rests on a word of taste, makes a technical claim that only a
person's say-so would verify, or has a verification nobody can carry out. The
refusal names each such criterion and what is wrong with it.

## Acceptance criteria

- **AC-1** WHEN the gates of a feature run's specification phase are judged THE SYSTEM SHALL judge every acceptance criterion in the specification.
- **AC-2** IF a criterion contains a word from the list of words of taste THEN THE SYSTEM SHALL refuse the phase, naming the criterion's id and the word.
- **AC-3** IF a criterion has no verification THEN THE SYSTEM SHALL refuse the phase, naming the criterion's id.
- **AC-4** IF a criterion's verification is not one of the three kinds `test`, `command` and `by hand` THEN THE SYSTEM SHALL refuse the phase, naming the criterion's id and the three kinds.
- **AC-5** IF a criterion's verification says nothing after its kind THEN THE SYSTEM SHALL refuse the phase, naming the criterion's id as one whose verification nobody can carry out.
- **AC-6** IF a criterion's verification says, after its kind, only a phrase from the list of empty verifications THEN THE SYSTEM SHALL refuse the phase, naming the criterion's id and the phrase.
- **AC-7** IF a criterion contains a word from the list of technical claims and its verification is of the kind `by hand` THEN THE SYSTEM SHALL refuse the phase, naming the criterion's id and the word.
- **AC-8** WHEN more than one criterion is refused THE SYSTEM SHALL name every refused criterion in the one refusal.
- **AC-9** WHEN every criterion has a verification that passes AC-2 to AC-7 THE SYSTEM SHALL pass the specification as it does today.
- **AC-10** WHEN a criterion is compared with a list THE SYSTEM SHALL match whole words only, whatever their case.
- **AC-11** WHEN a listed word stands inside quotation marks or code marks in a criterion THE SYSTEM SHALL not count it.
- **AC-12** WHEN an agent reads the instructions for the specification phase THE SYSTEM SHALL show it the three kinds of verification and every word and phrase of the three lists the gate uses.
- **AC-13** WHEN a specification holds from 1 to 200 criteria THE SYSTEM SHALL judge all of them.
- **AC-14** IF a specification holds more than 200 criteria THEN THE SYSTEM SHALL refuse the phase, naming the limit of 200.
- **AC-15** WHEN the gates of any other phase, or of any other flow, are judged THE SYSTEM SHALL judge them as it does today.

## Non-goals

- Judging whether the criteria are the right ones, or whether any are missing.
- Clarifying the specification by asking the person questions.
- Giving criteria a priority or an order.
- Holding the documents of other phases or other flows to this bar.
- Rewriting a refused criterion for the agent.
- Checking that a named test exists or that a named command succeeds: the specification is written before either does.
- Judging a criterion with a language model.

## Assumptions

- The judging is mechanical: lists of words and the form of the verification, read the same way every time. A language model would catch more, and would give a different answer on a second reading; every other gate here is decided by a rule a person can read. This is the largest choice in this document and is recorded as a decision for a person to overturn.
- A criterion's verification is written on the line directly under it, as `Verified by` followed by the kind and what to run or do: `Verified by test: an export with no rows returns only the header row`, `Verified by command: pnpm verify exits 0`, `Verified by hand: open the report and read the first line`.
- Words of taste, to begin with: easy, easily, simple, simply, fast, quick, quickly, slow, clean, intuitive, user-friendly, friendly, nice, good, better, robust, seamless, smooth, appropriate, reasonable, sensible, efficient, elegant, clear, clearly, properly, correctly, gracefully.
- Technical claims, to begin with: secure, safe, thread-safe, scalable, reliable, performant, compatible, atomic, idempotent, consistent, deterministic, never, always. Such a criterion passes when a test or a command verifies it.
- Empty verifications, to begin with: manual testing, manual test, tested manually, code review, review, inspection, works as expected, as expected, n/a, none, todo, tbd, see above.
- Anyone who can start a run may have its specification judged; the gate reads a file of the repository on the person's own machine and changes nothing. So there is no caller who is refused.
- A specification of an earlier run is judged only if its specification phase is judged again.
- 200 criteria is ten times the largest specification in this repository.
- A person sees the change in a refusal's text in a terminal or an agent's session only. No page of the web viewer changes, so `has_ui` is false.

## Open questions

None.
