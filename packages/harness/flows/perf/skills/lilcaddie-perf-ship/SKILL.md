---
name: lilcaddie-perf-ship
description: 'Use when a lilcaddie perf run is in its ship phase: writing down what a faster algorithm taught, and showing a person the measurement for them to approve.'
---

# Ship

Keep what this run found out, and put the result in front of a person. The rule that made this algorithm faster will apply to the next one; the candidate that lost is worth as much, because it says what not to try. Then a person decides.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `ship`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/perf/<slug>/results.json`, `docs/perf/<slug>/reduction.md` and `docs/perf/<slug>/worst-cases.md`.

## 2. Write

Exactly one file: `docs/perf/<slug>/learnings.md`. lilcaddie renders `report.md` beside it from its own record.

Use exactly these headings, in this order:

```markdown
# <Algorithm> — learnings

## What worked

The reduction that won, and the measurement: the original's median, the candidate's, the win rate, and the original against itself.

## What failed

Each candidate that did not win or was wrong, with what was measured or the input that broke it. Each bug, and what caught it.

## Rules

- A rule in one sentence that holds for other algorithms, e.g. "When the output is many strings, build flat strings; ropes kept five times the heap."
```

## 3. Steps

1. Write `docs/perf/<slug>/learnings.md`. Give the numbers exactly as `results.json` records them.
2. For each rule under "Rules" that would help a later run here, call `memory_write` with it as one sentence.
3. Call `output_set` with key `summary`.
4. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here.
5. Tell the person: what the algorithm does now; the medians and the win rate; how many candidates were timed before this one; and the files changed.
6. Say plainly what was not shown: the time is for one workload on this machine, and memory was not measured.
7. End your turn. The person approves with `lilcaddie approve` from their own terminal. After they have approved, call `loop_advance` once more.

## 4. You MUST

- Give the measurement exactly as lilcaddie recorded it.
- Record the candidates that lost as well as the one that won.

## 5. You MUST NOT

- You MUST NOT change the target. It is approved as it was timed, and lilcaddie checks that it is the same.
- You MUST NOT edit `docs/perf/<slug>/results.json`, or `report.md`: an edited report fails its gate.
- You MUST NOT say the algorithm is faster in general. It measured faster on this workload.
- You MUST NOT commit, push or merge unless the person asks.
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

- The target is still byte for byte the candidate that won.
- `docs/perf/<slug>/learnings.md` exists with the sections "What worked", "What failed", "Rules", none of them empty.
- The `summary` output is set, and the report is rendered and unedited.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Nothing follows this phase.
