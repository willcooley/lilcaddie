---
name: lilcaddie-teach-ship
description: 'Use when a lilcaddie teach run is in its ship phase: showing a person the rewritten instructions and the scores of the teacher and the student, for them to approve.'
---

# Ship

Put the result in front of the person who owns the instructions: what the teacher scored, what the student scores now, and what was changed to get there. They decide whether the rewritten instructions replace the old ones.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `ship`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/teach/<slug>/results.json` and `docs/teach/<slug>/proof/baseline.json`: the scores.
3. Compare `docs/teach/<slug>/proof/original.md`, the instructions as they were, with the instruction file as it is now.
4. Read `docs/teach/<slug>/lessons.md`, if the teach phase wrote one.

## 2. Write

No file. lilcaddie renders `report.md` in the run’s folder from its own record.

## 3. Steps

1. Call `output_set` with key `summary`: one sentence saying what the instructions now tell the student that they did not before. If the student met the teacher with no change, say that.
2. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here.
3. Tell the person: the teacher’s score and the student’s, over all the tasks and over the held-out ones; the three or four changes to the instruction file that mattered most, each with the reason; how much longer the file is now; and which tasks the student is still behind on, if any.
4. Say plainly what was not shown: the score is for these tasks, with these two models, measured twice.
5. End your turn. The person approves with `lilcaddie approve` from their own terminal. After they have approved, call `loop_advance` once more.
6. If the person asks for a change to the instruction file: make it and tell them it is made. Do not call `loop_advance` to go back: while the run waits for their approval it judges nothing and does not move. After they have approved, call `loop_advance` once and do what it answers: where the changed file has to be measured again, it sends the run to the `confirm` phase.

## 4. You MUST

- Give the scores exactly as lilcaddie recorded them.
- Name every task the student is still behind the teacher on.

## 5. You MUST NOT

- You MUST NOT change the instruction file unless the person asks. It is approved as it was measured, and lilcaddie checks that it is the same file.
- You MUST NOT edit `docs/teach/<slug>/results.json`, `docs/teach/<slug>/bench.json`, or anything under `proof/` or `runs/`.
- You MUST NOT edit `report.md`. It is rendered again, and an edited report fails its gate.
- You MUST NOT say the student is as good as the teacher in general. It scored as well on this benchmark.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You have shown the result. Stop and wait for the person.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The `summary` output is set.
- The instruction file is byte for byte the one lilcaddie last measured, and `docs/teach/<slug>/results.json` records that measurement as passing.
- The report is rendered and unedited.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Nothing follows this phase. The instruction file as approved is what the student model is given from now on.
