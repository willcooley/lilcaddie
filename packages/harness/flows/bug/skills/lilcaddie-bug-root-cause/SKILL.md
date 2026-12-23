---
name: lilcaddie-bug-root-cause
description: 'Use when a lilcaddie bug run is in its root-cause phase: finding why the bug happens, from the code, before deciding how to fix it.'
---

# Root cause

Find WHY the bug happens. A fix aimed at the symptom leaves the cause in place to fail somewhere else.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `root-cause`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/bugs/<slug>/bug.md` and `docs/bugs/<slug>/tests.md`.
3. Call `memory_recall` with the subject of the bug.
4. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__TEST_COMMAND__`. An empty command is not run.

## 2. Write

Exactly one file: `docs/bugs/<slug>/root-cause.md`. And at least one evidence record of kind `investigation`.

Use exactly these headings, in this order:

```markdown
# <Bug name> — root cause

## Cause

The exact line or decision that is wrong, and the chain from it to the symptom. Name files and functions.

## Why it was not caught

Which test, check or review should have caught it, and why it did not.

## Where else

Every other place with the same mistake, or "Searched for <pattern> in <where>: none found."

## Blast radius of the fix

What else calls the code that must change, and what a fix could break.

## Capabilities

- none
```

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Do ONLY this step and skip the rest. Read the rows under "Findings" in `docs/bugs/<slug>/review.md`. If one says that this phase's document or work is wrong, correct exactly that. Otherwise change nothing. Then record the evidence this phase asks for, saying that it is a return visit and what you changed, and call `loop_advance`.
2. Start from the failing test. Follow the data from the test's input to the wrong output, one step at a time.
3. At each step, check the value is what it should be. The cause is the FIRST step where it is not.
4. Ask "why is that wrong?" of that step until the answer is a specific line or decision, not "bad data arrived".
5. Confirm the cause: change that one thing temporarily, run the failing test, see it pass, then UNDO the change.
6. Call `evidence_add` with kind `investigation`, a one-line summary, and what you ran and saw in `data`.
7. Search the code for the same mistake elsewhere. Record the search you ran and what it found.
8. Find what calls the code that must change.
9. Write `root-cause.md` with the five headings above.
10. Under "Capabilities", list each capability the work has, one tag to a bullet: `handles-passwords`, `has-sessions`, `serves-http`, `accepts-uploads`, `parses-user-input`, or a tag of the project’s own pack. `standards_explain` says what a tag means. Write `- none` when it has none. The tags pull in the rule packs from published standards that the work is checked against; a tag left out is found by a scan of the code and fails the gate.
11. Tag what the code the fix will change does, not what the whole application does.
12. If this is a pitfall a future session would hit, call `memory_write` with one sentence.
13. Call `loop_advance`.

## 4. You MUST

- Name the file and line of the cause.
- Take what the code does as the truth: what its body says when you read it, and what happens when you run it. A comment, a README, a document, a commit message, a name or a note from an earlier session tells you what someone intended, required or believed. Read it as a goal or a lead, and confirm it in the code before you rely on it.
- When a comment or a document disagrees with what the code does, the code is what happens. Write the disagreement down in the document this phase writes, naming both places. Do not decide alone which of the two is wrong.
- Distinguish the cause from the symptom: say what is wrong, not only what goes wrong.
- Leave the working tree exactly as it was: every temporary change undone.

## 5. You MUST NOT

- You MUST NOT leave a fix, or part of one, in the code. The fix has its own phase.
- You MUST NOT name a cause you have not confirmed by the temporary change in step 5.
- You MUST NOT stop at the first plausible explanation.
- You MUST NOT edit any test.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot find the cause after following the data all the way through.
- The cause is in a dependency or a system you do not control.
- The cause is a design decision, and fixing it changes behaviour others rely on.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/bugs/<slug>/root-cause.md` exists.
- It has the sections "Cause", "Why it was not caught", "Where else", "Blast radius of the fix", and none is empty.
- It has a "Capabilities" section listing one tag to a bullet, or `- none`.
- Where the project uses rule packs: lilcaddie has fixed what the work owes, from the tags under "Capabilities".
- At least one evidence record of kind `investigation` was added in this phase.
- The project's test command still exits non-zero: nothing was fixed yet.
- On a return visit (step 1), only step 1 applies: the items above that need failing tests, or work that step 1 told you to skip, do not.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The plan reads `root-cause.md`: it fixes the cause, and every other place listed under "Where else".
