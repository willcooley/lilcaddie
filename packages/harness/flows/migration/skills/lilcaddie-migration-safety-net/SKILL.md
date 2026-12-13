---
name: lilcaddie-migration-safety-net
description: 'Use when a lilcaddie migration run is in its safety-net phase: writing tests that pin down what the code does today, before any of it is changed.'
---

# Safety net

Write tests that pin down what the code does TODAY. They are the only thing that will say whether behaviour changed, so they are written, and must pass, before anything is touched.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `safety-net`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/migrations/<slug>/scope.md`, `docs/migrations/<slug>/investigation.md` and `docs/migrations/<slug>/impact.md`.
3. Read the existing tests for the code in scope, and copy their conventions.
4. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__TEST_COMMAND__`. An empty command is not run.

## 2. Write

The test files, and exactly one document: `docs/migrations/<slug>/tests.md`. And at least one evidence record of kind `test-run`.

Use exactly these headings, in this order:

```markdown
# <Migration name> — tests

## Unit

- B-1 `test/orders/export.test.ts` — "returns one row per order"
- B-2 `test/orders/export.test.ts` — "quotes a field that contains a comma"

## Integration

- B-1, B-3 `test/api/orders.test.ts` — "GET /orders/export returns the file"; "refuses when not signed in"

## End to end

None: the integration tests exercise the only path a user takes.

## Already covered

Which behaviours existing tests already pin down, naming the test.
```

## 3. Steps

1. RETURN VISIT. If the `review_verdict` output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written. Do ONLY this step and skip the rest. Read the rows under "Findings" in `docs/migrations/<slug>/review.md`. For each one that says a test is missing, weak or wrong: add or correct that test, and list it in this phase's document. On a return visit a test you add may already pass, because the code exists; that is expected, the rule against tests that pass now does not apply, and neither does the gate that needs failing tests. You still MUST NOT weaken, skip, rename or delete an existing test. If no finding concerns the tests, change no test. Then record the evidence this phase asks for, saying that it is a return visit and what you changed, and call `loop_advance`.
2. For each `B-` id in the scope, find whether an existing test already proves it. List those under "Already covered", naming the test.
3. For each `B-` id that no test proves, write a test at the LOWEST level that can prove it: unit, then integration, then end to end.
4. Write each test in three marked parts: `// Arrange`, `// Act`, `// Assert`. Assert what the code does today, read from running it.
5. Test through interfaces that will still exist after the change. A test bound to code that is about to be replaced will be deleted with it.
6. Run the project's test command.
7. Confirm EVERY test passes, against the unchanged code.
8. Call `evidence_add` with kind `test-run`, a summary giving the counts, and the real output in `data`.
9. Write `tests.md`, listing every test under its level with the `B-` ids it proves.
10. Call `loop_advance`.

## 4. You MUST

- Write more unit tests than integration tests, and more integration tests than end-to-end tests. Move a check down a level whenever the lower level can prove the same thing.
- Put exactly one action in the Act part of each test.
- Pin the failure behaviours as well as the successes.
- Mention every `B-` id from the scope in `tests.md`.
- Make every test able to fail: it MUST compare a result with an exact expected value. A check that a value exists, is truthy, has some type, or that no error was thrown, does not count by itself.
- For each boundary in what is being tested (a limit, an empty collection, the first item, the last item), write one test exactly at the boundary and one just past it.
- Make every test give the same result on every run and in any order: it reads no current time or date, uses no random value without a fixed seed, calls no machine other than this one, and relies on no other test having run. Each test creates the data it needs and removes it.
- Put each test file where the tests of the neighbouring code sit, named by their pattern. Put test data beside the test that uses it.
- Keep in each test everything a reader needs to follow it: the input, the action and the expected value are written in the test, not hidden in a shared helper. Share only mechanical set-up.
- Where a rule must hold for every input of a kind (writing then reading gives back the same thing, an order is kept, a total balances) AND the repository already has a library that generates test inputs, write one test of that rule over generated inputs beside the examples. You MUST NOT add such a library without the user's agreement.

## 5. You MUST NOT

- You MUST NOT change any non-test code in this phase. Not to make it easier to test, not at all.
- You MUST NOT write a test of how you think the code SHOULD behave. Pin what it does. If what it does is a bug, STOP.
- You MUST NOT assert on internals that the change will replace.
- You MUST NOT replace the code under test with a stand-in. Stand in only for what lies outside it and cannot run in a test: another machine, a paid service, the clock.
- You MUST NOT skip, disable or weaken any existing test.
- You MUST NOT rename, skip or delete a test after this phase. Where the loop file names a test report, lilcaddie records the names of the tests this phase leaves in `proof/tests.json` and requires each one, by that name, to pass before the run can finish.
- You MUST NOT create, edit or delete anything in a `proof/` folder. lilcaddie writes those records and checks them.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A test shows the code already misbehaves. That is a bug: say which behaviour, and ask whether to preserve it or fix it first.
- A behaviour in scope cannot be reached by any test.
- The existing suite already fails before you add anything.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/migrations/<slug>/tests.md` exists.
- It has the sections "Unit", "Integration", "End to end", "Already covered", and none is empty.
- Every `B-<number>` id in `scope.md` appears in `tests.md`.
- The project's test command exits with code 0, without timing out.
- At least one evidence record of kind `test-run` was added in this phase.
- On a return visit (step 1), only step 1 applies: the items above that need failing tests, or work that step 1 told you to skip, do not.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The mutation phase checks whether these tests would actually notice the code going wrong.
