---
name: lilcaddie-migration-run-tests
description: 'Use when a lilcaddie migration run is in its test-run phase: running the whole test suite fresh and recording the real result.'
---

# Run the tests

Establish, with evidence, that the WHOLE test suite still passes, and that the tests are still as strong as they were.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `run-tests`. If it is not, STOP: you are using the wrong skill.
2. Read nothing. Go to the steps.
3. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__TEST_COMMAND__`; mutation testing, `__MUTATION_COMMAND__`. An empty command is not run.

## 2. Write

No file except an update to `docs/migrations/<slug>/mutation.md`. One output: `mutation_score_after`. Evidence of kinds `test-run` and `mutation`.

## 3. Steps

1. Run the project's full test command now. Do not reuse an earlier result.
2. Read the entire output. Note the exit code and the numbers passed, failed and skipped.
3. Call `evidence_add` with kind `test-run`, a summary containing those numbers, and the real output in `data`.
4. Run the mutation testing again, the same way as before, over the CHANGED code.
5. Call `output_set` with key `mutation_score_after` and the new score as a number.
6. Add a section "After the change" to `mutation.md` with the new counts and any new survivors.
7. Call `evidence_add` with kind `mutation` and the real output.
8. Call `loop_advance`. The gate runs the suite itself.

## 4. You MUST

- Report the result exactly, whether it passed or failed.
- Report a test that fails only sometimes as a finding, by name.

## 5. You MUST NOT

- You MUST NOT add, change, rename or delete any test file. They are protected in this phase.
- You MUST NOT change any code in this phase. A failure is fixed in the `migrate` phase.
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
- The `mutation_score_after` output is at least 80, and not lower than `mutation_score`.
- At least one evidence record of kind `test-run` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

On a pass, code review begins. After three failures, the run returns to the `migrate` phase with the failing output as its instructions.
