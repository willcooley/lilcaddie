---
name: lilcaddie-security-audit
description: 'Use when a lilcaddie security run is in its audit phase: checking the assessment is complete against the OWASP Top 10, the threat model and the findings, before sign-off.'
---

# Audit

Check the assessment is complete and its conclusions are supported, before a person signs it off. In this phase you are an auditor, not an author.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `audit`. If it is not, STOP: you are using the wrong skill.
2. Read every document in `docs/security/<slug>/`, in full: `scope.md`, `threat-model.md`, `scans.md`, `owasp.md`, `findings.md`, `plan.md`, `tests.md`, `review.md`.

## 2. Write

Exactly one file: `docs/security/<slug>/audit.md`. And one output: `audit_verdict`.

Use exactly these headings, in this order:

```markdown
# <Assessment name> — audit

## Coverage

| Check                                                             | Result |
| ----------------------------------------------------------------- | ------ |
| Every OWASP Top 10 category, A01 to A10, has a result in owasp.md | yes    |
| Every threat (TM) is answered in findings.md                      | yes    |
| Every finding (SEC) to fix has a task, a test and a fix           | yes    |
| Every scanner exits 0 after the fixes                             | yes    |

## Residual risk

What is still exposed: accepted risks, findings left for later runs, anything not assessed. With who accepted each.

## Verdict

pass or fail, and the reason in one sentence.
```

## 3. Steps

1. Fill in "Coverage". Write "no" where a check fails, with what is missing.
2. Check every `SEC-` finding marked fixed: its test exists in `tests.md` and passes.
3. Name each OWASP Top 10 category, `A01` to `A10`, in "Coverage" or "Residual risk" with its outcome.
4. Write "Residual risk".
5. Call `output_set` with key `audit_verdict`: `pass` if every coverage check is "yes", otherwise `fail`.
6. Call `loop_advance`.

## 4. You MUST

- Point to the evidence for every "yes".
- State the residual risk plainly.

## 5. You MUST NOT

- You MUST NOT edit any other document. They are protected in this phase.
- You MUST NOT fix anything here.
- You MUST NOT write "yes" where evidence is missing.
- You MUST NOT set `pass` to finish the run.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A coverage check is "no". Set `fail`, call `loop_advance`, and tell the user which.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/security/<slug>/audit.md` exists, with the sections "Coverage", "Residual risk", "Verdict", none empty.
- It names every OWASP Top 10 category from `A01` to `A10`.
- Every `SEC-<number>` id in `findings.md` appears in `audit.md`, if there are any.
- No other document in the folder changed since the phase began.
- The `audit_verdict` output is `pass`.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

lilcaddie renders `report.md`. The person signing off reads it with `findings.md` and `audit.md`.
