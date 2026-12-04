---
name: lilcaddie-feature-audit
description: 'Use when a lilcaddie feature run is in its final audit phase: checking finished work against every earlier document before it is put up for shipping approval.'
---

# Final audit

Check the finished work against everything written before it. This is the last check before a human is asked to approve.

These instructions are exact. Follow every step in order. Where they say MUST
or MUST NOT, there is no exception and no judgement call.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `audit`. If it is not, STOP: you are using the wrong skill.
2. Read, in this order and in full: `docs/features/<slug>/spec.md`, `plan.md`, `architecture.md`, `design.md`, `tests.md`, `review.md`, `security.md`, `accessibility.md` where there is one, `verification.md`.

## 2. Write

One new file: `docs/features/<slug>/audit.md`. One file brought up to date: `design.md`, beside it. And one output: `audit_verdict`.

Use exactly these headings, in this order:

```markdown
# <Feature name> — audit

## Traceability

| Criterion | Tasks    | Tests                          | Verified by                         | Met? |
| --------- | -------- | ------------------------------ | ----------------------------------- | ---- |
| AC-1      | T-1, T-2 | export.test.ts; orders.test.ts | verification.md, functional check 1 | yes  |

## Deviations

Everything built differently from the plan or the architecture, with the reason. Every review finding, with how it was resolved.

## Verdict

pass or fail, and the reason in one sentence.
```

## 3. Steps

1. Write one row in "Traceability" for EVERY `AC-` id in the spec.
2. Complete: for each row, name the tasks, the tests and the verification check. Write "none" where one is missing.
3. Correct: confirm what was verified is what the criterion says, not something near it.
4. Coherent: confirm the code matches each decision in the architecture.
5. Write "yes" in "Met?" ONLY where a task, a test and a verification all exist and you can point to each. Otherwise write "no".
6. List every deviation and every review finding under "Deviations". Write "None" only if there are none.
7. Bring `design.md` up to what was built. Correct each diagram so that its boxes and arrows are the parts and the steps the finished code has. Then add a last section, "What was built", saying in plain words where the finished work differs from the design, or "As designed." where it does not. Change nothing else in it.
8. Call `output_set` with key `audit_verdict`: `pass` if every row says "yes" and every Critical and Important review finding is resolved, otherwise `fail`.
9. Call `loop_advance`.

## 4. You MUST

- Point to the evidence for every "yes": a document and a place in it.
- Record as a deviation any document that no longer describes what was built.
- Base the verdict only on the Traceability table and the Deviations list.

## 5. You MUST NOT

- You MUST NOT fix anything in this phase. Not code, not tests, not earlier documents. The one exception is `design.md`, which the steps above bring up to what was built.
- You MUST NOT write "yes" for a row with missing evidence.
- You MUST NOT set `pass` to finish the run. A failed audit escalates to a human, which is the correct outcome when something is not as claimed.
- You MUST NOT edit `docs/features/<slug>/report.md`. It is rendered by lilcaddie.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- An earlier document is missing.
- A row is "no". Set `audit_verdict` to `fail`, call `loop_advance`, and tell the user which criterion is not met and why.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/features/<slug>/audit.md` exists.
- It has the sections "Traceability", "Deviations", "Verdict", and none is empty.
- Every `AC-<number>` id in `spec.md` appears in `audit.md`.
- Every task line in `plan.md` is ticked.
- `design.md` has the sections "What it does", "The parts", "How it flows", "What was built" with none empty, and still holds at least one Mermaid diagram.
- The `audit_verdict` output is `pass`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

lilcaddie renders `docs/features/<slug>/report.md` from the record of this run. The person approving reads that file and `audit.md`. `lilcaddie view` shows `design.md` on the run’s page with its diagrams drawn.
