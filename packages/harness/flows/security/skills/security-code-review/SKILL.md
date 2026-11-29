---
name: security-code-review
description: 'Use when a looprig security run is in its code review phase: reviewing the security fixes as someone who did not write them.'
---

# Code review of the fixes

Review the change as someone who did not write it and does not yet trust it.

These instructions are exact. Follow every step in order. Where they say MUST
or MUST NOT, there is no exception and no judgement call.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `code-review`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/security/<slug>/findings.md`, `docs/security/<slug>/plan.md`.
3. Get the full diff of these fixes. Read every line of it.

## 2. Write

Exactly one file: `docs/security/<slug>/review.md`. And one output: `review_verdict`.

Use exactly these headings, in this order:

```markdown
# <Assessment name> — code review

## Scope

The commits or files reviewed, and the documents they were reviewed against.

## Findings

| ID  | Severity  | Where                     | Problem                                   | Recommendation    |
| --- | --------- | ------------------------- | ----------------------------------------- | ----------------- |
| R-1 | Important | `src/orders/export.ts:40` | A comma in a customer name breaks the row | Quote every field |

## Verdict

approve or changes, and the reason in one sentence.
```

## 3. Steps

1. If the `has_findings` output is `false` and no code changed, write `review.md` with "No code changed" under "Scope", "No findings" under "Findings", and `approve` under "Verdict". Then set `review_verdict` to `approve`, record evidence of kind `review` saying that no code changed, and call `loop_advance`.
2. Pass 1, correctness: for each finding, find the code that delivers it and decide whether it does, including its failure cases.
3. Pass 2, edges: for each input, consider empty, missing, very large, malformed, concurrent and not-permitted.
4. Pass 3, verification gap: find behaviour that changed and that no test would catch if it broke.
5. Pass 4, fit: check the code fixes the finding at its cause and the surrounding conventions, and contains nothing no task asked for.
6. Write one row per problem, with an id `R-1`, `R-2`, … If there are none, write "No findings" under the table.
7. Give each a severity: `Critical` (wrong behaviour, data loss, a security hole, a finding not met), `Important` (a real problem soon, or changed behaviour with no test), `Minor` (style or naming).
8. Call `output_set` with key `review_verdict`: `approve` if no Critical and no Important finding exists, otherwise `changes`.
9. Record the review: call `evidence_add` with kind `review` and one line saying what you read and the verdict. A record counts only for the visit it was made in. If a later phase sends the work back and it reaches this phase again, the code has changed: review it again from step 1, update `review.md`, and record again. You MUST NOT pass a second visit on the first visit's verdict.
10. Call `loop_advance`.

## 4. You MUST

- Give a file and line for every finding.
- Say what to do about every finding.
- Base the verdict only on the Findings table.

## 5. You MUST NOT

- You MUST NOT change any code or test in this phase. Report; the `fix` phase fixes.
- You MUST NOT invent a finding. No findings is a valid result.
- You MUST NOT set `approve` while a Critical or Important finding is open.
- You MUST NOT set `changes` without at least one finding that has an `R-<n>` id. The phases the work returns to answer each finding by that id, and a gate checks that they did.
- You MUST NOT defer a problem this change introduced. Only a problem that already existed may be noted for later.
- You MUST NOT review from a summary of the changes. Read the diff.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.looprig/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot obtain the diff of the changes.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/security/<slug>/review.md` exists.
- It has the sections "Scope", "Findings", "Verdict", and none is empty.
- The `review_verdict` output is `approve`. With `changes`, this phase does not pass: after it fails twice, the run is sent back to be changed, which is the intended outcome.
- At least one evidence record of kind `review` was made during this visit to the phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

On `approve`, the `audit` phase begins. On `changes`, call `loop_advance` again: after this phase has failed twice the run returns to the `tests` phase, which is the intended outcome. There a test is added or corrected for each finding that needs one; the phases after it are passed through again, and the `fix` phase fixes every Critical and Important finding. The suite and this review then run again.
