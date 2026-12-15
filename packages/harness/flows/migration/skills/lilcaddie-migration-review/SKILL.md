---
name: lilcaddie-migration-review
description: 'Use when a lilcaddie migration run is in its code review phase: reviewing a finished change against its plan and specification as someone who did not write it.'
---

# Code review

Review the change as someone who did not write it and does not yet trust it.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `review`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/migrations/<slug>/scope.md` and `docs/migrations/<slug>/plan.md`.
3. Get the full diff of this migration's changes. Read every line of it.

## 2. Write

Exactly one file: `docs/migrations/<slug>/review.md`. And one output: `review_verdict`.

Use exactly these headings, in this order:

```markdown
# <Migration name> — code review

## Scope

The commits or files reviewed, and the documents they were reviewed against.

## Spec compliance

- B-1 met — `src/orders/export.ts:12` returns one row per order; the test "exports two orders" shows it.
- B-2 not met — a customer name with a comma is split across two columns (`src/orders/export.ts:40`).

## Code quality

Not reviewed: B-2 is not met.

## Findings

| ID  | Severity | Where                     | Problem                                                   | Recommendation    |
| --- | -------- | ------------------------- | --------------------------------------------------------- | ----------------- |
| R-1 | Critical | `src/orders/export.ts:40` | B-2 is not met: a comma in a customer name breaks the row | Quote every field |

## Verdict

approve or changes, and the reason in one sentence.
```

## 3. Steps

1. Stage 1, spec compliance. For each behaviour to preserve of `scope.md`, find the code that delivers it and decide whether it does, including its failure cases. Under "Spec compliance", write one line per behaviour: its id, then `met` or `not met`, then the file and line, and for `met` what shows it (a test, or what you ran).
2. Each behaviour that is not met is also a `Critical` finding: give it a row in "Findings" with an `R-` id.
3. If any behaviour is not met, stop the review here: write "Not reviewed" under "Code quality", followed by the ids that are not met, and set `review_verdict` to `changes`. Code that does not do what was asked is changed before its quality is judged.
4. Stage 2, code quality, only once every behaviour is met. Do passes 2 to 10 below, then write under "Code quality" what you checked and what you found, in a few lines.
5. Pass 2, edges: for each input, consider empty, missing, very large, malformed, concurrent and not-permitted.
6. Pass 3, verification gap: find behaviour that changed and that no test would catch if it broke.
7. Pass 4, fit: check the code follows the Approach in `plan.md` and the surrounding conventions, and contains nothing no task asked for.
8. Pass 5, failure paths: for each operation the diff adds that can fail, follow the failure. A finding is anything opened and not released, anything left half-written, an error caught and ignored, an empty or made-up result returned in place of a failure, or a message to the caller that carries a stack trace, a secret or an internal path.
9. Pass 6, repetition: for each function, type or constant the diff ADDS, search the code outside the diff for one that already does the same job, once by name and once by what it does. Each one found is a finding: the new code should have called it. So is a block that appears twice in the diff, and a rule, format, limit or message text now written in two places.
10. Pass 7, placement: for each file the diff ADDS, compare its folder and name with the existing files most like it. A finding is a file placed or named unlike them, a new folder that holds one file where its neighbours are not arranged so, a catch-all name such as `utils` or `helpers`, or an import from a lower folder or package to a higher one.
11. Pass 8, strength of the tests: for each test this work added, name one small change to the code under test that would make it fail: a comparison turned round, a line removed, a constant changed by one. If you cannot name one, or the test compares nothing with an exact expected value, that is an Important finding.
12. Pass 9, cost: a finding is each loop in the diff that calls a database, a file, the network or another program once per item; each read with no limit on its size; each wait with no time limit; each retry with no maximum; and each statement that something is faster or smaller with no measurement beside it.
13. Pass 10, what is left behind and what is exposed: a finding is debugging output, commented-out code, anything the diff adds and nothing uses, a number or text with a meaning written bare, a name exported that no other file imports, an import of the inner file of another folder or package, a changed function whose callers were not all updated, and a second implementation that refuses an input or fails in a way the first one does not.
14. Write one row per problem, with an id `R-1`, `R-2`, … If there are none, write "No findings" under the table.
15. Give each a severity: `Critical` (wrong behaviour, data loss, a security hole, a behaviour not met), `Important` (a real problem soon, changed behaviour with no test, or anything passes 5 to 10 found in code this work added), `Minor` (style or naming).
16. Call `output_set` with key `review_verdict`: `approve` if no Critical and no Important finding exists, otherwise `changes`.
17. If this work was reviewed before and sent back, lilcaddie has kept the findings of those reviews, and `loop_status` lists them under "Earlier findings to answer". For each one, read the code as it is now and decide whether the problem is gone. Answer every one in `review.md`, under a heading `## Earlier findings` placed before "Findings", one line each: the id, then `closed` or `open`, then what closed it or why it is still open, for example `- R-1 closed — every field is quoted now (src/orders/export.ts:40)`. `closed` is a judgement that the problem is gone, and it is kept on the record of the run with the answer; lilcaddie does not check it. A finding is held to the severity it was first given: the verdict cannot be `approve` while an earlier Critical or Important finding is `open`. New findings take ids no earlier finding had. With the verdict `changes`, every finding is a row of the table under "Findings", id first and severity second: a finding written any other way is not kept, and the next review is not asked about it.
18. Record the review: call `evidence_add` with kind `review` and one line saying what you read and the verdict. State how the review was made, with `method`: `author` when you, the session reviewing, also wrote any of the change, `separate` when you wrote none of it. A review marked `author` is the weaker kind: it carries a caveat in the report and wherever it is shown, and a loop may refuse it. The answer lists what the checks of this run let through: each waiver that set a finding aside, and each caveat on its evidence. Read that list only now, with your verdict on the record. If the list changes a finding, correct the review document and record the review again. A record counts only for the visit it was made in. If a later phase sends the work back and it reaches this phase again, the code has changed: review it again from step 1, update `review.md`, and record again. You MUST NOT pass a second visit on the first visit's verdict.
19. Call `loop_advance`.

