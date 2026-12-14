---
name: lilcaddie-testing-scenarios
description: 'Use when a lilcaddie testing run is in its scenarios phase: writing tests from situations that really happen to the software, with the expected result decided before the code is run, to find defects nobody knows about.'
---

# Scenarios: tests that look for what nobody knows

Find defects the developer does not know about. Tests written by the person who wrote the code check what that person thought of. This phase starts from the other end: what really happens to the software, in the hands of real users with real data, and what it promised to do then. Each scenario’s expected result is decided before the code is run, so the test can disagree with the code. A scenario that fails has done its job.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `scenarios`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/testing/<slug>/survey.md` and `docs/testing/<slug>/structure.md`: what is tested, at which level.
3. Read what the software promises: its README and documentation, the comments and types of its public interface, its error messages. These say what SHOULD happen; the code says what does.
4. Know the command lilcaddie itself runs at this phase’s gate: the tests, `__TEST_COMMAND__`. Run the same one, so you see what the gate will see.

## 2. Write

New tests, one document, `docs/testing/<slug>/scenarios.md`, one output, `defects_found`, and at least one evidence record of kind `scenario`.

Use exactly these headings, in this order:

```markdown
# <Part of the suite> — scenarios

## Sources

- `git log --grep=fix -- src/orders`: 14 fixes in a year, 6 of them about dates.
- `README.md`, "Importing orders": promises a file of any size is read.
- The types of `importOrders`: accepts a `string` with no stated limit.

## Scenarios

### SC-1 A shop in Auckland imports orders on the day the clocks go back

- **Why it is likely:** 6 of the last 14 fixes were about dates; no test sets a time zone.
- **Expected, and where that comes from:** every order keeps its local date (README, "Dates are the shop's own").
- **Level and test:** unit, `dates.test.ts`, `"keeps the local date across the end of daylight saving"`.
- **Result:** FAILED as written: the order moves to the day before. Defect D-1.

### SC-2 Two people cancel the same order at the same moment

- **Why it is likely:** …
- **Expected, and where that comes from:** …
- **Level and test:** …
- **Result:** passed. Shown able to fail: with the check in `cancel.ts` line 31 removed, it fails.

## Defects found

- **D-1** (from SC-1) Orders imported in the hour the clocks go back are dated a day early. Seen with `TZ=Pacific/Auckland`, input `2026-04-05T02:30`. The test is kept as expected to fail in `dates.test.ts`.

## Not covered

