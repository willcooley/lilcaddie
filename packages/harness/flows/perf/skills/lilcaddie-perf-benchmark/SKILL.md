---
name: lilcaddie-perf-benchmark
description: 'Use when a lilcaddie perf run is in its benchmark phase: having lilcaddie time a candidate algorithm against the original in paired trials, with the original against itself as the control.'
---

# Benchmark

Let the measurement decide. The same code timed twice gives two numbers, so the original is also timed against itself: that shows how large a difference chance alone makes on this machine, and the candidate has to be clear of it. lilcaddie runs every trial; you change nothing.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `benchmark`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/perf/<slug>/perf.json`, to know the command lilcaddie times. You do not run the measurement.

## 2. Write

No file. lilcaddie writes `docs/perf/<slug>/results.json`.

## 3. Steps

1. Call `loop_advance`. lilcaddie runs the bench command 90 times; with a workload of a second that is a few minutes. Wait for it. Do NOT call it a second time while you wait.
2. If it answers that the run moved to the `port` phase, the candidate won: call `loop_status` and use that phase’s skill.
3. If it answers that the candidate does not win, read why. Call `loop_advance` once more: lilcaddie times nothing, and the run returns to the `reduce` phase for a candidate that differs in kind.
4. If it answers that the gate could not be judged, STOP and tell the user exactly what it said.

## 4. You MUST

- Leave every file as it is. This phase measures.
- Leave the machine alone while it measures: start no build and no test run.

## 5. You MUST NOT

- You MUST NOT edit the candidate, the target, `docs/perf/<slug>/perf.json`, or anything under `docs/perf/<slug>/reference/`, `docs/perf/<slug>/cases/` or `docs/perf/<slug>/proof/` in this phase.
- You MUST NOT write or edit `docs/perf/<slug>/results.json`.
- You MUST NOT tune the candidate here to get over the margin. A gain inside the noise is no gain.
- You MUST NOT call `loop_advance` again and again hoping for a luckier measurement. lilcaddie refuses to time the same candidate twice.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- lilcaddie answers that a gate could not be judged: a command does not run, or a recorded file is missing or changed. Tell the user exactly what it said.
- The original’s own two timings differ widely. Something else is using the machine: tell the user.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- lilcaddie timed 30 trials and the candidate was the faster of the pair in at least 65% of them.
- At the median the candidate is at least 5% faster than the original, and by more than the original’s two medians differ.
- The original is unchanged since it was recorded.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

`docs/perf/<slug>/results.json` records the candidate that won, by the hash of its text. The next phase puts exactly that text in place of the original.
