---
name: lilcaddie-security-tests
description: 'Use when a lilcaddie security run is in its regression-test phase: writing a failing test for each security finding before it is fixed.'
---

# Security regression tests

Write a test for each finding that FAILS while the vulnerability is there and passes once it is fixed, so it can never quietly return.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `tests`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/security/<slug>/findings.md`, `docs/security/<slug>/plan.md`.
3. Call `standards_obligations`. Where the project uses rule packs, it lists the rules from published standards and the architecture patterns this work owes, each with the fixed check lilcaddie runs before the work can ship. A rule cannot be skipped or edited, only set aside by a person. Where it says the project has not taken up rule packs, skip the steps that name obligations.
4. Read up to two existing test files near the code you will change, and copy their conventions.
5. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__TEST_COMMAND__`. An empty command is not run.

## 2. Write

The test files themselves, and exactly one document: `docs/security/<slug>/tests.md`. And at least one evidence record of kind `test-run`.

Use exactly these headings, in this order:

```markdown
# <Assessment name> — tests

## Unit

- SEC-1 `test/orders/export.test.ts` — "returns one row per order"
- SEC-2 `test/orders/export.test.ts` — "returns only the header when there are no orders"

## Integration

- SEC-1, SEC-3 `test/api/orders.test.ts` — "GET /orders/export returns the file"; "refuses when not signed in"

## End to end

None: the integration tests exercise the only path a user takes.
```

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Do ONLY this step and skip the rest. Read the rows under "Findings" in `docs/security/<slug>/review.md`. For each one that says a test is missing, weak or wrong: add or correct that test, and list it in this phase's document. On a return visit a test you add may already pass, because the code exists; that is expected, the rule against tests that pass now does not apply, and neither does the gate that needs failing tests. You still MUST NOT weaken, skip, rename or delete an existing test. If no finding concerns the tests, change no test. Answer EVERY `R-` id in `docs/security/<slug>/plan.md`: for each Critical or Important finding that needs a change to the code, add one unticked task line in the unit that owns the file, written `- [ ] T-<n> [R-<n>] <what to do> (<files>)`; for any other finding, add one line under "Review of inputs" naming its id and saying how it is dealt with, or why it is left. Change nothing else in the plan. Then call `loop_advance`.
2. If the `has_findings` output is `false`, there is nothing to fix: call `loop_advance` at once. The gates of this phase do not apply, and say so.
3. For each `SEC-` finding in the plan, write a test that performs the attack: the other user's id, the hostile input, the missing token. Assert that it is REFUSED or made harmless. Use three marked parts: `// Arrange`, `// Act`, `// Assert`.
4. Write each at the lowest level that can show the attack: unit, then integration, then end to end.
5. Run the project's test command.
6. Confirm each new test FAILS, because the vulnerability is still there. Read each failure message.
7. Call `evidence_add` with kind `test-run`, a summary with the counts, and the real output in `data`.
8. Write `tests.md`, listing every test under its level with the `SEC-` ids it proves.
9. Call `loop_advance`.

## 4. You MUST

- Write more unit tests than integration tests, and more integration tests than end-to-end tests. Move a check down a level whenever the lower level can prove the same thing.
- Put exactly one action in the Act part of each test.
- Name each test for the behaviour it checks, using the findings's words.
- Assert on outcomes a caller can observe: return values, responses, stored state.
- Mention every `SEC-` id from the findings in `tests.md`.
- Write "None" plus one sentence of explanation under a level that has no tests.
- Work out the expected value of every assertion by hand, from the words of the finding, and write it as a literal. You MUST NOT run code and copy what it printed.
- For every refusal a finding names (not allowed, not found, too large, malformed), write a test that the refusal happens AND that nothing stored was changed by the attempt.
- Where a finding limits who may act, write the test as the caller who may not: a record that belongs to another user, no sign-in, a lower role. Assert the refusal.
- Make every test able to fail: it MUST compare a result with an exact expected value. A check that a value exists, is truthy, has some type, or that no error was thrown, does not count by itself.
- For each boundary in what is being tested (a limit, an empty collection, the first item, the last item), write one test exactly at the boundary and one just past it.
- Make every test give the same result on every run and in any order: it reads no current time or date, uses no random value without a fixed seed, calls no machine other than this one, and relies on no other test having run. Each test creates the data it needs and removes it.
- Put each test file where the tests of the neighbouring code sit, named by their pattern. Put test data beside the test that uses it.
- Keep in each test everything a reader needs to follow it: the input, the action and the expected value are written in the test, not hidden in a shared helper. Share only mechanical set-up.
- Where a rule must hold for every input of a kind (writing then reading gives back the same thing, an order is kept, a total balances) AND the repository already has a library that generates test inputs, write one test of that rule over generated inputs beside the examples. You MUST NOT add such a library without the user's agreement.

## 5. You MUST NOT

- You MUST NOT write any of the fix in this phase. Not a stub, not "enough to compile".
- You MUST NOT write a test that passes now. A passing test is testing something else.
- You MUST NOT assert on how the code is arranged inside: private functions, call counts of internals, exact log text.
- You MUST NOT replace the code under test with a stand-in. Stand in only for what lies outside it and cannot run in a test: another machine, a paid service, the clock.
- You MUST NOT skip, disable or mark as expected-to-fail any test.
- You MUST NOT weaken or delete an existing test.
- You MUST NOT rename, skip or delete a test after this phase. Where the loop file names a test report, lilcaddie records the name of every failing test in `proof/tests.json` and requires each one, by that name, to pass before the run can finish.
- You MUST NOT create, edit or delete anything in a `proof/` folder. lilcaddie writes those records and checks them.
- You MUST NOT put a real secret, token or credential into a test. Use an obviously fake one.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A finding cannot be tested at any level. The findings is then not testable: say which finding.
- The project has no way to run tests.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/security/<slug>/tests.md` exists.
- It has the sections "Unit", "Integration", "End to end", and none is empty.
- Every `SEC-<number>` id in `findings.md` appears in `tests.md`.
- The project's test command exits with a non-zero code, without timing out.
- At least one evidence record of kind `test-run` was added in this phase.
- On a return visit (step 1), only step 1 applies: the items above that need failing tests, or work that step 1 told you to skip, do not.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The `fix` phase must make these tests pass WITHOUT editing them: test files are protected there. If a test proves to be wrong, the run comes back to this phase.
