---
name: lilcaddie-incident-verify
description: 'Use when a lilcaddie incident run is in its verify phase: checking that an incident’s symptom is gone as the people affected would meet it, and that the containment can come off.'
---

# Verify

Check the thing that was reported, not the thing that was fixed. The tests show that the cause is gone; this phase shows that the symptom people saw is gone with it, and that the temporary step taken to contain it is not left in place by accident.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `verify`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/incidents/<slug>/incident.md`, `docs/incidents/<slug>/root-cause.md`, and `docs/incidents/<slug>/containment.md` if there is one.
3. Know the command lilcaddie itself runs at this phase's gate. Run the same one, so you see what the gate will see: the integration tests, `__INTEGRATION_COMMAND__`. An empty command is not run.

## 2. Write

Exactly one file: `docs/incidents/<slug>/verification.md`. And at least one evidence record of kind `verification`.

Use exactly these headings, in this order:

```markdown
# <Incident name> — verification

## Symptom rechecked

- AC-1: opened the checkout page as a signed-in user with a cart saved on 3 March, in a local run. 200, with the cart. Before the fix the same step gave the error in "Symptom".

## Containment

Whether the step in containment.md is still in place. If it must come off: the exact step, and who does it. "There was none" if the incident was not ongoing.

## Regression checks

The integration tests, with the command and the result. Each case in "Works and fails" that worked before, checked again. What could not be checked from here, and how a person can check it.
```

## 3. Steps

1. For each `AC-` id in `incident.md`, do what the affected people did, in a local run or the nearest thing to one, and write what you saw under "Symptom rechecked". Use the failing case from "Works and fails".
2. Check the cases that worked before the incident still work. Write them under "Regression checks".
3. Run the integration test command and write its result.
4. Where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check` and read each line. The gate runs the same checks. One that needs the running service needs it running now. Treat a rule that fails as you treat a criterion that fails.
5. If there was a containment made in this repository (a revert, a switch turned off) and the fix replaces it, undo it as "To undo" says, and run the tests again. If it is outside this repository, write the exact step for the person under "Containment".
6. Write plainly what you could not check: production itself is the person’s to look at, after they deploy.
7. Call `evidence_add` with kind `verification`, a one-line summary, and in `data` what you did and saw.
8. Call `loop_advance`.

## 4. You MUST

- Recheck the symptom with the case that failed, not a fresh one.
- Say what was seen, with the command or the steps, for every criterion.
- Say what remains for a person to check after deploying.

## 5. You MUST NOT

- You MUST NOT report a criterion as met because the unit tests pass. Do the step.
- You MUST NOT change application code here beyond undoing the containment. A problem found here goes back to the `fix` phase: call `loop_advance` and let this phase fail.
- You MUST NOT change, skip or delete a test.
- You MUST NOT run a command against a production system, a shared environment or anyone’s account: no deploy, no restart, no rollback, no change to a database, a queue, a flag service or a DNS record. Write the exact command and give it to the person.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The symptom is still there with the fix in place.
- Nothing short of production can show whether the symptom is gone. Say what the person should look at once it is deployed, and what result means it worked.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/incidents/<slug>/verification.md` exists with the sections "Symptom rechecked", "Containment", "Regression checks", none of them empty.
- `verification.md` names every `AC-` id in `incident.md`.
- lilcaddie ran the integration test command and it passed.
- Where the project uses rule packs: every rule the work owes passes its check, run by lilcaddie, or a person set it aside.
- At least one evidence record of kind `verification` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The last phase writes the postmortem and asks a person to approve.
