---
name: lilcaddie-product-idea-decision
description: 'Use when a lilcaddie product-idea run is in its decision phase: handing a finished, audited product brief to a human for the go or no-go decision.'
---

# Decision

The idea has been examined and written up. Whether to build it is a human's decision, not yours.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `decision`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/products/<slug>/brief.md` and `docs/products/<slug>/audit.md`.

## 2. Write

Nothing. You write no file in this phase.

## 3. Steps

1. Call `loop_advance` exactly once. It will answer that the run is escalated and needs human approval. That is the expected answer.
2. Tell the user, in this order: (a) the idea in one sentence; (b) your recommendation and the single strongest reason for it; (c) the strongest reason against it; (d) the first assumption to test, and how; (e) the files to read: `brief.md` and `audit.md`, with their paths; (f) that they record a "go" by running `lilcaddie approve` in their own terminal, and a "no-go" by running `lilcaddie abort`.
3. End your turn.
4. Only after the user says they have approved: call `loop_advance` again to complete the run. Then tell them each feature in `scope.md` can be started with `/lilcaddie-feature`, in the order `scope.md` gives.

## 4. You MUST

- State the case against the idea as clearly as the case for it.
- Keep the message short: it points at the brief, it does not repeat it.

## 5. You MUST NOT

- You MUST NOT approve the run, or try any way of approving it.
- You MUST NOT start a feature run, or any other run, yourself.
- You MUST NOT begin building anything.
- You MUST NOT edit `docs/products/<slug>/report.md`. An edited report fails its gate.
- You MUST NOT call `loop_advance` repeatedly while waiting.
- You MUST NOT write, change or read source code in this flow. It produces documents only.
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

- `docs/products/<slug>/report.md` is rendered and unedited.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

After a "go", each `F-` feature in `scope.md` becomes its own feature run, started by the user.
