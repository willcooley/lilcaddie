---
name: lilcaddie-incident-fix
description: 'Use when a lilcaddie incident run is in its fix phase: making the smallest change that removes an incident’s cause everywhere it lies, with the tests that reproduce it left untouched.'
---

# Fix

Remove the cause, and nothing else. A fix made after an incident is read by people who want to know exactly what changed and why, and is the change most likely to be reverted in a hurry. Keep it small enough to read in one sitting, and let the tests written before it say that it works.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `fix`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/incidents/<slug>/root-cause.md` and `docs/incidents/<slug>/tests.md`.
3. Call `map_affected` on each file you will change, to know what depends on it.
4. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.
5. Know the command lilcaddie itself runs at this phase's gate. Run the same one, so you see what the gate will see: the tests, `__TEST_COMMAND__`. An empty command is not run.

## 2. Write

Application code only. One output, `summary`. And at least one evidence record of kind `test-run`.

## 3. Steps

1. On your first visit to this phase, where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check` now, before any code is changed, and read each rule that does not pass. If its line says it only needs the service running, start the service and run the check again. If this work is meant to make it pass, go on. Any other was failing before this run began, and the gate at the end will not pass while it does: STOP, and list those rules for the person with what each one says. They choose, for each: put it right first, in a run of its own, or set it aside for this run with `lilcaddie standards not-applicable <rule> --run <run id> --reason "<why>"` in their own terminal. You MUST NOT widen this work to fix it.
2. Change the first wrong step named under "Cause", so that the wrong value is never made. Guarding the line that threw is not the fix.
3. Make the same change in every place "Where else" lists.
4. Run the whole test command. Every test must pass, the reproduction tests among them.
5. If a reproduction test still fails, the cause is not fully removed. If it can only pass by changing the test, the test or the cause is wrong: call `loop_advance` and let the phase fail; after four failures the run returns to the `root-cause` phase.
6. Call `evidence_add` with kind `test-run`, a one-line summary, and in `data` the command and the end of its output.
7. Call `output_set` with key `summary`: one sentence saying what was changed.
8. Call `loop_advance`.

## 4. You MUST

- Fix the cause where it starts.
- Keep the change to what the cause needs. Note anything else you would change as a follow-up for the postmortem.
- Run the whole suite, not only the new tests.

## 5. You MUST NOT

- You MUST NOT change, skip, rename or delete a test. They are protected in this phase.
- You MUST NOT catch and hide the error in place of removing its cause.
- You MUST NOT tidy, rename or restructure code the cause does not touch.
- You MUST NOT add a dependency.
- You MUST NOT commit, push, merge or deploy.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The fix needs a change to data that already exists, a migration, or a step outside this repository. Say what, and wait.
- The smallest fix changes behaviour another caller relies on.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- lilcaddie ran the test command and it passed; where a report is set, every test that failed in the `reproduce` phase now passes, unchanged in name.
- No test file was changed in this phase.
- The `summary` output is set.
- At least one evidence record of kind `test-run` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase checks the original symptom, as the people affected would meet it, and takes the containment off.
