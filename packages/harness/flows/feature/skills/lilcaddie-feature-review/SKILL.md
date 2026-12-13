---
name: lilcaddie-feature-review
description: 'Use when a lilcaddie feature run is in its code review phase: having a session that did not write the change review it from the instructions lilcaddie writes, which hold only the specification and the change.'
---

# Code review

Have the change reviewed by a session that did not write it and does not yet trust it, from instructions lilcaddie writes. You do not review it yourself.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `review`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/features/<slug>/review.md` only once the reviewing session has written it.

## 2. Write

You write no file. The reviewing session writes `docs/features/<slug>/review.md`. You set one output: `review_verdict`.

## 3. Steps

1. Call `instructions_issue` (where there are no lilcaddie tools, run `lilcaddie instructions issue`). lilcaddie writes the reviewer's instructions from the specification and the change alone, and answers with the file's path and its fingerprint.
2. Start a fresh subagent or session that has not seen the work, and give it the whole of that file as its prompt, unchanged and with nothing added: no summary of the work, no note of what to look at, no reassurance. It writes `docs/features/<slug>/review.md`. If your harness cannot start one, tell the user the file's path, ask them to give it to a new session, and end your turn; continue when they say `docs/features/<slug>/review.md` is written. If the code or `spec.md` changes before this phase passes, the instructions no longer fit: ask for them again and have the review made again.
3. Read `review.md` when it is written. Check that it names the fingerprint; if it does not, the gate refuses it.
4. Call `output_set` with key `review_verdict`: `approve` if review.md's Findings table holds no Critical and no Important finding, otherwise `changes`.
5. Record the review: call `evidence_add` with kind `review` and one line saying what you read and the verdict. A record counts only for the visit it was made in. If a later phase sends the work back and it reaches this phase again, the code has changed: ask for the instructions again at step 1, have the review made again from them, and record again. You MUST NOT pass a second visit on the first visit's verdict.
6. Call `loop_advance`.

## 4. You MUST

- Hand over the instructions unchanged and with nothing added. The reviewer judges the change and the specification alone, so that the session that built the work does not word its own review.
- Set the verdict from the Findings table of `review.md`, as the reviewing session wrote it.

## 5. You MUST NOT

- You MUST NOT review the change yourself, or write or edit `review.md`.
- You MUST NOT add to, shorten or explain the instructions you hand over, or tell the reviewing session anything about how the work was built.
- You MUST NOT change any code or test in this phase. The `implement` phase fixes.
- You MUST NOT set `approve` while a Critical or Important finding is open.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- `instructions_issue` refuses. Tell the user what it said; do not write the instructions yourself.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/features/<slug>/review.md` exists.
- It has the sections "Scope", "Spec compliance", "Code quality", "Findings", "Verdict", and none is empty.
- Every acceptance criterion of `spec.md` has a line under "Spec compliance" saying `met`, and no other id of its kind is answered there. A criterion not met fails this phase, which is the intended outcome: the work goes back.
- Once every criterion is met, "Code quality" does not begin with "Not reviewed".
- The `review_verdict` output is `approve`. With `changes`, this phase does not pass: after it fails twice, the run is sent back to be changed, which is the intended outcome.
- `docs/features/<slug>/review.md` names the fingerprint of the instructions issued in this visit, the instructions' file is unedited, and the specification and the change are as they were when the instructions were issued.
- At least one evidence record of kind `review` was made during this visit to the phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

On `approve`, the `security` phase begins. On `changes`, call `loop_advance` again: after this phase has failed twice the run returns to the `tests` phase, which is the intended outcome. There a test is added or corrected for each finding that needs one; the phases after it are passed through again, and the `implement` phase fixes every Critical and Important finding. The suite and this review then run again.
