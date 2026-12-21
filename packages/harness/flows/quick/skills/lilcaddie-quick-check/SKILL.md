---
name: lilcaddie-quick-check
description: 'Use when a lilcaddie quick run is in its check phase: running the security scanners over a small change and reading its diff once more before a person is asked to approve it.'
---

# Check

Look at the change once more before a person does. The short flow drops the written reviews, not the checks: the scanners still run, the tests still run, and you read the diff as a reviewer would.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `check`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/changes/<slug>/change.md`.
3. Get the full diff of the change. Read every line of it.

## 2. Write

No file. One evidence record of kind `checked`. A fix, if the scanners or your reading find something.

## 3. Steps

1. For each line of the diff ask: can input from outside reach this, and what happens with input I did not expect? Is anything logged, stored or sent that should not be?
2. Check each acceptance criterion against the diff: is it met, and does a test show it?
3. Where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check` and read each line. The gate runs the same checks. One that needs the running service needs it running now. Treat a rule that fails as you treat a criterion that fails.
4. Fix what you find, and run the tests again.
5. Call `evidence_add` with kind `checked` and a summary of what you read and what you looked for.
6. Call `loop_advance`. The gate runs the scanners; fix what they report in this change.

## 4. You MUST

- Read the diff itself, not your memory of writing it.
- Say in the evidence record what you checked, not that it is fine.

## 5. You MUST NOT

- You MUST NOT silence a scanner finding in the code you changed. Fix it.
- You MUST NOT change a scanner’s configuration or its command.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A scanner reports something in code this change did not touch. Tell the person: it is theirs to triage.
- If the work turns out to need more than 10 files, or a dependency, a migration, a deployment file, a secret or anything under `.lilcaddie/` or `.github/`: STOP. Tell the person it has outgrown the quick flow. They end this run and start `feature` or `bug`. You MUST NOT split the edit or move it to get past the gate.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- Each scanner the project has set ran and found nothing.
- Where the project uses rule packs: every rule the work owes passes its check, run by lilcaddie, or a person set it aside.
- One evidence record of kind `checked` was made in this phase.
- The tests still pass, and the run still changed at most 10 files since it began, a fix made in this phase included.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The last phase waits for a person to approve the change.
