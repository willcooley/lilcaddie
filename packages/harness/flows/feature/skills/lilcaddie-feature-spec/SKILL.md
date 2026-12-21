---
name: lilcaddie-feature-spec
description: 'Use when a lilcaddie feature run is in its specification phase: writing what must be true when the feature is done, as numbered, testable acceptance criteria.'
---

# Specification

State what must be true when the feature is done, precisely enough that a test can decide it. Every later phase is checked against this file.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `spec`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/features/<slug>/idea.md`.

## 2. Write

Exactly one file: `docs/features/<slug>/spec.md`. And one output: `has_ui`.

Use exactly these headings, in this order:

```markdown
# <Feature name> — specification

## Summary

Two or three sentences: what changes for the user.

## Acceptance criteria

- **AC-1** WHEN a signed-in user requests an export THE SYSTEM SHALL return a CSV file of their orders.
  Verified by test: an export for a user with two orders returns a header row and two rows.
- **AC-2** WHEN the export has no rows THE SYSTEM SHALL return a file with only the header row.
  Verified by test: an export for a user with no orders returns one line.
- **AC-3** IF the user is not signed in THEN THE SYSTEM SHALL refuse the request with status 401.
  Verified by command: `curl -i <host>/orders/export` without a session prints `HTTP/1.1 401`.

## Non-goals

What this will not do.

## Capabilities

- none

## Assumptions

Defaults you chose where the idea was silent. "None" if there are none.

## Clarifications

- Behaviour in scope: clear
- Terms and data: clear
- What a person sees: clear
- Limits of speed, size and load: clear
- Failure cases: clear
- Who may do it: clear
- Other systems it meets: clear
- How done is recognised: clear

Nothing needed asking.

## Open questions

