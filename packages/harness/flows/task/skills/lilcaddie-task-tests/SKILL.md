---
name: lilcaddie-task-tests
description: 'Use when a lilcaddie task run is in its test-writing phase: writing failing tests for the acceptance criteria before the change is made.'
---

# Write the tests

Write the tests before the code, and see them fail. A test written first checks what the spec says; a test written afterwards only checks what the code does.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `tests`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/tasks/<slug>/spec.md` and `docs/tasks/<slug>/plan.md`.
3. Read up to two existing test files near the code you will change, and copy their conventions.
4. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.
5. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__TEST_COMMAND__`. An empty command is not run.

## 2. Write

The test files themselves. No document.

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Do ONLY this step and skip the rest. Read the rows under "Findings" in `docs/tasks/<slug>/review.md`. For each one that says a test is missing, weak or wrong: add or correct that test. On a return visit a test you add may already pass, because the code exists; that is expected, the rule against tests that pass now does not apply, and neither does the gate that needs failing tests. You still MUST NOT weaken, skip, rename or delete an existing test. If no finding concerns the tests, change no test. Answer EVERY `R-` id in `docs/tasks/<slug>/plan.md`: for each Critical or Important finding that needs a change to the code, add one unticked task line in the unit that owns the file, written `- [ ] T-<n> [R-<n>] <what to do> (<files>)`; for any other finding, add one line under "Review of inputs" naming its id and saying how it is dealt with, or why it is left. Change nothing else in the plan. Then call `loop_advance`.
2. For each acceptance criterion, choose the LOWEST level that can prove it: unit, then integration, then end to end.
3. Write the tests. Each test has three parts, in this order, each marked with a comment: `// Arrange`, `// Act`, `// Assert`.
4. For each obligation about behaviour (a length that is refused, a cookie flag, a request that is turned away) that no test covers and the code does not hold yet, write a test, and name the id of the rule in its name or in a comment beside it.
5. Run the project's test command.
6. Confirm the new tests FAIL. Read each failure message.
7. Confirm each new test fails because the behaviour is missing, NOT because of a typo, a missing import or a syntax error. Fix any that fail for the wrong reason.
8. Call `loop_advance`. The gate runs the test command itself.

## 4. You MUST

- Write at least one test for every `AC-` id in `spec.md`, and name the id in the name of the test or in a comment beside it.
- Write more unit tests than integration tests, and more integration tests than end-to-end tests. Move a check down a level whenever the lower level can prove the same thing.
- Put exactly one action in the Act part of each test.
- Name each test for the behaviour it checks, using the spec's words.
- Assert on outcomes a caller can observe: return values, responses, stored state.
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

- You MUST NOT write any of the change in this phase. Not a stub, not "enough to compile".
- You MUST NOT write a test that passes now. A passing test is testing something else.
- You MUST NOT assert on how the code is arranged inside: private functions, call counts of internals, exact log text.
- You MUST NOT replace the code under test with a stand-in. Stand in only for what lies outside it and cannot run in a test: another machine, a paid service, the clock.
- You MUST NOT skip, disable or mark as expected-to-fail any test.
- You MUST NOT weaken or delete an existing test.
- You MUST NOT rename, skip or delete a test after this phase. Where the loop file names a test report, lilcaddie records the name of every failing test in `proof/tests.json` and requires each one, by that name, to pass before the run can finish.
- You MUST NOT create, edit or delete anything in a `proof/` folder. lilcaddie writes those records and checks them.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A criterion cannot be tested at any level. The spec is then not testable: say which criterion.
- The project has no way to run tests.
- If the work turns out to need more than 25 files, or a dependency manifest, a lockfile, a migration, a deployment file, a secret file or a file under `.lilcaddie/` or `.github/`: STOP. Tell the person it has outgrown the task flow. They end this run and start `feature` or `bug`. You MUST NOT split the edit or move it to get past the gate.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- The project's test command exits with a non-zero code, without timing out.
- On a return visit (step 1), only step 1 applies: the items above that need failing tests, or work that step 1 told you to skip, do not.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The `build` phase must make these tests pass WITHOUT editing them: test files are protected there. If a test proves to be wrong, the run comes back to this phase.
