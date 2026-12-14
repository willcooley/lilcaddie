---
name: lilcaddie-feature-audit
description: 'Use when a lilcaddie feature run is in its final audit phase: having a session that did not build the work check each acceptance criterion against the change, from the instructions lilcaddie writes, before it is put up for shipping approval.'
---

# Final audit

Have the finished work audited, criterion by criterion, by a session that did not build it, from instructions lilcaddie writes, and bring the design up to what was built. This is the last check before a human is asked to approve.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `audit`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/features/<slug>/plan.md` and `docs/features/<slug>/design.md`: you bring `design.md` up to what was built, and every task in `plan.md` must be ticked.
3. Read the Findings of `docs/features/<slug>/review.md`: the audit passes only once every Critical and Important finding there is resolved.

## 2. Write

The reviewing session writes `docs/features/<slug>/audit.md`. You bring `docs/features/<slug>/design.md` up to what was built, and set one output: `audit_verdict`.

## 3. Steps

1. Call `instructions_issue` (where there are no lilcaddie tools, run `lilcaddie instructions issue`). lilcaddie writes the reviewer's instructions from the specification and the change alone, and answers with the file's path and its fingerprint.
2. Start a fresh subagent or session that has not seen the work, and give it the whole of that file as its prompt, unchanged and with nothing added: no summary of the work, no note of what to look at, no reassurance. It writes `docs/features/<slug>/audit.md`. If your harness cannot start one, tell the user the file's path, ask them to give it to a new session, and end your turn; continue when they say `docs/features/<slug>/audit.md` is written. If the code or `spec.md` changes before this phase passes, the instructions no longer fit: ask for them again and have the audit made again.
3. Bring `design.md` up to what was built. Correct each diagram so that its boxes and arrows are the parts and the steps the finished code has. Then add a last section, "What was built", saying in plain words where the finished work differs from the design, or "As designed." where it does not. Change nothing else in it.
4. Read `audit.md` when it is written. Check that it names the fingerprint; if it does not, the gate refuses it.
5. Call `output_set` with key `audit_verdict`: `pass` if every row of audit.md's Traceability says "yes", its verdict is `pass`, and every Critical and Important finding in `review.md` is resolved; otherwise `fail`.
6. Call `loop_advance`.

## 4. You MUST

- Hand over the instructions unchanged and with nothing added. The reviewer judges the change and the specification alone, so that the session that built the work does not word its own review.
- Set the verdict from `audit.md`, as the reviewing session wrote it.

## 5. You MUST NOT

- You MUST NOT audit the work yourself, or write or edit `audit.md`.
- You MUST NOT add to, shorten or explain the instructions you hand over, or tell the reviewing session anything about how the work was built.
- You MUST NOT change code, tests, or any document but `design.md` in this phase.
- You MUST NOT set `pass` to finish the run. A failed audit escalates to a human, which is the correct outcome when something is not as claimed.
- You MUST NOT edit `docs/features/<slug>/report.md`. It is rendered by lilcaddie.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- `instructions_issue` refuses. Tell the user what it said; do not write the instructions yourself.
- An earlier document is missing.
- A row is "no". Set `audit_verdict` to `fail`, call `loop_advance`, and tell the user which criterion is not met and why.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/features/<slug>/audit.md` exists.
- It has the sections "Traceability", "Deviations", "Verdict", and none is empty.
- Every `AC-<number>` id in `spec.md` appears in `audit.md`.
- Every task line in `plan.md` is ticked.
- `design.md` has the sections "What it does", "The parts", "How it flows", "What was built" with none empty, and still holds at least one Mermaid diagram.
- The `audit_verdict` output is `pass`.
- `docs/features/<slug>/audit.md` names the fingerprint of the instructions issued in this visit, the instructions' file is unedited, and the specification and the change are as they were when the instructions were issued.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

lilcaddie renders `docs/features/<slug>/report.md` from the record of this run. The person approving reads that file and `audit.md`. `lilcaddie view` shows `design.md` on the run’s page with its diagrams drawn.