None.
```

## 3. Steps

1. Write the Summary.
2. Write one acceptance criterion for each behaviour in the idea. Number them `AC-1`, `AC-2`, `AC-3`, … with no gaps.
3. Add a criterion for each failure case: empty input, missing input, not allowed, too large, wrong type.
4. Under every criterion, write one line that says how it is verified. Begin it `Verified by test:`, `Verified by command:` or `Verified by hand:`, then name the test, the command and what it prints, or the steps a person takes and what they see.
5. Write Non-goals from the idea's "Out of scope".
6. Under "Capabilities", list each capability the work has, one tag to a bullet: `handles-passwords`, `has-sessions`, `serves-http`, `accepts-uploads`, `parses-user-input`, or a tag of the project’s own pack. `standards_explain` says what a tag means. Write `- none` when it has none. The tags pull in the rule packs from published standards that the work is checked against; a tag left out is found by a scan of the code and fails the gate.
7. Tag no architecture pattern here: the design is not made yet, and the architecture phase tags the ones it uses.
8. CLARIFY. Read your draft once for each line under "Clarifications" in the template, looking only for what is unclear about that one thing: a criterion two people would test differently, a missing case, one word used for two things, a choice the idea did not make.
9. For every unclear point, follow "When you do not know" below. Then write "Clarifications": one line for each category with exactly one word, `clear` if you found nothing, `assumed` if you took a default, `asked` if you asked about it.
10. If you asked nothing, write "Nothing needed asking." under the category lines. A specification with nothing unclear is a good result, not a missed step.
11. Call `output_set` with key `has_ui`: the boolean `true` if a person will see any change on a screen, otherwise the boolean `false`. Pass a boolean, not the text "true".
12. Call `loop_advance`.

## 4. You MUST

- Write every criterion in one of exactly two forms: "**WHEN** <trigger> **THE SYSTEM SHALL** <response>" or "**IF** <condition> **THEN THE SYSTEM SHALL** <response>".
- Give every criterion exactly one behaviour. A criterion containing "and" MUST be split in two.
- Make every criterion observable from outside the code: an output, a response, a stored value, something on screen.
- Use the same word for the same thing throughout.
- Write any requirement about speed, size, load or a limit as a number with its unit, the input size it applies to, and where it is measured: "responds within 2 seconds for 10,000 orders, measured at the server".
- For each criterion that reads or changes stored data, say who may do it, and write one more criterion in the IF form for a caller who may not: what they are refused with, and that nothing is changed.
- For each criterion that accepts input, state the largest input it accepts, and write one criterion in the IF form for input past that size.
- Give every criterion a verification that someone can carry out, of one of exactly three kinds: `Verified by test:`, `Verified by command:` or `Verified by hand:`.
- Verify by test or by command, not by hand, every criterion that uses one of these words, because a person looking cannot prove what they claim: secure, safe, thread-safe, scalable, reliable, performant, compatible, atomic, idempotent, consistent, deterministic, never, always.

## 5. You MUST NOT

- You MUST NOT describe how it will be built. No files, functions, libraries or data structures.
- You MUST NOT renumber a criterion once written. Later documents refer to it by id.
- You MUST NOT write a criterion that cannot be tested, such as "the code is clean" or "it is fast".
- You MUST NOT use any of these words of taste in a criterion: easy, easily, simple, simply, fast, quick, quickly, slow, clean, intuitive, user-friendly, friendly, nice, good, better, robust, seamless, smooth, appropriate, reasonable, sensible, efficient, elegant, clear, clearly, properly, correctly, gracefully. Say what a person would observe instead, with a number where there is one. A word inside quotation marks or code marks, as text the system shows, is not counted.
- You MUST NOT write a verification that says only one of these, which name nothing to run or do: manual testing, manual test, tested manually, code review, review, inspection, works as expected, as expected, n/a, none, todo, tbd, see above.
- You MUST NOT leave a `[NEEDS CLARIFICATION` marker in the file.
- You MUST NOT ask more than three questions in this phase, because each one stops the person's work. Where you found more points than that, ask about the three that most change scope, security, privacy or what a person sees, and record each of the others under "Assumptions" with the default you took, marked as not confirmed.
- You MUST NOT ask a second question before the first is answered.
- You MUST NOT renumber a criterion when an answer adds one: give it the next unused id.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A person is here to answer, AND a choice changes scope, security, privacy or what a person sees, AND no safe default exists. Ask as "How to ask" below says, and wait for the answer.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/features/<slug>/spec.md` exists.
- It has the sections "Summary", "Acceptance criteria", "Non-goals", "Open questions", and none is empty.
- It contains at least one id of the form `AC-<number>`.
- It does not contain the text `NEEDS CLARIFICATION`.
- It has a "Clarifications" section in which every one of the eight categories has a line with the word `clear`, `asked` or `assumed`.
- Every line there that begins `- Q` carries `Answer:` with an answer after it.
- If no line there begins `- Q`, the section says "Nothing needed asking."
- Every criterion has a line under it that begins `Verified by test:`, `Verified by command:` or `Verified by hand:`, and says more after that than one of the stock phrases listed in section 5.
- No criterion uses a word of taste listed in section 5, outside quotation marks and code marks.
- No criterion that uses a word listed in section 4 as needing proof is verified by hand.
- It has at most 200 criteria.
- The `has_ui` output is set to a boolean.
- It has a "Capabilities" section listing one tag to a bullet, or `- none`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The plan, the tests and the final audit MUST each mention every `AC-` id in this file. A gate compares them.

### When you do not know

- Where a point has a reasonable default, do not ask about it: take the default, and write it under "Assumptions". A question the person could answer with "whatever is usual" costs them more than it saves.
- Where no safe default exists and a person is here: ask, as "How to ask" says.
- Where no safe default exists and nobody is here to answer (you were told so when you were started): do not wait for a person. Write the question under "Clarifications" with the answer you would recommend, marked "not confirmed by a person", apply that answer, and carry on. The person reads the record later and can correct it.

### How to ask

- Ask at most three questions.
- Ask one question at a time, and wait for its answer before asking the next: an answer often settles the next question.
- Offer two or three concrete answers, each with a letter, so that a reply of one letter is enough.
- Say which answer you recommend, and why, in one sentence.
- A reply of a letter, or of "recommended", is an answer.

### How to record an answer

- Write one line under "Clarifications" holding the question, the answer and the date, in this form: `- Q (2026-01-31): the question? A: first answer. B: second answer. → Answer: B, second answer. Criteria: AC-4, AC-9.`
- After `Criteria:` give the id of each acceptance criterion the answer added or changed, so a reader can see what the answer did.
- Apply the answer to the criteria at once. A criterion it adds takes the next unused id; no existing id changes.
- If no question was asked, write "Nothing needed asking." instead.
