---
name: feature-implement
description: 'Use when a looprig feature run is in its build phase: building planned work units against tests that already exist, delegating each unit to a subagent where the harness has them.'
---

# Build

Make the failing tests pass, one work unit at a time. Each unit owns its files, so units can be built by separate workers without overlapping.

These instructions are exact. Follow every step in order. Where they say MUST
or MUST NOT, there is no exception and no judgement call.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `implement`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/features/<slug>/plan.md`, `docs/features/<slug>/architecture.md` and `docs/features/<slug>/tests.md`.
3. If `docs/features/<slug>/review.md` exists, this is a rework: read its Findings and fix every Critical and Important one, in the unit that owns the file.

## 2. Write

The feature's code. Ticks in `docs/features/<slug>/plan.md`. And one output: `summary`.

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Read the rows under "Findings" in `docs/features/<slug>/review.md`. Do every unticked task in `plan.md` that names an `R-` id, inside the unit that owns each file, and tick it only when it is done. A gate checks that `plan.md` names every `R-` id in `review.md`. Tests are still protected here: a missing or wrong test was dealt with in an earlier phase of this return visit. Then carry on with the steps below.
2. List the work units in `plan.md` that still have unticked tasks, with each unit's `Files:` and `Depends on:`.
3. Decide how you will work. If your harness gives you a way to start subagents (for example an Agent or Task tool), you MUST use Mode A. If it does not, use Mode B.
4. MODE A, delegated. Take every unit whose dependencies are all finished. Start ONE subagent per unit, at the same time. Give each subagent the brief in "The subagent brief" below, filled in for its unit, and nothing less.
5. MODE A, continued. When a subagent finishes: list the files that changed. If it changed any file that is not in its unit's `Files:`, undo those changes and send that unit back. Then run the tests that cover the unit and read the output.
6. MODE B, alone. Take the first unit with unticked tasks. Do its tasks in order, changing ONLY the files in its `Files:`. Run the tests that cover it and read the output.
7. For each task whose work is done and whose tests you have seen pass, tick it: change `- [ ]` to `- [x]` on that one line. Only YOU tick tasks; a subagent never does.
8. Repeat from step 3 (Mode A) or step 5 (Mode B) until no task is unticked.
9. Call `output_set` with key `summary` and one sentence saying what was built.
10. Call `loop_advance`.

## 4. You MUST

- Finish every unit a unit depends on before starting it.
- Start units that do not depend on each other at the same time, when you have subagents.
- Check every unit's changed files against its `Files:` line before ticking anything.
- Build what the plan says, in the way the architecture describes.
- Follow the conventions recorded in `investigation.md`.
- Record any choice the plan did not make, with `decision_record`.

## 5. You MUST NOT

- You MUST NOT let two workers change the same file. One file, one unit, one worker.
- You MUST NOT change a file that no unit owns. If the work needs one, STOP (section 6).
- You MUST NOT give a subagent more than one unit, or a unit to more than one subagent.
- You MUST NOT add, change, rename or delete any test file. They are protected in this phase, and any change to them fails the gate.
- You MUST NOT tick a task you have not checked, or whose tests you have not seen pass.
- You MUST NOT accept a subagent's report as proof. Read the diff and run the tests yourself.
- You MUST NOT do work no task asks for: no refactoring, no clean-up, no extra features.
- You MUST NOT make a test pass by special-casing its inputs.
- You MUST NOT add a dependency without the user's agreement.
- You MUST NOT edit `spec.md`, `architecture.md` or `tests.md`, or the `Files:` and `Depends on:` lines of `plan.md`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.looprig/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A unit needs to change a file owned by another unit, or by no unit. The plan is wrong: say which file and which units. Do not change it.
- A test is wrong. Say which test and why. Do not edit it and do not bend the code to satisfy it. Then call `loop_advance`: after repeated failures the run returns to an earlier phase, and `loop_status` says which.
- A task needs a new dependency, a data migration, or a change to a public interface that the architecture did not record.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/features/<slug>/plan.md` still isolates the work: every task is in a unit and no file is owned by two units.
- It contains at least one task line, and every task line is ticked.
- No test file was added, changed or removed since the phase began.
- The `summary` output is set.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase runs the whole test suite fresh. The review phase reads your changes against the plan.

### The subagent brief

Give each subagent exactly this, with the parts in angle brackets filled in:

```text
You are building ONE work unit of a larger feature. Other workers are building
other units at the same time, in other files.

Your unit: <U-n and its name>
You may create or change ONLY these files: <the unit's Files: list>
Your tasks, in order:
<the unit's task lines, copied exactly>

The acceptance criteria these serve:
<the text of each AC the tasks name, copied from spec.md>

Read before you start: docs/features/<slug>/architecture.md and the tests
listed for those criteria in docs/features/<slug>/tests.md.

Rules:
- You MUST NOT create, change or delete any file outside the list above.
- You MUST NOT change any test file. The tests are fixed; make them pass.
- You MUST NOT edit plan.md or any file under docs/features/ or .looprig/.
- You MUST NOT call loop_advance, output_set, or any other looprig tool.
- You MUST NOT do anything your tasks do not ask for.
- If you cannot finish without touching another file, STOP and say which
  file and why. Do not touch it.

When you finish, report: each task and whether it is done, every file you
changed, the test command you ran, and its exact result.
```
