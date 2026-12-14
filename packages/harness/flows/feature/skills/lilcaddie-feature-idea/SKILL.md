---
name: lilcaddie-feature-idea
description: 'Use when a lilcaddie feature run is in its idea phase: turning a goal into a one-page idea before any specification is written.'
---

# Idea

Turn the goal into a one-page idea that is small enough to specify.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `idea`. If it is not, STOP: you are using the wrong skill.
2. Read the goal that `loop_status` shows. Read nothing else yet.

## 2. Write

Exactly one file: `docs/features/<slug>/idea.md`. And one output: `slug`.

Use exactly these headings, in this order:

```markdown
# <Feature name>

## Problem

What is wrong or missing today, and how you know. One paragraph.

## Who it is for

The person or system that benefits, and what they are trying to do.

## Success looks like

Two to five outcomes a person could observe.

## Out of scope

What this will not do. Name specific things.
```

## 3. Steps

1. Choose a slug: two to four words, lower case letters, digits and hyphens, starting with a letter. Example: `csv-export`.
2. Call `output_set` with key `slug` and that value. Do this BEFORE writing any file.
3. Create `docs/features/<slug>/idea.md` with the four headings above.
4. Fill in every section. A section with nothing to say gets the word "None" and one sentence saying why.
5. Call `loop_advance`.

## 4. You MUST

- Describe what is wanted and why.
- Keep the whole file to one page.
- Name at least one specific thing under "Out of scope".

## 5. You MUST NOT

- You MUST NOT mention files, functions, libraries, databases or designs. This phase is not about how.
- You MUST NOT read or search the code in this phase.
- You MUST NOT change the slug after writing `idea.md`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The goal can be read in two ways that would produce different features.
- The idea does not fit on one page. It is then more than one feature: ask which part comes first.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set and matches `^[a-z][a-z0-9-]*$`.
- `docs/features/<slug>/idea.md` exists.
- It has the sections "Problem", "Who it is for", "Success looks like", "Out of scope", and none is empty.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The specification phase reads `idea.md` and nothing else from you. Anything you know that is not in that file is lost.
