---
name: lilcaddie-migration-ship
description: 'Use when a lilcaddie migration run has reached shipping approval: handing finished, audited work to a human for the decision to ship.'
---

# Shipping approval

The work is built, reviewed, verified and audited. Whether it ships is a human's decision, not yours.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `ship`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/migrations/<slug>/audit.md` and `docs/migrations/<slug>/report.md`.

## 2. Write

Nothing. You write no file in this phase.

## 3. Steps

1. Call `loop_advance` exactly once. It will answer that the run is escalated and needs human approval. That is the expected answer.
2. Tell the user, in this order: (a) what was changed, in one sentence; (b) the two files to read, `report.md` and `audit.md`, with their paths; (c) anything open: Minor findings, a decision awaiting them, anything you could not verify; (d) that they approve by running `lilcaddie approve` in their own terminal.
3. End your turn.
4. Only after the user says they have approved: call `loop_advance` again to complete the run.

## 4. You MUST

- State plainly anything that is unfinished or unverified. The person approving relies on it.
- Keep the message short: it points at the documents, it does not repeat them.

## 5. You MUST NOT

- You MUST NOT approve the run, or try any way of approving it. There is no tool for it, on purpose.
- You MUST NOT run `lilcaddie approve` yourself.
- You MUST NOT push, publish, merge, tag, release or deploy anything.
- You MUST NOT edit `docs/migrations/<slug>/report.md`. An edited report fails its gate.
- You MUST NOT call `loop_advance` repeatedly while waiting.
- You MUST NOT start another run.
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

- `docs/migrations/<slug>/report.md` is rendered and unedited.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

After approval the run completes. What happens next, a merge, a release, the next migration, is for the user to say.
