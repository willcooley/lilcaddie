---
name: lilcaddie-teach-confirm
description: 'Use when a lilcaddie teach run is in its confirm phase: having lilcaddie measure the student model a second time with the rewritten instructions, so that a score reached by chance does not pass.'
---

# Confirm

Measure the student a second time, changing nothing. A model does not answer the same way twice, and a judge does not grade the same way twice, so one passing measurement can be luck. Instructions that pass twice are the ones a person is asked to approve.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `confirm`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/teach/<slug>/results.json`: the measurement that ended the teach phase.

## 2. Write

No file.

## 3. Steps

1. Call `loop_advance`. It runs a model once for every task, so it can take several minutes. Wait for it. Do NOT call it a second time while you wait.
2. If it answers that the run moved to the `ship` phase, this phase is done: call `loop_status` and use that phase’s skill.
3. If it answers that the run moved back to the `teach` phase, the score did not hold. That is the intended outcome of a failed confirmation: call `loop_status` and use the teach skill, starting from the tasks this measurement listed.

## 4. You MUST

- Leave the instruction file exactly as the teach phase left it.

## 5. You MUST NOT

- You MUST NOT edit the instruction file in this phase. A change here would be approved without ever being measured twice.
- You MUST NOT edit `docs/teach/<slug>/bench.json`, `docs/teach/<slug>/results.json`, or anything under `proof/` or `runs/`.
- You MUST NOT run the student command yourself.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- lilcaddie answers that a gate could not be judged: a model command does not run, a model did not answer, or an answer could not be scored. Tell the user exactly what it said.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- lilcaddie ran the student command for every task once more, with the instruction file unchanged.
- The student’s score is again within 0.05 of the teacher’s over all the tasks, and within 0.10 over the held-out ones.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The ship phase asks a person to approve the instructions as they were measured here. Changing them after this sends the run back to be measured again.
