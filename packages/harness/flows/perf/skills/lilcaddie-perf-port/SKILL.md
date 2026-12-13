---
name: lilcaddie-perf-port
description: 'Use when a lilcaddie perf run is in its port phase: putting the candidate that won in place of the original exactly as it was timed, and having lilcaddie verify it and run the application’s tests.'
---

# Port

Make the text that ships the text that was measured. Moving code is where an untested change slips in: a renamed export, a tidied loop, a helper swapped for a library call. One of those once made a whole function 1.6 times slower. So the target must end up byte for byte what was timed, and the application’s own tests must pass with it.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `port`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/perf/<slug>/perf.json` and `docs/perf/<slug>/results.json`.
3. Call `map_affected` on the target, to know what depends on it.

## 2. Write

The target file, replaced with the candidate’s text. The candidate file, removed.

## 3. Steps

1. Copy the candidate file over the target, as a file copy and not by retyping or pasting through an editor that reformats.
2. Remove the candidate file.
3. Run the verify command on the target, and the application’s test command.
4. If a test fails, the candidate differs from the original on something the reference did not cover. Do not adjust the text here. Call `loop_advance`: after one more failure the run returns to the `reduce` phase, where the candidate is corrected and then verified and timed again.
5. Call `loop_advance`.

## 4. You MUST

- Leave the target byte for byte the candidate that was timed.
- Run the whole test command, not only the tests of the target.

## 5. You MUST NOT

- You MUST NOT edit the text while moving it: no renaming, no reformatting, no clean-up.
- You MUST NOT change, skip or delete a test. They are protected in this phase.
- You MUST NOT edit `docs/perf/<slug>/results.json`, `docs/perf/<slug>/perf.json`, or anything under `docs/perf/<slug>/reference/`, `docs/perf/<slug>/cases/` or `docs/perf/<slug>/proof/`.
- You MUST NOT commit, push or merge.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A formatter or a lint rule of the repository rejects the candidate’s text as it was timed. Tell the user: the text must be changed in the `reduce` phase and timed again.
- lilcaddie answers that a gate could not be judged: a command does not run, or a recorded file is missing or changed. Tell the user exactly what it said.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The target is byte for byte the candidate that won, and the candidate file is gone.
- lilcaddie ran the verify command on the target: it exited 0 on at least 100 distinct inputs.
- The test command passes, run by lilcaddie.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The last phase writes down what was learned and asks a person to approve.
