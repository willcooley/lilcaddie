---
name: lilcaddie-security-sign-off
description: 'Use when a lilcaddie security run is in its sign-off phase: handing a finished, audited security assessment to a human to sign off.'
---

# Sign-off

The assessment is finished and audited. Accepting the residual risk is a human's decision, not yours.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `sign-off`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/security/<slug>/findings.md`, `docs/security/<slug>/audit.md` and `docs/security/<slug>/report.md`.

## 2. Write

Nothing. You write no file in this phase.

## 3. Steps

1. Call `loop_advance` exactly once. It will answer that the run is escalated and needs human approval. That is the expected answer.
2. Tell the user, in this order: (a) what was assessed; (b) the counts of findings by severity, and what was fixed; (c) the residual risk, plainly; (d) the files to read: `findings.md`, `audit.md`, `report.md`, with their paths; (e) that they sign off by running `lilcaddie approve` in their own terminal.
3. End your turn.
4. Only after the user says they have approved: call `loop_advance` again to complete the run.

## 4. You MUST

- State the residual risk as plainly as what was fixed.

## 5. You MUST NOT

- You MUST NOT approve the run, or try any way of approving it.
- You MUST NOT push, publish, merge or deploy anything.
- You MUST NOT share the findings anywhere outside this repository.
- You MUST NOT edit `docs/security/<slug>/report.md`.
- You MUST NOT call `loop_advance` repeatedly while waiting.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- Always. This phase ends with you stopping and the user deciding.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/security/<slug>/report.md` is rendered and unedited.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

After sign-off, each finding left for later can be started as its own `bug` run.
