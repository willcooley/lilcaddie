---
name: lilcaddie-product-idea-problem
description: 'Use when a lilcaddie product-idea run is in its problem phase: stating the problem precisely, describing who has it, and listing every unproven belief the idea rests on.'
---

# Problem

State the problem precisely, and separate what is known from what is believed. Most product ideas fail on a belief nobody checked.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `problem`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/products/<slug>/idea.md`.

## 2. Write

Exactly one file: `docs/products/<slug>/problem.md`.

Use exactly these headings, in this order:

```markdown
# <Product name> — problem

## Problem statement

<Who> cannot <do what> because <why>, which costs them <what>.

## Users

- **Trail runner planning a weekend route** — wants to know which trails are passable before driving two hours.

## Evidence

What is actually known, and where it comes from: a conversation, a number, an observation. "None yet" if that is the truth.

## Assumptions

- **A-1** Runners will report conditions after a run without being paid.
- **A-2** A report more than three days old is still useful.
```

## 3. Steps

1. Write the "Problem statement" as one sentence in the form shown. It describes the problem, not the product.
2. List each kind of user under "Users", with what they are trying to get done.
3. Write "Evidence": only what is known, each item with its source. Write "None yet" rather than something plausible.
4. List every belief the idea depends on that has no evidence, numbered `A-1`, `A-2`, … Include beliefs about whether people have the problem, whether they would use this, whether it can be built, and whether it can pay for itself.
5. Call `loop_advance`.

## 4. You MUST

- Write every assumption so that it could turn out to be false.
- Include at least one assumption about demand and one about feasibility.

## 5. You MUST NOT

- You MUST NOT describe the solution in the problem statement.
- You MUST NOT present a belief as evidence. If nobody observed it, it is an assumption.
- You MUST NOT invent a statistic, a quotation or a source.
- You MUST NOT write, change or read source code in this flow. It produces documents only.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot say who has the problem.
- The user holds evidence you need: interviews, numbers, feedback. Ask for it.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/products/<slug>/problem.md` exists, with the sections "Problem statement", "Users", "Evidence", "Assumptions", none empty.
- It contains at least two ids of the form `A-<number>`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The research phase looks for what already exists. The risks phase must say how every `A-` id will be tested; a gate checks it.
