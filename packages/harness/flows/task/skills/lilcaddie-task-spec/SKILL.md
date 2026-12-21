---
name: lilcaddie-task-spec
description: 'Use when a lilcaddie task run is in its specification phase: writing what must be true when the change is done, as numbered, testable acceptance criteria.'
---

# Specification

State what must be true when the change is done, precisely enough that a test can decide it. It is the first of the three documents this flow asks of you, and the plan, the tests and the review are each held to it.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `spec`. If it is not, STOP: you are using the wrong skill.
2. Read the goal that `loop_status` shows.
3. Call `app_context`. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.

## 2. Write

Exactly one file: `docs/tasks/<slug>/spec.md`. And two outputs: `slug` and `has_ui`.

Use exactly these headings, in this order:

```markdown
# <Change name> — specification

## Summary

Two or three sentences: what changes for the user.

## Acceptance criteria

- **AC-1** WHEN a signed-in user requests an export THE SYSTEM SHALL return a CSV file of their orders.
- **AC-2** WHEN the export has no rows THE SYSTEM SHALL return a file with only the header row.
- **AC-3** IF the user is not signed in THEN THE SYSTEM SHALL refuse the request with status 401.

## Non-goals

What this will not do. Name specific things.

## Capabilities

- none

## Open questions

None.
```

## 3. Steps

1. Choose a slug: two to four words, lower case letters, digits and hyphens, starting with a letter. Example: `csv-export`.
2. Call `output_set` with key `slug` and that value. Do this BEFORE writing any file.
3. Write the Summary.
4. Write one acceptance criterion for each behaviour the goal asks for. Number them `AC-1`, `AC-2`, `AC-3`, … with no gaps.
5. Add a criterion for each failure case: empty input, missing input, not allowed, too large, wrong type.
6. Write "Non-goals": what a reader might expect of this change and will not get.
7. Under "Capabilities", list each capability the work has, one tag to a bullet: `handles-passwords`, `has-sessions`, `serves-http`, `accepts-uploads`, `parses-user-input`, or a tag of the project’s own pack. `standards_explain` says what a tag means. Write `- none` when it has none. The tags pull in the rule packs from published standards that the work is checked against; a tag left out is found by a scan of the code and fails the gate.
8. Under "Open questions", write "None." once nothing is open. A question only the person can answer is asked now (section 6), and its answer is written into the criteria.
9. Call `output_set` with key `has_ui`: the boolean `true` if a person will see any change on a screen, otherwise the boolean `false`. Pass a boolean, not the text "true".
10. Call `loop_advance`.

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
- You MUST NOT change the slug after writing `spec.md`.
- You MUST NOT change any source file in this phase.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The goal can be read in two ways that would produce different changes.
- A choice changes scope, security, privacy or what a person sees, and no safe default exists.
- If the work turns out to need more than 25 files, or a dependency manifest, a lockfile, a migration, a deployment file, a secret file or a file under `.lilcaddie/` or `.github/`: STOP. Tell the person it has outgrown the task flow. They end this run and start `feature` or `bug`. You MUST NOT split the edit or move it to get past the gate.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set and matches `^[a-z][a-z0-9-]*$`.
- `docs/tasks/<slug>/spec.md` exists.
- It has the sections "Summary", "Acceptance criteria", "Non-goals", "Open questions", and none is empty.
- It contains at least one id of the form `AC-<number>`.
- It does not contain the text `NEEDS CLARIFICATION`.
- The `has_ui` output is set to a boolean.
- It has a "Capabilities" section listing one tag to a bullet, or `- none`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The plan MUST mention every `AC-` id in this file, and the review answers every one of them. A gate compares them.
