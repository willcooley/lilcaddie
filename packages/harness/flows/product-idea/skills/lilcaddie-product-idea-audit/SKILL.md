---
name: lilcaddie-product-idea-audit
description: 'Use when a lilcaddie product-idea run is in its audit phase: checking that the brief is consistent with the documents behind it and that every claim has a source.'
---

# Audit

Check that the brief says what the documents behind it say, and that claims have sources. In this phase you are an auditor, not an author.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `audit`. If it is not, STOP: you are using the wrong skill.
2. Read every document in `docs/products/<slug>/`, in full, the brief last.

## 2. Write

Exactly one file: `docs/products/<slug>/audit.md`. And one output: `audit_verdict`.

Use exactly these headings, in this order:

```markdown
# <Product name> — audit

## Consistency

| Check                                         | Result |
| --------------------------------------------- | ------ |
| Every assumption (A) has a test in risks.md   | yes    |
| Every option (OPT) is answered in solution.md | yes    |
| Every feature (F) is in the brief             | yes    |
| The recommendation follows from the documents | yes    |

## Evidence check

Each claim in the brief that has no source in research.md or problem.md. "Every claim is sourced" if none.

## Findings

| ID  | Severity | Where | Problem | Recommendation |
| --- | -------- | ----- | ------- | -------------- |

## Verdict

pass or fail, and the reason in one sentence.
```

## 3. Steps

1. Fill in the "Consistency" table. Write "no" wherever a check fails, with what is missing.
2. Take each factual claim in the brief and find its source in an earlier document. List the ones with none under "Evidence check".
3. Open two of the addresses under "Sources" in `research.md` and confirm they say what the research claims.
4. Write one row in "Findings" per problem, numbered `R-1`, `R-2`, … If there are none, write "No findings" under the table.
5. Give each a severity: `Critical` (an unsourced claim the recommendation rests on; a contradiction), `Important`, `Minor`.
6. Call `output_set` with key `audit_verdict`: `pass` if no Critical and no Important finding exists, otherwise `fail`.
7. Call `loop_advance`.

## 4. You MUST

- Base the verdict only on the tables.
- Say where each finding is.

## 5. You MUST NOT

- You MUST NOT edit any other document. They are protected in this phase.
- You MUST NOT fix what you find. Report it.
- You MUST NOT invent a finding. No findings is a valid result.
- You MUST NOT set `pass` while a Critical or Important finding is open.
- You MUST NOT write, change or read source code in this flow. It produces documents only.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A source in the research does not say what the research claims. Set `fail` and tell the user which.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/products/<slug>/audit.md` exists, with the sections "Consistency", "Evidence check", "Findings", "Verdict", none empty.
- No other document in the folder changed since the phase began.
- The `audit_verdict` output is `pass`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

lilcaddie renders `report.md`. The person deciding reads `brief.md` and `audit.md`.
