---
name: lilcaddie-testing-structure
description: 'Use when a lilcaddie testing run is in its structure phase: moving each check to the lowest level of the testing pyramid that can prove it and rewriting tests as Arrange, Act, Assert, without losing anything the suite catches.'
---

# Structure: the pyramid, and Arrange, Act, Assert

Give the suite the shape that keeps it fast and readable: many small tests that say exactly what broke, fewer that check the parts are connected, and a handful that run the whole program. And give each test one shape, so a reader can see in a glance what is set up, what is done, and what is expected. Nothing the suite catches today may be lost on the way.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `structure`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/testing/<slug>/survey.md`, above all "Inventory" and "Shape today".
3. Read every test file in scope before changing any. Know what each test proves.
4. Know the command lilcaddie itself runs at this phase’s gate: the tests, `__TEST_COMMAND__`. Run the same one, so you see what the gate will see.

## 2. Write

Changes to tests and their helpers, one document, `docs/testing/<slug>/structure.md`, and at least one evidence record of kind `structure`.

Use exactly these headings, in this order:

```markdown
# <Part of the suite> — structure

## Pyramid as found

The "Inventory" table from the survey, and each thing wrong with it: a check made at a higher level that a lower one can prove, the same check made at two levels, a seam between two parts that no test crosses.

## Changes

- **S-1** (pyramid) Eleven end-to-end tests of order validation became unit tests of `validateOrder` in `validate.test.ts`. One end-to-end test stays: a refused order shows its message.
- **S-2** (AAA) `"creates and cancels an order"` did two things. It is now `"creates an order"` and `"cancels an open order"`.
- **S-3** (AAA) The expected total in `totals.test.ts` was computed with the same formula as the code. It is now the literal `42.50`, worked out by hand.

## Removed or merged

| Test | What it proved | Where that is proved now |
| ---- | -------------- | ------------------------ |

## Pyramid now

The same table, counted again after the changes, with the time each level takes.

## Left as it is