Situations that are likely and were not tested here, with what each would need.
```

## 3. Steps

1. Gather sources, and list each under "Sources" with what it told you. (a) The history of fixes: `git log` for the code in scope, reading what broke before; faults come back, and come in families. (b) What the software promises: documentation, interface, error messages. (c) An issue tracker or a support log, if you can read one. (d) The data it meets: read the formats it accepts and where the input comes from. (e) `memory_recall` with the subject of the code.
2. Write candidate situations from the sources, each as one sentence about a real person or a real caller doing a real thing: "A user pastes a list copied from a spreadsheet, with a blank last line." Go through these families and take from each whatever applies to this code. REAL DATA: empty, one item, very many; text with accents, emoji, right-to-left script, a byte-order mark, Windows line endings; duplicates; the largest value and one more. TIME: midnight, the end of a month, a leap day, the change to and from daylight saving, two time zones, a clock that goes backwards. SEQUENCES: the same thing done twice; done, undone and done again; steps in an unusual order; a second action before the first has finished. INTERRUPTION: a failure half-way through, then a retry; a file that ends early; a process that is stopped and started. TWO AT ONCE: two callers on the same record. OLD AND NEW: data written by an earlier version; a setting that is missing. REFUSALS: a caller who may not; input that is almost valid.
3. Choose the scenarios most likely to find something: prefer where fixes cluster, where the survey shows few tests, where the code handles input from outside, and where a promise in the documentation has no test. At least five; number them `SC-1`, `SC-2`, … .
4. For each scenario, BEFORE running anything, write "Expected, and where that comes from": the exact result, and the sentence of the documentation, the type, the error message or the earlier fix it follows from. If nothing says what should happen, write "not specified" and ask the person; do not make the code’s present behaviour the expectation.
5. Write each test at the lowest level that can prove it, as Arrange, Act, Assert, with the expected value as a literal. Use real-looking input: the names, sizes and shapes the sources show.
6. Run each new test. If it PASSES: prove it can fail. Break the code in the one place the scenario is about, see the test fail, restore the code, and note the break under "Result". A test that still passes on broken code proves nothing: rewrite it.
7. If it FAILS: read the code and decide which is wrong. If the test is wrong (your expectation had no source, or you misread the source), correct the test and say so. If the application does not do what it promised, that is a defect: number it `D-1`, `D-2`, … under "Defects found" with the smallest input that shows it and what was expected.
8. A test that fails because the APPLICATION is wrong has found a defect. Do not fix the application and do not weaken the test. Keep the test, marked with the test runner’s own "expected to fail" marker (for example `it.fails` in Vitest, `test.failing` in Jest, `xfail` in pytest) and a comment naming its `D-` id, so the suite passes today and the marker complains on the day the defect is fixed. Never use skip for this.
9. Where one rule must hold for every input of a kind and the repository ALREADY has a library that generates test inputs, write that rule as one test over generated inputs, with a fixed seed.
10. Write "Not covered".
11. Call `output_set` with key `defects_found` and the number of `D-` items, 0 if none.
12. Run the whole suite. Call `evidence_add` with kind `scenario`, a one-line summary (how many scenarios, how many defects), and in `data` the real output of the run and of each deliberate break.
13. For each defect, call `memory_write` with one self-contained sentence: what is wrong, the input that shows it, and the test that is waiting for the fix.
14. Call `loop_advance`.

## 4. You MUST

- Decide and write the expected result before the code is run, and name where it comes from.
- Start every scenario from something that happens outside the code: a user, a caller, a file, a clock. Not from a line of the code you want to cover.
- Show for every new test that passes that it fails when the code is broken in the place it is about.
- Report a defect exactly as it was seen, with the smallest input that shows it.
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

## 5. You MUST NOT

- You MUST NOT fix a defect you find. A defect is this phase’s result. Fixing it is another run, which the person starts.
- You MUST NOT change an expectation to match what the code does, unless you can name the source that says the code is right.
- You MUST NOT write a test whose expected value came from running the code.
- You MUST NOT skip a failing scenario test, delete it, or leave it failing. It is corrected, or it is kept as expected to fail with its `D-` id.
- You MUST NOT use real customer data, a production system or a credential. Make input that looks real.
- You MUST NOT change what the application does. This run changes tests. The one exception is a seam a test cannot do without: a clock, a random source or an address passed in where it was reached for directly, with the behaviour unchanged for every existing caller. Name each such change in this phase’s document.
- You MUST NOT replace the code under test with a stand-in. Stand in only for what lies outside it and cannot run in a test: another machine, a paid service, the clock.
- You MUST NOT add or upgrade a dependency, a test library or a tool. If the work needs one, STOP: that is the person’s decision.
- You MUST NOT leave broken code behind. After every deliberate break, restore the file and confirm with `git diff` that only tests and this run’s folder changed.
- You MUST NOT edit the earlier documents or anything under `docs/testing/<slug>/proof/`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- Nothing says what the software should do in a situation that matters: no documentation, no type, no message. Ask the person what is right.
- A defect loses or corrupts stored data, or lets a caller do what they may not. Tell the person at once, before going on.
- The test runner has no way to mark a test as expected to fail. Ask the person how a known defect is to be kept in the suite.
- A scenario can only be tested with a service, an account or a new dependency.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/testing/<slug>/scenarios.md` exists with the sections "Sources", "Scenarios", "Defects found", "Not covered", none of them empty, and at least five numbered `SC-<n>` items.
- The `defects_found` output is set to a number.
- The tests pass when lilcaddie runs them: a test that found a defect is marked as expected to fail, not skipped.
- At least one evidence record of kind `scenario` was added in this phase.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase reviews every test in scope as an adversary, these new ones included. The last phase gives the person each `D-` item, to fix in a run of its own.
