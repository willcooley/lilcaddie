---
name: lilcaddie-quick-build
description: 'Use when a lilcaddie quick run is in its build phase: making a small change and the tests that prove each of its acceptance criteria, within the size a quick change is allowed.'
---

# Build

Make the change, with a test for each acceptance criterion. lilcaddie measures what the run changed and runs the tests itself: neither rests on what you say.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `build`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/changes/<slug>/change.md`.
3. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.

## 2. Write

The source and test files the change needs: at most 10 files in all.

## 3. Steps

1. On your first visit to this phase, where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check` now, before any code is changed, and read each rule that does not pass. If its line says it only needs the service running, start the service and run the check again. If this work is meant to make it pass, go on. Any other was failing before this run began, and the gate at the end will not pass while it does: STOP, and list those rules for the person with what each one says. They choose, for each: put it right first, in a run of its own, or set it aside for this run with `lilcaddie standards not-applicable <rule> --run <run id> --reason "<why>"` in their own terminal. You MUST NOT widen this work to fix it.
2. For each acceptance criterion, write a test that fails without the change. Run it and see it fail.
3. Make the change. Run the tests until they pass.
4. Run the whole test command, not only your new tests.
5. Call `loop_advance`.

## 4. You MUST

- Have at least one test for every `AC-<n>` in `change.md`.
- Leave every existing test passing.

## 5. You MUST NOT

- You MUST NOT delete, skip or weaken a test to make the suite pass.
- You MUST NOT edit `docs/changes/<slug>/change.md` to match what you built. If the page is wrong, stop and say so.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- If the work turns out to need more than 10 files, or a dependency, a migration, a deployment file, a secret or anything under `.lilcaddie/` or `.github/`: STOP. Tell the person it has outgrown the quick flow. They end this run and start `feature` or `bug`. You MUST NOT split the edit or move it to get past the gate.
- A test you did not write fails and you cannot tell why.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The run changed at most 10 files since it began, none of them a dependency, migration, deployment, secret or `.lilcaddie/` file.
- The test command passes, run by lilcaddie.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase runs the security scanners over the repository as it now stands.
