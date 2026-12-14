---
name: lilcaddie-testing-ship
description: 'Use when a lilcaddie testing run is in its approval phase: showing a person what changed in a test suite and each defect it found, for them to approve.'
---

# Approval

Put the result in front of the person who owns the suite: what is steadier, what was moved, what was added, and above all each defect the new tests found. You report; they approve, and they decide what is fixed.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `ship`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/testing/<slug>/verification.md`.
3. Call `loop_status` for the `summary` and `defects_found` outputs as they were recorded.

## 2. Write

No file. lilcaddie renders `report.md` in the run’s folder from its own record.

## 3. Steps

1. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here.
2. Tell the person, in this order: every defect found, by its `D-` id, with the input that shows it and the test that is waiting for the fix; the flaky tests and what caused each; how the pyramid changed, in counts; how many probes the suite caught at first and catches now; and what is not done.
3. For each defect, give the command that starts a run to fix it, for them to run or to ask you for. Say that the test for it is in the suite, marked as expected to fail, and that the marker is removed as part of the fix.
4. Say plainly what this run did not do: it fixed no defect in the application, and a suite that caught these probes can still miss others.
5. End your turn. The person approves with `lilcaddie approve` from their own terminal. After they have approved, call `loop_advance` once more.

## 4. You MUST

- Name every defect first, before anything that went well.
- Give counts as they were recorded.

## 5. You MUST NOT

- You MUST NOT change any test, any code or any document in this phase. They are protected, and `report.md` is rendered: an edited report fails its gate.
- You MUST NOT start fixing a defect. A new run does that, after the person has decided.
- You MUST NOT commit, push or open a pull request unless the person asks.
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

- The report is rendered and unedited.
- The tests and the documents of this run are unchanged.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Nothing follows this phase. Each defect is fixed in a run of its own, which starts from the test that is waiting for it.
