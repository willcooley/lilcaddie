---
name: lilcaddie-product-idea-brief
description: 'Use when a lilcaddie product-idea run is in its brief phase: writing the one-page brief a person will decide from, with a clear recommendation.'
---

# Brief

Write the one page a person will decide from. Everything in it comes from the earlier documents; nothing new is introduced here.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `brief`. If it is not, STOP: you are using the wrong skill.
2. Read every document in `docs/products/<slug>/`: `idea.md`, `problem.md`, `research.md`, `solution.md`, `scope.md`, `risks.md`, `security.md`.

## 2. Write

Exactly one file: `docs/products/<slug>/brief.md`. And one output: `recommendation`.

Use exactly these headings, in this order:

```markdown
# <Product name> — brief

## Summary

Three sentences: the problem, the product, the recommendation.

## Problem and users

From problem.md.

## What exists

From research.md: the main alternatives and the gap.

## Solution

The value proposition, from solution.md.

## First version

- F-1 …
- F-2 …
  Success measures, from scope.md.

## Risks

The riskiest assumption, its test, and the result that would stop the idea, from risks.md.

## Open questions

What is still not known.

## Recommendation

go, no-go or more-research, and the reason in two sentences.
```

## 3. Steps

1. Write each section from the document named under it. Shorten; do not add.
2. List EVERY `F-` id from `scope.md` under "First version".
3. Under "Risks", name EVERY `AB-` abuse case from `security.md` by its id, and the privacy duties.
4. Write "Open questions": everything marked "Not known", "Not stated" or "not found" in the earlier documents.
5. Decide the recommendation: `go` if the gap is real and the riskiest assumption can be tested cheaply; `no-go` if something already solves it or a stopping result is already met; `more-research` if a question must be answered first.
6. Call `output_set` with key `recommendation` and exactly one of `go`, `no-go`, `more-research`.
7. Call `loop_advance`.

## 4. You MUST

- Keep it to one page.
- State the strongest reason AGAINST the idea as plainly as the reasons for it.
- Make the recommendation follow from the earlier documents.

## 5. You MUST NOT

- You MUST NOT introduce a fact, a number or a claim that is not in an earlier document.
- You MUST NOT recommend `go` to be encouraging. `no-go` and `more-research` are useful answers.
- You MUST NOT hide an open question.
- You MUST NOT write, change or read source code in this flow. It produces documents only.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The earlier documents contradict each other.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/products/<slug>/brief.md` exists, with the sections "Summary", "Problem and users", "What exists", "Solution", "First version", "Risks", "Open questions", "Recommendation", none empty.
- Every `F-<number>` id in `scope.md` appears in `brief.md`.
- Every `AB-<number>` id in `security.md` appears in `brief.md`.
- The `recommendation` output is `go`, `no-go` or `more-research`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The audit checks the brief against the documents it summarizes. Then a person decides.
