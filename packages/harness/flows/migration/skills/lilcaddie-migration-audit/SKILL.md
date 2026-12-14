---
name: lilcaddie-migration-audit
description: 'Use when a lilcaddie migration run is in its final audit phase: checking finished work against every earlier document before it is put up for shipping approval.'
---

# Final audit

Check the finished work against everything written before it. This is the last check before a human is asked to approve.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `audit`. If it is not, STOP: you are using the wrong skill.
2. Read, in this order and in full: `docs/migrations/<slug>/scope.md`, `tests.md`, `mutation.md`, `plan.md`, `review.md`, `security.md`, `verification.md`.

## 2. Write

Exactly one file: `docs/migrations/<slug>/audit.md`. And one output: `audit_verdict`.

Use exactly these headings, in this order:

```markdown
# <Migration name> — audit

## Traceability

| Behaviour | Tasks    | Tests                          | Verified by                         | Met? |
| --------- | -------- | ------------------------------ | ----------------------------------- | ---- |
| B-1       | T-1, T-2 | export.test.ts; orders.test.ts | verification.md, functional check 1 | yes  |

## Deviations

Everything built differently from the plan, with the reason. Every review finding, with how it was resolved.

## Verdict

pass or fail, and the reason in one sentence.
```

## 3. Steps

1. Write one row in "Traceability" for EVERY `B-` id in the scope.
2. Complete: for each row, name the tasks, the tests and the verification check. Write "none" where one is missing.
3. Correct: confirm what was verified is what the behaviour says, not something near it.
4. Coherent: confirm the code follows the Approach in `plan.md`, and no behaviour changed that `scope.md` does not list.
5. Write "yes" in "Met?" ONLY where a task, a test and a verification all exist and you can point to each. Otherwise write "no".
6. List every deviation and every review finding under "Deviations". Write "None" only if there are none.
7. Call `output_set` with key `audit_verdict`: `pass` if every row says "yes" and every Critical and Important review finding is resolved, otherwise `fail`.
8. Call `loop_advance`.

## 4. You MUST

- Point to the evidence for every "yes": a document and a place in it.
- Record as a deviation any document that no longer describes what was changed.
- Base the verdict only on the Traceability table and the Deviations list.

## 5. You MUST NOT

- You MUST NOT fix anything in this phase. Not code, not tests, not earlier documents.
- You MUST NOT write "yes" for a row with missing evidence.
- You MUST NOT set `pass` to finish the run. A failed audit escalates to a human, which is the correct outcome when something is not as claimed.
- You MUST NOT edit `docs/migrations/<slug>/report.md`. It is rendered by lilcaddie.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- An earlier document is missing.
- A row is "no". Set `audit_verdict` to `fail`, call `loop_advance`, and tell the user which behaviour is not met and why.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/migrations/<slug>/audit.md` exists.
- It has the sections "Traceability", "Deviations", "Verdict", and none is empty.
- Every `B-<number>` id in `scope.md` appears in `audit.md`.
- Every task line in `plan.md` is ticked.
- The `audit_verdict` output is `pass`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

lilcaddie renders `docs/migrations/<slug>/report.md` from the record of this run. The person approving reads that file and `audit.md`.
