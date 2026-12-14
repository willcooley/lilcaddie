---
name: lilcaddie-product-idea-idea
description: 'Use when a lilcaddie product-idea run is in its idea phase: capturing a rough product idea in one page, before any research or design.'
---

# Idea

Capture the idea as it stands, in one page, without improving it yet. Later phases test it; this one writes it down honestly.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `idea`. If it is not, STOP: you are using the wrong skill.
2. Read the goal that `loop_status` shows. Read nothing else.

## 2. Write

Exactly one file: `docs/products/<slug>/idea.md`. And one output: `slug`.

Use exactly these headings, in this order:

```markdown
# <Product name>

## The idea

What it is, in two or three sentences a stranger would understand.

## Who has the problem

The specific kind of person or organisation. Not "everyone".

## What they do today

How they cope without this: the tool, the workaround, or nothing.

## Why now

What has changed that makes this possible or needed now.
```

## 3. Steps

1. Choose a slug: two to four words, lower case, hyphens, starting with a letter. Example: `trail-conditions`.
2. Call `output_set` with key `slug` and that value. Do this BEFORE writing any file.
3. Create `docs/products/<slug>/idea.md` with the four headings above.
4. Fill in every section in the user's own terms. Where the user has not said, write "Not stated" and ask (section 6).
5. Call `loop_advance`.

## 4. You MUST

- Name one specific kind of person under "Who has the problem".
- Keep the whole file to one page.

## 5. You MUST NOT

- You MUST NOT add features, a business model or a technology the user did not mention.
- You MUST NOT judge the idea yet. That is what the later phases are for.
- You MUST NOT search online in this phase.
- You MUST NOT write, change or read source code in this flow. It produces documents only.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- More than one section would be "Not stated". Ask the user those questions together, once.
- The goal describes two different products. Ask which one.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `slug` output is set and matches `^[a-z][a-z0-9-]*$`.
- `docs/products/<slug>/idea.md` exists, with the sections "The idea", "Who has the problem", "What they do today", "Why now", none empty.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The problem phase reads `idea.md` and turns its claims into assumptions to be tested.
