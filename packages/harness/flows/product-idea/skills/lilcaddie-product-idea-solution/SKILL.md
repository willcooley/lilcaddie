---
name: lilcaddie-product-idea-solution
description: "Use when a lilcaddie product-idea run is in its solution phase: describing the product from the user's side and how it differs from every alternative the research found."
---

# Solution

Describe the product as its user would meet it, and say exactly how it is better than what they have now. If it is not better in a way they care about, this is where that shows.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `solution`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/products/<slug>/problem.md` and `docs/products/<slug>/research.md`.

## 2. Write

Exactly one file: `docs/products/<slug>/solution.md`.

Use exactly these headings, in this order:

```markdown
# <Product name> — solution

## Value proposition

For <user> who <need>, <product> is a <kind of thing> that <main benefit>. Unlike <the main alternative>, it <the difference>.

## How it works

1. The user opens …
2. …

## What makes it different

- Against OPT-1 (do nothing): …
- Against OPT-2: …
- Against OPT-3: …

## Not doing

What this deliberately will not be, even though someone will ask for it.
```

## 3. Steps

1. Write the "Value proposition" as the two sentences shown, filled in.
2. Write "How it works" as numbered steps from the user's side: what they do and what they get.
3. Write one line under "What makes it different" for EVERY `OPT-` id in the research, naming the id.
4. Write at least two things under "Not doing".
5. Call `loop_advance`.

## 4. You MUST

- Describe what the user sees and does.
- Name a difference the user from `problem.md` would care about, for each option.

## 5. You MUST NOT

- You MUST NOT name a programming language, a framework, a database or an architecture. That belongs to the feature runs.
- You MUST NOT claim a difference the research does not support.
- You MUST NOT skip an option because the comparison is unflattering.
- You MUST NOT write, change or read source code in this flow. It produces documents only.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot name a difference that matters against one of the options.
- The solution only works if an assumption in `problem.md` is true, and it is the kind that is cheap to check first.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/products/<slug>/solution.md` exists, with the sections "Value proposition", "How it works", "What makes it different", "Not doing", none empty.
- Every `OPT-<number>` id in `research.md` appears in `solution.md`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The scope phase cuts this down to the smallest version worth building.
