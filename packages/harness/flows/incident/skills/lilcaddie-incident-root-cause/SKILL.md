---
name: lilcaddie-incident-root-cause
description: 'Use when a lilcaddie incident run is in its root-cause phase: following an incident’s failing test to the first wrong step, and saying why nothing caught it and where else the same mistake lies.'
---

# Root cause

Find the first thing that went wrong, not the last. The line that threw is where the damage showed; the cause is the earlier step that made that line wrong, and behind it the reason nothing stopped it on the way to people. Fixing only where it showed leaves the cause in place for the next incident.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `root-cause`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/incidents/<slug>/hypotheses.md` and `docs/incidents/<slug>/tests.md`.
3. Run the failing test and read its failure. Follow the value that is wrong backwards, a step at a time, to the first place it is wrong.

## 2. Write

Exactly one file: `docs/incidents/<slug>/root-cause.md`. And at least one evidence record of kind `investigation`.

Use exactly these headings, in this order:

```markdown
# <Incident name> — root cause

## Cause

The first wrong step: the file, the function, and what it does that it should not. Then the chain from there to the symptom, one step to a line. Which hypothesis this is (H-1), and how every other one (H-2, …) was ruled out.

## Trigger

What made it happen now and not before: the change, the input, the date, the load. Why it did not happen in the cases that work.

## Why it was not caught

Which check should have stopped it and did not: a test that does not exist, a review that could not have seen it, a rollout to everyone at once, a monitor that stayed quiet. Facts about the system, never about a person.

## Where else

Every other place with the same mistake, found by searching, each with its file. "Nowhere else", with what you searched for.

## Capabilities

- none
```

## 3. Steps

1. Run the failing test. From the line that fails, follow the wrong value back to the first step that made it wrong. That step is the cause; write it under "Cause" with the chain forward to the symptom.
2. Ask why of that step, and of each answer, until you reach something a change to this repository or to how it is run can prevent. Stop there; do not stop at "a person made a mistake".
3. Name every `H-` id from `hypotheses.md` under "Cause": the one confirmed, and each one ruled out with what ruled it out.
4. Write "Trigger". Check it against "Works and fails" in `evidence.md`: the cause must fail every failing case and pass every working one. If it does not, it is not the whole cause.
5. Write "Why it was not caught", about checks and not about people.
6. Search for the same mistake elsewhere: `map_refs` on the function, a search for the same pattern. Write "Where else".
7. Under "Capabilities", list each capability the work has, one tag to a bullet: `handles-passwords`, `has-sessions`, `serves-http`, `accepts-uploads`, `parses-user-input`, or a tag of the project’s own pack. `standards_explain` says what a tag means. Write `- none` when it has none. The tags pull in the rule packs from published standards that the work is checked against; a tag left out is found by a scan of the code and fails the gate.
8. Tag what the code the fix will change does, not what the whole application does.
9. Call `evidence_add` with kind `investigation`, the cause in one line, and in `data` what you ran.
10. If the cause is a lasting fact about this code, call `memory_write` with it as one sentence.
11. Call `loop_advance`.

## 4. You MUST

- Trace the cause from the failing test, in the code, not from the commit message of the suspect change.
- Show that the cause accounts for every case that fails and none that works.
- Write about the system. An incident review that names a person finds nothing that can be fixed.

## 5. You MUST NOT

- You MUST NOT fix anything in this phase.
- You MUST NOT stop at the line that threw the error.
- You MUST NOT edit anything under `docs/incidents/<slug>/proof/`. It is protected: lilcaddie wrote it.
- You MUST NOT name or blame a person.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The cause is outside this repository: a dependency, an outside service, the platform. Say what it is and what this repository could do about it.
- The cause you found does not explain a case in "Works and fails".

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/incidents/<slug>/root-cause.md` exists with the sections "Cause", "Trigger", "Why it was not caught", "Where else", none of them empty.
- `root-cause.md` names every `H-` id in `hypotheses.md`.
- It has a "Capabilities" section listing one tag to a bullet, or `- none`.
- Where the project uses rule packs: lilcaddie has fixed what the work owes, from the tags under "Capabilities".
- At least one evidence record of kind `investigation` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase makes the smallest change that removes this cause, everywhere "Where else" lists it.
