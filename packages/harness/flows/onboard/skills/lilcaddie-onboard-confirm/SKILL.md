---
name: lilcaddie-onboard-confirm
description: 'Use when a lilcaddie onboard run is in its confirm phase: showing a person the notes written about their application, for them to correct or approve.'
---

# Confirm

Put the five notes in front of the person who knows this application. Every later session will work from them, so a wrong note does harm many times over. Only a human approves them.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `confirm`. If it is not, STOP: you are using the wrong skill.
2. Call `app_context` and read the notes under "What has been written about it".

## 2. Write

No file. A note is written again only where the person corrects it.

## 3. Steps

1. Show the person each of the five notes exactly as recorded, under its key.
2. List the two or three statements you are least sure of, and what you would need to see to be sure.
3. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here: it marks the run as waiting for the person.
4. End your turn. The person approves with `lilcaddie approve` from their own terminal, or tells you what is wrong.
5. If they correct a note: write the corrected note with `memory_write` under the same key, with `replaces` set to the id of the note it corrects (`memory_recall` shows it), show it to them again, and end your turn. A note written while the run waits still counts as written in this run.
6. After the person has approved, call `loop_advance` once more. The run then completes.

## 4. You MUST

- Show the notes word for word. Do not summarize them.
- Say plainly where a note says "not established".

## 5. You MUST NOT

- You MUST NOT create, edit or delete any file in this flow. It reads the repository and writes memory.
- You MUST NOT change a note the person did not ask you to change.
- You MUST NOT call `loop_advance` a second time before the person has approved. Waiting for a person is not a failed attempt.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You have shown the notes. Stop and wait for the person.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The five notes are still on record, written in this run.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Nothing follows this phase. The notes are what the next session, in any harness, starts with.
