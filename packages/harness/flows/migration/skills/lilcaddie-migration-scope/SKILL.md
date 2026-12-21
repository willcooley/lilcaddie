---
name: lilcaddie-migration-scope
description: 'Use when a lilcaddie migration run is in its scope phase: stating what moves from what to what, and which behaviours must be exactly the same afterwards.'
---

# Scope

State what is moving, from what to what, and everything that must be exactly the same afterwards. A migration changes how the code is built. It changes nothing a user or a caller can observe.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `scope`. If it is not, STOP: you are using the wrong skill.
2. Read the goal that `loop_status` shows.

## 2. Write

Exactly one file: `docs/migrations/<slug>/scope.md`. And two outputs: `slug` and `has_ui`.

Use exactly these headings, in this order:

```markdown
# <Migration name>

## From

What is used today, with its version: the library, framework, API or pattern.

## To

What replaces it, with its version.

## In scope

The code that moves: packages, folders, kinds of usage.

## Out of scope

What stays as it is, and anything noticed that is not part of the move.

## Behaviours to preserve

- **B-1** WHEN a signed-in user requests an export THE SYSTEM SHALL return a CSV file with one row per order.
- **B-2** WHEN a date is shown THE SYSTEM SHALL show it in the user's time zone.

## Done means

- No file imports the old library.
- The old library is not in the dependency list.
- Every test passes.

## Capabilities

- none
```

## 3. Steps

1. Choose a slug: two to four words, lower case, hyphens, starting with a letter. Example: `moment-to-date-fns`.
2. Call `output_set` with key `slug` and that value. Do this BEFORE writing any file.
3. Create `docs/migrations/<slug>/scope.md` with the headings above.
4. Write "From" and "To" with exact names and versions.
5. Write "In scope" and "Out of scope".
6. Write "Behaviours to preserve" as numbered items `B-1`, `B-2`, … Each is one thing the code does today that must still be true afterwards, in the form "WHEN <trigger> THE SYSTEM SHALL <response>".
7. Write "Done means" as conditions a command or a search can decide.
8. Under "Capabilities", list each capability the work has, one tag to a bullet: `handles-passwords`, `has-sessions`, `serves-http`, `accepts-uploads`, `parses-user-input`, or a tag of the project’s own pack. `standards_explain` says what a tag means. Write `- none` when it has none. The tags pull in the rule packs from published standards that the work is checked against; a tag left out is found by a scan of the code and fails the gate.
9. Tag no architecture pattern here: the design is not made yet, and the plan phase tags the ones it uses.
10. Call `output_set` with key `has_ui`: the boolean `true` if anything this touches is visible on a screen, otherwise `false`.
11. Call `loop_advance`.

## 4. You MUST

- State every behaviour as something a test can observe from outside.
- Include the failure behaviours: what happens on bad input, on missing data, when not allowed.
- Name specific things under "Out of scope".

## 5. You MUST NOT

- You MUST NOT include any new behaviour. This run changes how the code is built, not what it does.
- You MUST NOT include a fix for a bug you find. Note it under "Out of scope"; it gets its own run.
- You MUST NOT change any code in this phase.
- You MUST NOT renumber a `B-` id once written.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The goal includes changing what the code does. That is a feature: say so.
- The work does not fit in one run. Ask which part comes first.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set and matches `^[a-z][a-z0-9-]*$`.
- `docs/migrations/<slug>/scope.md` exists.
- It has the sections "From", "To", "In scope", "Out of scope", "Behaviours to preserve", "Done means", and none is empty.
- It contains at least one id of the form `B-<number>`.
- It has a "Capabilities" section listing one tag to a bullet, or `- none`.
- Where the project uses rule packs: lilcaddie has fixed what the work owes, from the tags under "Capabilities".
- The `has_ui` output is set to a boolean.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The safety-net phase writes a test for every `B-` id. The plan, the verification and the audit must each mention every one; a gate compares them.
