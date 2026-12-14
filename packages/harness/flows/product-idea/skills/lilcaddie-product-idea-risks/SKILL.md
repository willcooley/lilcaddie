---
name: lilcaddie-product-idea-risks
description: 'Use when a lilcaddie product-idea run is in its risks phase: deciding how each assumption will be tested cheaply, and what result would stop the idea.'
---

# Risks and tests

For every belief the idea rests on, decide the cheapest way to find out whether it is true, and what answer would mean stopping. Decide this before building, while stopping is still cheap.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `risks`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/products/<slug>/problem.md`, `docs/products/<slug>/research.md` and `docs/products/<slug>/scope.md`.

## 2. Write

Exactly one file: `docs/products/<slug>/risks.md`.

Use exactly these headings, in this order:

```markdown
# <Product name> — risks

## Riskiest assumptions

| Assumption | If false                                      | Cheapest test                                | Result that stops the idea  |
| ---------- | --------------------------------------------- | -------------------------------------------- | --------------------------- |
| A-1        | Nobody reports, so there is nothing to show   | Ask 20 runners at one event to text a report | Fewer than 5 do             |
| A-2        | Reports are useless by the time they are read | Compare 10 old reports with the trail        | Most are wrong after 3 days |

## Feasibility

What could make this hard or impossible to build or run. What is not known.

## Costs

What it takes to build the first version and to keep it running: time, money, people, services.

## Order of testing

Which assumption to test first, and why: the one most likely to be false that is cheapest to check.
```

## 3. Steps

1. Write one row for EVERY `A-` id in `problem.md`.
2. For each, write what happens to the idea if it is false.
3. For each, write the cheapest test that needs NO product to be built: asking people, a manual version, a page with a sign-up, existing data.
4. For each, write the result that would stop the idea, as a number decided now, before the test.
5. Write "Feasibility" and "Costs". Write "Not known" where that is the truth.
6. Write "Order of testing".
7. Call `loop_advance`.

## 4. You MUST

- Cover every assumption.
- Give every test a stopping result decided in advance.
- Prefer a test that takes days over one that takes months.

## 5. You MUST NOT

- You MUST NOT propose "build it and see" as a test.
- You MUST NOT leave a stopping result vague, such as "low interest".
- You MUST NOT estimate a cost with false precision. Give a range, or write "Not known".
- You MUST NOT write, change or read source code in this flow. It produces documents only.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- An assumption can only be tested by building most of the product.
- A cost or a legal question needs someone other than you to answer.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/products/<slug>/risks.md` exists, with the sections "Riskiest assumptions", "Feasibility", "Costs", "Order of testing", none empty.
- Every `A-<number>` id in `problem.md` appears in `risks.md`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The brief carries the riskiest assumption and its test to the person deciding.
