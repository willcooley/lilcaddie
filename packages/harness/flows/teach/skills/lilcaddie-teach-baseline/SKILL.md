---
name: lilcaddie-teach-baseline
description: 'Use when a lilcaddie teach run is in its baseline phase: having lilcaddie run the stronger teacher model on the benchmark, to record the score a cheaper model has to reach.'
---

# Baseline

Find out how well the teacher model does the benchmark with the instructions as they are. That score is the bar the student has to reach. lilcaddie measures it; you change nothing.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `baseline`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/teach/<slug>/bench.json`, to know the tasks.
3. Know the command lilcaddie itself runs for the teacher at this phase’s gate: `__TEACHER_COMMAND__`. You do not run it.

## 2. Write

No file. lilcaddie writes `docs/teach/<slug>/proof/baseline.json` (the teacher's score on each task), `docs/teach/<slug>/proof/original.md` (the instructions as they were) and `docs/teach/<slug>/runs/teacher/` (each prompt and answer).

## 3. Steps

1. Call `loop_advance`. It runs a model once for every task, so it can take several minutes. Wait for it. Do NOT call it a second time while you wait.
2. If it answers that the run moved to the `teach` phase, this phase is done: call `loop_status` and use that phase’s skill.
3. If it answers that the gate could not be judged, or that the teacher scores too low, STOP. Tell the user exactly what it said. If the teacher scored low, open two or three of its answers under `runs/teacher/` and say what you see: a task or a check that is wrong, or instructions that do not work for any model.

## 4. You MUST

- Leave every file as it is. This phase measures.
- Report what lilcaddie said word for word when it could not judge.

## 5. You MUST NOT

- You MUST NOT edit the instruction file before the teacher has been measured with it.
- You MUST NOT edit `docs/teach/<slug>/bench.json`. It was approved, and it is protected.
- You MUST NOT run the teacher command yourself, or write any file under `proof/` or `runs/`.
- You MUST NOT call `loop_advance` again and again to get a better score.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- lilcaddie answers that a gate could not be judged: a model command does not run, a model did not answer, or an answer could not be scored. Tell the user exactly what it said.
- The teacher scores under the least this gate asks of it.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- lilcaddie ran the teacher command for every task, and every task was answered and scored.
- The teacher’s score over all the tasks is at least 0.50.
- `docs/teach/<slug>/proof/baseline.json` records it.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The teach phase compares the student with what was recorded here. The benchmark, the baseline and the teacher’s answers are protected from now on.
