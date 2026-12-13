---
name: lilcaddie-bug-report
description: 'Use when a lilcaddie bug run is in its report phase: writing down precisely what is wrong, what should happen instead, and how to see it.'
---

# Bug report

Write down exactly what is wrong, what should happen instead, and how to see it. A bug that is not stated precisely cannot be shown to be fixed.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `report`. If it is not, STOP: you are using the wrong skill.
2. Read the goal that `loop_status` shows.
3. Read any error text, log or screenshot the user gave. Read no code yet.

## 2. Write

Exactly one file: `docs/bugs/<slug>/bug.md`. And three outputs: `slug`, `severity`, `has_ui`.

Use exactly these headings, in this order:

```markdown
# <Bug name>

## Symptom

What a person sees go wrong, in one or two sentences, with the exact error text if there is one.

## Steps to reproduce

1. Sign in as any user.
2. Open Orders and choose Export.

## Actual behaviour

What happens after those steps.

## Expected behaviour

- **AC-1** WHEN a signed-in user exports their orders THE SYSTEM SHALL return a CSV file with one row per order.
- **AC-2** WHEN a customer name contains a comma THE SYSTEM SHALL keep it in one column.

## Severity

high — every export containing a comma is corrupted. Who is affected and how often.
```

## 3. Steps

1. Choose a slug: two to four words, lower case, hyphens, starting with a letter. Example: `export-comma-corrupts`.
2. Call `output_set` with key `slug` and that value. Do this BEFORE writing any file.
3. Create `docs/bugs/<slug>/bug.md` with the five headings above.
4. Write "Symptom" using the reporter's own words and the exact error text.
5. Write "Steps to reproduce" as a numbered list a stranger could follow.
6. Write "Expected behaviour" as numbered criteria `AC-1`, `AC-2`, … in the form "WHEN <trigger> THE SYSTEM SHALL <response>". These are what "fixed" means.
7. Call `output_set` with key `severity`: exactly one of `low`, `medium`, `high`, `critical`.
8. Call `output_set` with key `has_ui`: the boolean `true` if the bug is visible on a screen, otherwise `false`.
9. Call `loop_advance`.

## 4. You MUST

- Quote error messages exactly.
- State the expected behaviour as something a test can decide.
- Choose `critical` for data loss, a security hole, or the product being unusable.

## 5. You MUST NOT

- You MUST NOT guess at the cause. This phase describes the bug; it does not explain it.
- You MUST NOT read or change code in this phase.
- You MUST NOT widen the report to other problems you notice. One bug, one run.
- You MUST NOT change the slug after writing `bug.md`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You do not know how to reproduce it and the user has not said.
- It is unclear what should happen instead.
- The report describes more than one bug. Ask which to fix first.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set and matches `^[a-z][a-z0-9-]*$`.
- `docs/bugs/<slug>/bug.md` exists.
- It has the sections "Symptom", "Steps to reproduce", "Actual behaviour", "Expected behaviour", "Severity", and none is empty.
- It contains at least one id of the form `AC-<number>`.
- The `severity` and `has_ui` outputs are set.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The reproduction phase turns each `AC-` id into a test that fails today.
