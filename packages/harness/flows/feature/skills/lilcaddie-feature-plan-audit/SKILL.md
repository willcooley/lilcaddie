---
name: lilcaddie-feature-plan-audit
description: 'Use when a lilcaddie feature run is in its plan audit phase: checking the plan against the specification and the architecture before any code is written.'
---

# Audit the plan

Check that the spec, the plan and the architecture agree, before anything is built on them. In this phase you are an auditor, not an author.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `plan-audit`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/features/<slug>/spec.md`, `docs/features/<slug>/plan.md` and `docs/features/<slug>/architecture.md`, in full.
3. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.

## 2. Write

Exactly one file: `docs/features/<slug>/plan-audit.md`. And one output: `plan_verdict`.

Use exactly these headings, in this order:

```markdown
# <Feature name> — plan audit

## Spec coverage

| Criterion | Tasks    | Covered? |
| --------- | -------- | -------- |
| AC-1      | T-1, T-2 | yes      |

## Architecture conformance

Each task that does not fit the architecture's components or decisions. "All tasks conform" if none.

## Findings

| ID  | Severity | Where | Problem | Recommendation |
| --- | -------- | ----- | ------- | -------------- |

## Verdict

pass or revise, and the reason in one sentence.
```

## 3. Steps

1. Write one row in "Spec coverage" for EVERY `AC-` id in the spec. Write "no" where no task delivers it.
2. Check for gaps: a criterion with no task; a risk in the impact analysis that nothing addresses.
3. Check the obligations: for each rule `standards_obligations` lists, either a task or a component delivers it, or the code already holds it. One that nothing delivers is an Important finding.
4. Check for extras: a task or component that serves no criterion.
5. Check for contradictions: the plan and the architecture describing different things; one thing under two names.
6. Check for vagueness: a criterion no test could decide; a task that could not be ticked.
7. Check placement: every file a task creates has a line under "File placement" in `architecture.md` at the same path, and that line names an existing file it copies.
8. Check repetition: no task writes something that "Relevant code" in `investigation.md` lists as already existing.
9. Check the edges of the design: every step of "Data flow" where data arrives from outside names where it is checked and where the caller is judged, and every step that reads something of uncontrolled size names its limit.
10. Write one row in "Findings" per problem, with an id `F-1`, `F-2`, … If there are none, write "No findings" under the table.
11. Give each finding a severity: `Critical` (a gap or a contradiction), `Important` (must be fixed before building), `Minor` (noted only).
12. Call `output_set` with key `plan_verdict`: `pass` if no Critical and no Important finding exists, otherwise `revise`.
13. Call `loop_advance`.

## 4. You MUST

- Base the verdict only on the Findings table.
- Say where each finding is: the document and the id (`plan.md T-3`, `spec.md AC-2`).
- Say what to do about each finding.

## 5. You MUST NOT

- You MUST NOT edit `spec.md`, `plan.md` or `architecture.md`. They are protected in this phase, and any change to them fails the gate.
- You MUST NOT fix the problems you find. Report them. The fix happens in the planning phase.
- You MUST NOT invent a finding. No findings is a valid result.
- You MUST NOT set `pass` while a Critical or Important finding is open.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- The spec itself is wrong or contradicts itself. Only the user can change what is wanted.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/features/<slug>/plan-audit.md` exists.
- It has the sections "Spec coverage", "Architecture conformance", "Findings", "Verdict", and none is empty.
- Every `AC-<number>` id in `spec.md` appears in `plan-audit.md`.
- `spec.md`, `plan.md` and `architecture.md` are byte-for-byte as they were when the phase began.
- The `plan_verdict` output is `pass`. With `revise`, this phase does not pass: after it fails twice, the run returns to the planning phase, which is the intended outcome.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

On `pass`, the test-writing phase begins. On `revise`, the planning phase reads `plan-audit.md` and fixes every finding.
