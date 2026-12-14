---
name: lilcaddie-bug-reproduce
description: 'Use when a lilcaddie bug run is in its reproduce phase: writing an automated test that fails because of the bug, before any attempt to fix it.'
---

# Reproduce

Write a test that fails because of the bug. Until a test fails for this bug, nothing can show that a fix worked, and nothing will stop it coming back.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `reproduce`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/bugs/<slug>/bug.md`.
3. Read up to two existing test files near the affected code, and copy their conventions.
4. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__TEST_COMMAND__`. An empty command is not run.

## 2. Write

The test files, and exactly one document: `docs/bugs/<slug>/tests.md`. And at least one evidence record of kind `reproduction`.

Use exactly these headings, in this order:

```markdown
# <Bug name> — reproduction

## Reproduction

- AC-2 `test/orders/export.test.ts` — "keeps a customer name containing a comma in one column"

## Observed failure

The exact assertion message the new test fails with.

## Other tests

The state of the rest of the suite: how many pass, and any that already failed before this change.
```

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Do ONLY this step and skip the rest. Read the rows under "Findings" in `docs/bugs/<slug>/review.md`. For each one that says a test is missing, weak or wrong: add or correct that test, and list it in this phase's document. On a return visit a test you add may already pass, because the code exists; that is expected, the rule against tests that pass now does not apply, and neither does the gate that needs failing tests. You still MUST NOT weaken, skip, rename or delete an existing test. If no finding concerns the tests, change no test. Then record the evidence this phase asks for, saying that it is a return visit and what you changed, and call `loop_advance`.
2. Follow the "Steps to reproduce" in the report by hand, and confirm you see the symptom. If you cannot, STOP (section 6).
3. Write the smallest test that performs those steps and asserts the EXPECTED behaviour. Use three marked parts: `// Arrange`, `// Act`, `// Assert`.
4. Write one such test for each `AC-` id in the report, at the lowest level that shows the bug: unit before integration before end to end.
5. Run the project's test command.
6. Confirm each new test FAILS, and that its failure message shows the symptom in the report: not a typo, not a missing import.
7. Confirm the tests that passed before still pass.
8. Call `evidence_add` with kind `reproduction`, a one-line summary, and the real failing output in `data`.
9. Write `tests.md` with the three headings above.
10. Call `loop_advance`.

## 4. You MUST

- Assert what SHOULD happen, so the test passes once the bug is fixed.
- Mention every `AC-` id from the report in `tests.md`.
- Name each test for the behaviour it checks.
- Work out the expected value of every assertion by hand, from the words of the acceptance criterion, and write it as a literal. You MUST NOT run code and copy what it printed.
- For every refusal a criterion names (not allowed, not found, too large, malformed), write a test that the refusal happens AND that nothing stored was changed by the attempt.
- Where a criterion limits who may act, write the test as the caller who may not: a record that belongs to another user, no sign-in, a lower role. Assert the refusal.
- Make every test able to fail: it MUST compare a result with an exact expected value. A check that a value exists, is truthy, has some type, or that no error was thrown, does not count by itself.
- For each boundary in what is being tested (a limit, an empty collection, the first item, the last item), write one test exactly at the boundary and one just past it.
- Make every test give the same result on every run and in any order: it reads no current time or date, uses no random value without a fixed seed, calls no machine other than this one, and relies on no other test having run. Each test creates the data it needs and removes it.
- Put each test file where the tests of the neighbouring code sit, named by their pattern. Put test data beside the test that uses it.
- Keep in each test everything a reader needs to follow it: the input, the action and the expected value are written in the test, not hidden in a shared helper. Share only mechanical set-up.
- Where a rule must hold for every input of a kind (writing then reading gives back the same thing, an order is kept, a total balances) AND the repository already has a library that generates test inputs, write one test of that rule over generated inputs beside the examples. You MUST NOT add such a library without the user's agreement.

## 5. You MUST NOT

- You MUST NOT fix the bug in this phase. Not partly, not "while you are there".
- You MUST NOT write a test that passes now.
- You MUST NOT assert the buggy behaviour.
- You MUST NOT replace the code under test with a stand-in. Stand in only for what lies outside it and cannot run in a test: another machine, a paid service, the clock.
- You MUST NOT skip, disable or weaken any existing test.
- You MUST NOT rename, skip or delete a test after this phase. Where the loop file names a test report, lilcaddie records the names of the tests this phase leaves in `proof/tests.json` and requires each one, by that name, to pass before the run can finish.
- You MUST NOT create, edit or delete anything in a `proof/` folder. lilcaddie writes those records and checks them.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot reproduce the bug. Say exactly what you tried and what you saw.
- The bug only happens in an environment you cannot reach.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/bugs/<slug>/tests.md` exists.
- It has the sections "Reproduction", "Observed failure", "Other tests", and none is empty.
- Every `AC-<number>` id in `bug.md` appears in `tests.md`.
- The project's test command exits with a non-zero code, without timing out.
- At least one evidence record of kind `reproduction` was added in this phase.
- On a return visit (step 1), only step 1 applies: the items above that need failing tests, or work that step 1 told you to skip, do not.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The root-cause phase starts from a test that fails for exactly this bug. The fix phase must make it pass without editing it.