What breaks a rule below and was not changed, with the reason: for example an end-to-end test that is the only proof the program starts.
```

## 3. Steps

1. Copy the "Inventory" table under "Pyramid as found". Then go through the integration and end-to-end tests in scope one by one and ask of each: what does it prove, and what is the lowest level that can prove the same? List every one whose answer is a lower level than it has.
2. Look for the opposite fault too: two parts each tested alone, with a stand-in for the other on both sides, and no test in which the real two meet. List each such seam.
3. PYRAMID. For each listed check: write it at the lower level first, and see it pass. Then prove it catches what the old test caught: break the code the way the old test would notice, see the NEW test fail, and put the code back. Only then remove the check from the higher level, or the whole test if nothing else was in it. Add one integration test for each seam you listed.
4. AAA. Go through every test in scope against the rules under "You MUST". Rewrite each test that breaks one: split a test with two actions; replace a computed expected value with a literal; move back into the test the input and the expected value that a helper or a shared set-up hides; replace a check that cannot fail with one that compares exact values; remove branches and loops.
5. Before you change a test, write down one small change to the code that makes it fail. After you change it, that same change must still make it fail. Check this for real on every test you move down a level and on every test you split; put the code back each time.
6. Number each change `S-1`, `S-2`, … under "Changes", marked (pyramid) or (AAA), one line each. Changes of the same kind to tests of the same code are one item.
7. Fill in "Removed or merged": one row for every test that no longer exists under its old name, with where what it proved is proved now.
8. Count again and fill in "Pyramid now" in the form of the "Inventory" table.
9. Write "Left as it is". If the tests in scope already follow every rule, write "Nothing to change" under "Changes" with what you checked, and change nothing.
10. Run the whole suite. Call `evidence_add` with kind `structure`, a one-line summary, and in `data` the counts before and after and, for each test moved or split, the change to the code that was shown to fail it.
11. Call `loop_advance`.

## 4. You MUST

- A unit test runs one unit with nothing outside the process: no file, no network, no database, no clock. An integration test runs several real parts together or one part against something real: a database, the file system, another process. An end-to-end test runs the whole program the way a user or a caller reaches it.
- Write more unit tests than integration tests, and more integration tests than end-to-end tests. Move a check down a level whenever the lower level can prove the same thing.
- Keep at the higher level only what that level alone can prove: that the parts are connected, that a real database accepts the query, that the program starts and one whole journey works.
- Arrange, Act, Assert, in that order and once each: the set-up, then ONE action on the code under test, then the checks of what that action did. A test with two actions is two tests.
- Name each test for the behaviour it proves and the situation it proves it in ("refuses an order with no lines"), not for the function it calls.
- No branch and no loop inside a test. A test that decides what to check can decide to check nothing.
- Write every expected value as a literal worked out by hand from what the code is meant to do. You MUST NOT compute it with the code under test, with a copy of its formula, or by pasting what a run printed.
- Check what the action returned or changed. A check that a stand-in was called is allowed only where the call IS the behaviour: a message sent, a payment requested.
- Make every test able to fail: it MUST compare a result with an exact expected value. A check that a value exists, is truthy, has some type, or that no error was thrown, does not count by itself.
- For each boundary in what is being tested (a limit, an empty collection, the first item, the last item), write one test exactly at the boundary and one just past it.
- Make every test give the same result on every run and in any order: it reads no current time or date, uses no random value without a fixed seed, calls no machine other than this one, and relies on no other test having run. Each test creates the data it needs and removes it.
- Put each test file where the tests of the neighbouring code sit, named by their pattern. Put test data beside the test that uses it.
- Keep in each test everything a reader needs to follow it: the input, the action and the expected value are written in the test, not hidden in a shared helper. Share only mechanical set-up.
- Where a rule must hold for every input of a kind (writing then reading gives back the same thing, an order is kept, a total balances) AND the repository already has a library that generates test inputs, write one test of that rule over generated inputs beside the examples. You MUST NOT add such a library without the user's agreement.
- Account under "Removed or merged" for every test that is gone.

## 5. You MUST NOT

- You MUST NOT change what the application does. This run changes tests. The one exception is a seam a test cannot do without: a clock, a random source or an address passed in where it was reached for directly, with the behaviour unchanged for every existing caller. Name each such change in this phase’s document.
- You MUST NOT replace the code under test with a stand-in. Stand in only for what lies outside it and cannot run in a test: another machine, a paid service, the clock.
- You MUST NOT make a test pass by running it again: no retry setting, no retry loop, no "flaky" marker that reruns it.
- You MUST NOT skip, disable, comment out or delete a test to get a passing run. A test that should go is named in this phase’s document with the reason.
- You MUST NOT make a test pass by waiting longer: no added sleep, no raised time limit, unless you measured that the work itself needs the time and you say so.
- You MUST NOT add or upgrade a dependency, a test library or a tool. If the work needs one, STOP: that is the person’s decision.
- You MUST NOT remove a check from a higher level before the lower-level test that replaces it has been seen to fail on broken code.
- You MUST NOT leave broken code behind. After every deliberate break, restore the file and confirm with `git diff` that only tests changed.
- You MUST NOT rewrite a test only to make it look different. A test that already follows the rules stays as it is.
- You MUST NOT edit `survey.md`, `flaky.md`, `stabilized.md` or anything under `docs/testing/<slug>/proof/`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A check can only move down a level if the application is restructured to let a unit be run alone. Say which, and what it would take: that is another run.
- A rewritten test fails and the old one passed: either the old test proved nothing or the application is wrong. Say which test.
- Following a rule would mean deleting a test with nothing to replace it.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/testing/<slug>/structure.md` exists with the sections "Pyramid as found", "Changes", "Removed or merged", "Pyramid now", "Left as it is", none of them empty.
- The tests pass when lilcaddie runs them.
- At least one evidence record of kind `structure` was added in this phase.
- The earlier documents and the record are unchanged.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase adds tests the suite never had. It places each at the lowest level that can prove it and writes it as Arrange, Act, Assert, by the same rules.
