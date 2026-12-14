---
name: lilcaddie-migration-mutation
description: 'Use when a lilcaddie migration run is in its mutation phase: proving, by mutation testing, that the tests would notice the code going wrong, before the code is changed.'
---

# Mutation testing

Prove the safety net works. Mutation testing makes small deliberate mistakes in the code, one at a time, and checks the tests catch each one. Tests that pass whatever you do to the code will also pass when this run breaks it.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `mutation`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/migrations/<slug>/scope.md`, `docs/migrations/<slug>/tests.md` and `docs/migrations/<slug>/research.md`.
3. Look for a mutation-testing tool already set up in the repository: a config file, a script, a dependency.
4. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: mutation testing, `__MUTATION_COMMAND__`; the tests, `__TEST_COMMAND__`. An empty command is not run.

## 2. Write

Exactly one file: `docs/migrations/<slug>/mutation.md`. Possibly more tests. One output: `mutation_score`. And at least one evidence record of kind `mutation`.

Use exactly these headings, in this order:

```markdown
# <Migration name> — mutation testing

## Tool and command

The tool, the exact command, and the files it mutated. Or: "By hand", with the list of mutants below.

## Score

41 mutants: 36 killed, 5 survived. Score 88%.

## Surviving mutants

| Mutant | Where                     | Change made         | Why it survived         | Resolved by                          |
| ------ | ------------------------- | ------------------- | ----------------------- | ------------------------------------ |
| M-7    | `src/orders/export.ts:40` | `>` changed to `>=` | No test at the boundary | New test "exports exactly the limit" |
```

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Do ONLY this step and skip the rest. Read the rows under "Findings" in `docs/migrations/<slug>/review.md`. If one says that this phase's document or work is wrong, correct exactly that. Otherwise change nothing. Then record the evidence this phase asks for, saying that it is a return visit and what you changed, and call `loop_advance`.
2. Decide HOW. If the repository already has a mutation tool, use it. If it has none, use the BY HAND method below. You MUST NOT install a tool without the user's agreement.
3. Limit the run to the files in scope. Mutating the whole repository measures the wrong thing.
4. Run it. Record the total, the number killed and the number that survived.
5. For EVERY surviving mutant: decide whether a test should catch it. If yes, write that test, in the same three-part form, and confirm it passes on the unmutated code and FAILS on the mutant.
6. A survivor that cannot change behaviour (an equivalent mutant) is recorded as such, with the reason. It is not counted against the score.
7. Run the mutation testing again. Repeat from step 5 until the score is at least 80.
8. Confirm the working tree holds NO mutant: every deliberate mistake is undone, and the whole suite passes.
9. Call `output_set` with key `mutation_score` and the score as a number from 0 to 100. Pass a number, not text.
10. Call `evidence_add` with kind `mutation`, a summary with the three counts, and the tool's real output in `data`.
11. Write `mutation.md` with the three headings above. List every survivor, including the ones you resolved.
12. Call `loop_advance`.

## 4. You MUST

- Compute the score as killed ÷ (killed + survived), as a percentage, leaving out only mutants you have shown to be equivalent.
- Record every surviving mutant by file and line, with the exact change that was made.
- Kill a survivor with a test of BEHAVIOUR, the kind a user of the code would care about.
- BY HAND, when there is no tool: for each function in scope make at least five single changes, one at a time: flip a comparison (`<` to `<=`), negate a condition, change a constant by one, remove a statement, replace a return value. After EACH: run the tests, record killed or survived, then undo that change before making the next.

## 5. You MUST NOT

- You MUST NOT leave any mutant in the code. One mutant at a time, each undone before the next.
- You MUST NOT change the non-test code to raise the score.
- You MUST NOT report a score you did not measure in this phase.
- You MUST NOT call a mutant "equivalent" to avoid writing a test. Say exactly why no input can tell the difference.
- You MUST NOT write a test that asserts on internals just to kill a mutant.
- You MUST NOT add a mutation-testing dependency without asking the user.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A tool is needed and none is installed. Tell the user which tool the research recommends, and ask. Offer the by-hand method as the alternative.
- The score cannot reach 80 because the code cannot be tested from outside. Say which code.
- A mutant reveals that the code already misbehaves.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/migrations/<slug>/mutation.md` exists, with the sections "Tool and command", "Score", "Surviving mutants", none empty.
- The `mutation_score` output is a number from 0 to 100, and at least 80.
- If the loop file gives this gate a mutation command, that command exits with code 0.
- The project's test command exits with code 0: no mutant was left behind.
- At least one evidence record of kind `mutation` was added in this phase.
- On a return visit (step 1), only step 1 applies: the items above that need failing tests, or work that step 1 told you to skip, do not.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

From here the tests are fixed. The change phase may not edit them, and the suite is scored again afterwards: the score may not fall.
