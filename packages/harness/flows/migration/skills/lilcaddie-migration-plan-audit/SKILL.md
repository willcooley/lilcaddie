---
name: lilcaddie-migration-plan-audit
description: 'Use when a lilcaddie migration run is in its plan audit phase: checking the plan against the scope and the safety net before any code is changed.'
---

# Audit the plan

Check that the scope, the safety net and the plan agree, before any code is changed. In this phase you are an auditor, not an author.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `plan-audit`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/migrations/<slug>/scope.md`, `docs/migrations/<slug>/tests.md`, `docs/migrations/<slug>/mutation.md` and `docs/migrations/<slug>/plan.md`, in full.
3. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.

## 2. Write

Exactly one file: `docs/migrations/<slug>/plan-audit.md`. And one output: `plan_verdict`.

Use exactly these headings, in this order:

```markdown
# <Migration name> — plan audit

## Scope coverage

| Behaviour | Tests          | Tasks that touch it | Safe? |
| --------- | -------------- | ------------------- | ----- |
| B-1       | export.test.ts | T-1, T-2            | yes   |

## Safety of the steps

Each task that would leave the tests failing, or that cannot be undone on its own. "Every task is safe" if none.

## Findings

| ID  | Severity | Where | Problem | Recommendation |
| --- | -------- | ----- | ------- | -------------- |

## Verdict

pass or revise, and the reason in one sentence.
```

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Do ONLY this step and skip the rest. Read the rows under "Findings" in `docs/migrations/<slug>/review.md`. If one says that this phase's document or work is wrong, correct exactly that. Otherwise change nothing. Then call `loop_advance`.
2. Write one row in "Scope coverage" for EVERY `B-` id in the scope. Write "no" under "Safe?" where no test pins it.
3. Check each task leaves the code working when it is done, on its own.
4. Check for extras: a task that changes behaviour, or that the scope does not ask for.
5. Check no file is listed under two work units.
6. Check the obligations: for each rule `standards_obligations` lists, either a task or a component delivers it, or the code already holds it. One that nothing delivers is an Important finding.
7. Write one row in "Findings" per problem, with an id `F-1`, `F-2`, … If there are none, write "No findings" under the table.
8. Give each finding a severity: `Critical` (a behaviour with no test; a task that changes behaviour), `Important` (must be fixed before changing code), `Minor` (noted only).
9. Call `output_set` with key `plan_verdict`: `pass` if no Critical and no Important finding exists, otherwise `revise`.
10. Record your judgement: call `evidence_add` with kind `plan-audit` and one line saying what you checked and the verdict. A record counts only for the visit it was made in. If a later phase sends the work back and it reaches this phase again, what you judged has changed: judge it again from step 1, rewrite this phase's document, set the verdict again, and record again. You MUST NOT pass a second visit on the first visit's verdict.
11. Call `loop_advance`.

## 4. You MUST

- Base the verdict only on the Findings table.
- Say where each finding is: the document and the id (`plan.md T-3`, `scope.md B-2`).
- Say what to do about each finding.

## 5. You MUST NOT

- You MUST NOT edit `scope.md` or `plan.md`. They are protected in this phase, and any change to them fails the gate.
- You MUST NOT fix the problems you find. Report them. The fix happens in the planning phase.
- You MUST NOT invent a finding. No findings is a valid result.
- You MUST NOT set `pass` while a Critical or Important finding is open.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The scope itself is wrong or contradicts itself. Only the user can change what is wanted.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/migrations/<slug>/plan-audit.md` exists.
- It has the sections "Scope coverage", "Safety of the steps", "Findings", "Verdict", and none is empty.
- Every `B-<number>` id in `scope.md` appears in `plan-audit.md`.
- `scope.md` and `plan.md` are byte-for-byte as they were when the phase began.
- The `plan_verdict` output is `pass`. With `revise`, this phase does not pass: after it fails twice, the run returns to the planning phase, which is the intended outcome.
- On a return visit (step 1), only step 1 applies: the items above that need failing tests, or work that step 1 told you to skip, do not.
- At least one evidence record of kind `plan-audit` was made during this visit to the phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

On `pass`, the test-writing phase begins. On `revise`, the planning phase reads `plan-audit.md` and fixes every finding.
