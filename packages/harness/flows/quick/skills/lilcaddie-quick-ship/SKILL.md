---
name: lilcaddie-quick-ship
description: 'Use when a lilcaddie quick run is in its ship phase: showing a person a finished small change and waiting for their approval.'
---

# Ship

Put the finished change in front of a person. A short flow still ends with someone deciding.

These instructions are exact. Follow every step in order. Where they say MUST
or MUST NOT, there is no exception and no judgement call.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `ship`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/changes/<slug>/change.md`.

## 2. Write

No file.

## 3. Steps

1. Tell the person, for each acceptance criterion, what was done and which test shows it. Name the files changed.
2. Say anything you are unsure of, and anything you saw that this change did not address.
3. Call `loop_advance` once. It answers that a human must approve: that is the answer to expect.
4. End your turn. The person approves with `lilcaddie approve` from their own terminal.
5. After they have approved, call `loop_advance` once more. The run then completes.

## 4. You MUST

- Report what happened, including what you did not check.

## 5. You MUST NOT

- You MUST NOT commit, push or merge unless the person asks.
- You MUST NOT call `loop_advance` a second time before the person has approved.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You have shown the change. Stop and wait for the person.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Nothing follows this phase.