## 4. You MUST

- Answer every behaviour to preserve under "Spec compliance" before judging anything else.
- Give a file and line for every finding.
- Write each place in a file as its path from the repository root and its line, in code marks: `src/orders/export.ts:40`. Open the file to take the line number; never give one from memory. For code that has since been removed, write the path with no line.
- Judge the change by what its code does, read line by line and run where you need to. A comment, a commit message, a summary of the change or a document is a claim to check, never evidence that something works.
- Record as a finding every comment or document, added or left in place by this work, that says the changed code does something it does not do.
- Record as a finding every comment the diff adds that repeats the code beside it, tells the story of the change, or refers to a task id, a document of this run or a conversation. The remedy is to delete it.
- Say what to do about every finding.
- Base the verdict only on the Findings table.

## 5. You MUST NOT

- You MUST NOT change any code or test in this phase. Report; the `migrate` phase fixes.
- You MUST NOT invent a finding. No findings is a valid result.
- You MUST NOT set `approve` while a Critical or Important finding is open.
- You MUST NOT set `changes` without at least one finding that has an `R-<n>` id. The phases the work returns to answer each finding by that id, and a gate checks that they did.
- You MUST NOT defer a problem this change introduced. Only a problem that already existed may be noted for later.
- You MUST NOT review from a summary of the changes. Read the diff.
- You MUST NOT write `met` for a behaviour whose code you did not find and read.
- You MUST NOT write "Not reviewed" under "Code quality" when every behaviour is met: then the code quality stage is due.
- You MUST NOT state `separate` for a review made by the session that wrote the change.
- You MUST NOT give a new finding the id of an earlier one.
- You MUST NOT answer an earlier finding `closed` without reading the code that closes it.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot obtain the diff of the changes.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/migrations/<slug>/review.md` exists.
- It has the sections "Scope", "Spec compliance", "Code quality", "Findings", "Verdict", and none is empty.
- Every behaviour to preserve of `scope.md` has a line under "Spec compliance" saying `met`, and no other id of its kind is answered there. A behaviour not met fails this phase, which is the intended outcome: the work goes back.
- Once every behaviour is met, "Code quality" does not begin with "Not reviewed".
- The `review_verdict` output is `approve`. With `changes`, this phase does not pass: after it fails twice, the run is sent back to be changed, which is the intended outcome.
- At least one evidence record of kind `review` that states its `method` was made during this visit to the phase.
- Every finding an earlier review of this work kept is answered `closed` or `open`, with an explanation, under "Earlier findings" in `review.md`; with the verdict `approve`, no earlier Critical or Important finding is answered `open`.
- No two findings share an id, each has the severity Critical, Important or Minor, and there are at most 200; with the verdict `changes`, at least one is a row of the table under "Findings".
- Every place `review.md` cites as `path:line` is there: the file has that line, or is one this repository has since deleted.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

On `approve`, the `security` phase begins. On `changes`, call `loop_advance` again: after this phase has failed twice the run returns to the `safety-net` phase, which is the intended outcome. There a test is added or corrected for each finding that needs one; the phases after it are passed through again, and the `migrate` phase fixes every Critical and Important finding. The suite and this review then run again.
