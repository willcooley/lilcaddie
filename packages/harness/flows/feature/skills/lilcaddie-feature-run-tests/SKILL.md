---
name: lilcaddie-feature-run-tests
description: 'Use when a lilcaddie feature run is in its test-run phase: running the whole test suite fresh and recording the real result.'
---

# Run the tests

Establish, with evidence, that the WHOLE test suite passes. Not only the tests written for this feature.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `run-tests`. If it is not, STOP: you are using the wrong skill.
2. Read nothing. Go to the steps.
3. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__TEST_COMMAND__`. An empty command is not run.

## 2. Write

No file. At least one evidence record of kind `test-run`.

## 3. Steps

1. Run the project's full test command now. Do not reuse an earlier result.
2. Read the entire output.
3. Note the exit code, the number of tests passed, failed and skipped.
4. Call `evidence_add` with kind `test-run`, a summary containing those numbers, and the real output in `data`.
5. Call `loop_advance`. The gate runs the suite itself.

## 4. You MUST

- Report the result exactly, whether it passed or failed.
- Report a test that fails only sometimes as a finding, by name.

## 5. You MUST NOT

- You MUST NOT add, change, rename or delete any test file. They are protected in this phase.
- You MUST NOT change any code in this phase. A failure is fixed in the `implement` phase.
- You MUST NOT skip or disable a test.
- You MUST NOT re-run until it passes and report only the pass.
- You MUST NOT say "tests pass" unless you ran them in this phase and the exit code was 0.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The test command cannot be run at all on this machine.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The project's test command exits with code 0, without timing out.
- No test file was added, changed or removed since the phase began.
- At least one evidence record of kind `test-run` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

On a pass, code review begins. After three failures, the run returns to the `implement` phase with the failing output as its instructions.
