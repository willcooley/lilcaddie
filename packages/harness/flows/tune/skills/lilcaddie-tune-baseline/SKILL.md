---
name: lilcaddie-tune-baseline
description: 'Use when a lilcaddie tune run is in its baseline phase: having lilcaddie do every case again with the instructions as they stand, to record the score a change has to beat.'
---

# Baseline

Find out how the agent does on the cases with the text exactly as it is. An agent does not do the same work the same way twice, so every case is done several times; the average is the score a change has to beat. lilcaddie measures it; you change nothing.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `baseline`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/tune/<slug>/tune.json`, to know the cases.
3. Know the command lilcaddie itself runs for the agent at this phase’s gate: `__AGENT_COMMAND__`. You do not run it.

## 2. Write

No file. lilcaddie writes `docs/tune/<slug>/proof/baseline.json` (the score on each case) and `docs/tune/<slug>/runs/baseline/` (how each replay went, for the cases not held out).

## 3. Steps

1. Call `loop_advance`. An agent does every case again, several times, so it can take an hour or more. Wait for it. Do NOT call it a second time while you wait.
2. If it answers that the run moved to the `propose` phase, this phase is done: call `loop_status` and use that phase’s skill.
3. If it answers that the gate could not be judged, STOP. Tell the user exactly what it said. If no replay completed, open two or three files under `runs/baseline/` and say what the checks last said: an agent command that does no work, or cases that cannot be done from where they began.

## 4. You MUST

- Leave every file as it is. This phase measures.
- Report what lilcaddie said word for word when it could not judge.

## 5. You MUST NOT

- You MUST NOT write a candidate before the baseline is measured.
- You MUST NOT edit `docs/tune/<slug>/tune.json` or a case. They were approved, and they are protected.
- You MUST NOT run the agent command or `lilcaddie tune replay` yourself, or write any file under `proof/` or `runs/`.
- You MUST NOT call `loop_advance` again and again to get a lower score to beat.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- lilcaddie answers that a gate could not be judged: a command does not run, a case could not be done again, or the definitions changed. Tell the user exactly what it said.
- The agent already completes the held-out cases at the first try: there is nothing to tune.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- lilcaddie did every case again 3 times with the text as it stands, and at least one replay completed.
- The score over the held-out cases is under 0.95, so that a change can be shown to do better.
- `docs/tune/<slug>/proof/baseline.json` records it.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The propose phase compares a candidate with what was recorded here. The cases and the baseline are protected from now on.
