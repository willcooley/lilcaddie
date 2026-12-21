---
name: lilcaddie-bind-approve
description: 'Use when a lilcaddie bind run is in its approval phase: handing a drafted binding to a person, who approves it exactly as it stands, after which its command checks are tried on their samples.'
---

# Approval

Only a person approves a binding. Its hash is recorded, and from then on the rule packs judge the project through it. A binding that changes needs approving again.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `approve`. If it is not, STOP: you are using the wrong skill.
2. Read `.lilcaddie/standards/bindings/<framework>.json`.

## 2. Write

No file, unless the person asks for a change.

## 3. Steps

1. Show the person each concept: what it means here, its check and its samples.
2. Show the endpoints, the service, the adapter command and the files under adapter.files: the person’s approval covers what those files say.
3. List the two or three checks you are least sure of, and why.
4. Tell the person to run `lilcaddie standards approve .lilcaddie/standards/bindings/<framework>.json --reason "<what you checked>"` in their own terminal, which approves the binding, and then `lilcaddie approve`, which ends the run. End your turn.
5. If they ask for a change, make it, call `standards_check_binding`, show it again and end your turn: the approval is of the file as it stands.
6. After they have approved both, call `loop_advance`. It runs every check, the command checks too, on its samples. If one cannot tell them apart, fix it and ask for both approvals again.

## 4. You MUST

- Show the binding as it is in the file, not a summary of it.

## 5. You MUST NOT

- You MUST NOT run `lilcaddie standards approve` or `lilcaddie approve` yourself. Both refuse an agent.
- You MUST NOT change the binding after the person approved it, except at their request.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You have shown the binding. Stop and wait for the person.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- A person approved the binding exactly as it stands, and approved the run.
- Every check, the command checks too, tells its samples apart.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

Every feature run from now on is checked through this binding at verification.
