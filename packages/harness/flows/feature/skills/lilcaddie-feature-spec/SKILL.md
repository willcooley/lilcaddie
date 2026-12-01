---
name: lilcaddie-feature-spec
description: 'Use when a lilcaddie feature run is in its specification phase: writing what must be true when the feature is done, as numbered, testable acceptance criteria.'
---

# Specification

State what must be true when the feature is done, precisely enough that a test can decide it. Every later phase is checked against this file.

These instructions are exact. Follow every step in order. Where they say MUST
or MUST NOT, there is no exception and no judgement call.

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
- **AC-2** WHEN the export has no rows THE SYSTEM SHALL return a file with only the header row.
- **AC-3** IF the user is not signed in THEN THE SYSTEM SHALL refuse the request with status 401.

## Non-goals

What this will not do.

## Assumptions

Defaults you chose where the idea was silent. "None" if there are none.

## Open questions

None.
```

## 3. Steps

1. Write the Summary.
2. Write one acceptance criterion for each behaviour in the idea. Number them `AC-1`, `AC-2`, `AC-3`, … with no gaps.
3. Add a criterion for each failure case: empty input, missing input, not allowed, too large, wrong type.
4. Write Non-goals from the idea's "Out of scope".
5. For every point the idea leaves open, follow "When you do not know" below.
6. Call `output_set` with key `has_ui`: the boolean `true` if a person will see any change on a screen, otherwise the boolean `false`. Pass a boolean, not the text "true".
7. Call `loop_advance`.

## 4. You MUST

- Write every criterion in one of exactly two forms: "**WHEN** <trigger> **THE SYSTEM SHALL** <response>" or "**IF** <condition> **THEN THE SYSTEM SHALL** <response>".
- Give every criterion exactly one behaviour. A criterion containing "and" MUST be split in two.
- Make every criterion observable from outside the code: an output, a response, a stored value, something on screen.
- Use the same word for the same thing throughout.
- Write any requirement about speed, size, load or a limit as a number with its unit, the input size it applies to, and where it is measured: "responds within 2 seconds for 10,000 orders, measured at the server".
- For each criterion that reads or changes stored data, say who may do it, and write one more criterion in the IF form for a caller who may not: what they are refused with, and that nothing is changed.
- For each criterion that accepts input, state the largest input it accepts, and write one criterion in the IF form for input past that size.

## 5. You MUST NOT

- You MUST NOT describe how it will be built. No files, functions, libraries or data structures.
- You MUST NOT renumber a criterion once written. Later documents refer to it by id.
- You MUST NOT write a criterion that cannot be tested, such as "the code is clean" or "it is fast".
- You MUST NOT leave a `[NEEDS CLARIFICATION` marker in the file.
- You MUST NOT use more than three `[NEEDS CLARIFICATION: …]` markers at any time.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A choice changes scope, security, privacy or what the user sees, AND no safe default exists. Mark it `[NEEDS CLARIFICATION: the question]`, ask the user that exact question with two or three concrete options, and wait.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/features/<slug>/spec.md` exists.
- It has the sections "Summary", "Acceptance criteria", "Non-goals", "Open questions", and none is empty.
- It contains at least one id of the form `AC-<number>`.
- It does not contain the text `NEEDS CLARIFICATION`.
- The `has_ui` output is set to a boolean.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The plan, the tests and the final audit MUST each mention every `AC-` id in this file. A gate compares them.

### When you do not know

- If a reasonable default exists: take it, and write it under "Assumptions".
- If no safe default exists: follow section 6. Do not guess.
