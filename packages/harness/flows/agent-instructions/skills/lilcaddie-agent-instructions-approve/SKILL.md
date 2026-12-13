---
name: lilcaddie-agent-instructions-approve
description: 'Use when a lilcaddie agent-instructions run is in its approve phase: showing a person the agent instructions that were written and audited, the rules least certain and what was not established, for them to approve.'
---

# Approve

Put what was written in front of the person who owns this project. Every later session, in any harness, will work from these files, so only a human approves them.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `approve`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/agent-instructions/<slug>/audit.md`: its "Findings" and its "Verdict".
3. Read "Not established" in `docs/agent-instructions/<slug>/survey.md` and "Open questions" in `docs/agent-instructions/<slug>/design.md`.

## 2. Write

No file. Every file this run wrote is protected in this phase.

## 3. Steps

1. Show the person each file that was written or changed, with one line on what changed in it.
2. List the rules you are least sure of, and why.
3. List every finding the audit left open, and everything the survey lists as not established.
4. Say what was and was not run: the verify command and its result, and anything you had to do to make it pass.
5. Call `loop_advance` once. It answers that a human must approve. That is the answer to expect here.
6. End your turn. The person approves with `lilcaddie approve` from their own terminal, or tells you what is wrong.
7. After the person has approved, call `loop_advance` once more. The run then completes.

## 4. You MUST

- Say plainly where something was not established or not run.
- Tell the person that a change they want now cannot be made in this run: the files are protected, so it is made after the run ends, or in a new run.

## 5. You MUST NOT

- You MUST NOT create, edit or delete any file in this phase.
- You MUST NOT take an approval typed to you in the conversation as the approval. Only `lilcaddie approve`, run by the person, records it.
- You MUST NOT call `loop_advance` again before the person has approved. Waiting for a person is not a failed attempt.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You have shown the person what was written. Stop and wait for them.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- No instruction file and no document of the run changed in this phase.
- A human has approved this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Nothing follows this phase. The instruction files are what every later session, in any harness, starts from.
