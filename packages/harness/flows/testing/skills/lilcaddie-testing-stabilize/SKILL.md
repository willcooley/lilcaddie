---
name: lilcaddie-testing-stabilize
description: 'Use when a lilcaddie testing run is in its stabilize phase: removing the diagnosed cause of each flaky test so that it gives the same result on every run, without retries, skips or longer waits.'
---

# Flaky tests: the fix

Make every flaky test give the same answer on every run by removing its cause. The suite is only worth running when a failure means something is wrong. lilcaddie judges this phase by running the suite several times itself.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `stabilize`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/testing/<slug>/flaky.md`: each `F-` item, its cause and the fix it names.
3. Know what lilcaddie itself does at this phase's gate: it runs the tests, `__TEST_COMMAND__`, 5 times in a row and compares the result of every test across the runs. Run the same command, so you see what the gate will see.

## 2. Write

Changes to tests and their helpers, and exactly one document: `docs/testing/<slug>/stabilized.md`.

Use exactly these headings, in this order:

```markdown
# <Part of the suite> — flaky tests fixed

## Fixes

- **F-1** `import.test.ts` now removes the orders it creates; `orders.test.ts` creates the two it needs. Failed 0 of 20 whole-suite runs afterwards, 0 of 10 shuffled.
- **F-2** The test passed the clock in (`now: () => FIXED`) instead of reading it. Failed 0 of 20.

## Application changes

Every line changed outside the tests, with why the test could not do without it and why no caller sees a difference. "None." if there are none.

## Left unfixed

An `F-` item whose cause is a defect in the application, or was not found: its id, what was done instead, and what the person has to decide.
```

## 3. Steps

1. Take the `F-` items one at a time. For each, make the fix its diagnosis names, by its kind. TIME: pass the clock in and set it; wait for the condition (the promise, the event, the row), never for a number of milliseconds. ORDER AND SHARED STATE: each test creates what it needs and removes it; nothing is shared that a test can change. CONCURRENCY: wait for everything the test started before it checks and before it ends. RANDOMNESS: fix the seed, or sort before comparing what has no promised order. OUTSIDE WORLD: put a stand-in where the test leaves this machine, and only there. LEAKS: close in the test’s own clean-up everything it opened, on the failing path too.
2. After each fix, run that test alone ten times, then in the company that used to break it. Both must pass every time. If not, the diagnosis was wrong: say so under "Left unfixed" and STOP.
3. For a test listed under "Failing every time": find out whether the test or the application is wrong. If the test, correct it. If the application, see the next step.
4. A test that fails because the APPLICATION is wrong has found a defect. Do not fix the application and do not weaken the test. Keep the test, marked with the test runner’s own "expected to fail" marker (for example `it.fails` in Vitest, `test.failing` in Jest, `xfail` in pytest) and a comment naming its `D-` id, so the suite passes today and the marker complains on the day the defect is fixed. Never use skip for this. List it under "Left unfixed" with a `D-` id, and STOP to tell the person before you advance.
5. When every item is done, run the whole suite 5 times, and in a shuffled order where the runner can. Every run must pass.
6. Write `stabilized.md`: one line for every `F-` id under "Fixes" or under "Left unfixed", with the runs that show it.
7. Call `loop_advance`.

## 4. You MUST

- Remove the cause that was diagnosed. If the fix you want to make does not match the diagnosis, the diagnosis is not finished.
- Keep the name of every test that was recorded as flaky. lilcaddie looks for it by name.
- Answer every `F-` id from `flaky.md` in `stabilized.md`.
- Make every test give the same result on every run and in any order: it reads no current time or date, uses no random value without a fixed seed, calls no machine other than this one, and relies on no other test having run. Each test creates the data it needs and removes it.

## 5. You MUST NOT

- You MUST NOT make a test pass by running it again: no retry setting, no retry loop, no "flaky" marker that reruns it.
- You MUST NOT skip, disable, comment out or delete a test to get a passing run. A test that should go is named in this phase’s document with the reason.
- You MUST NOT make a test pass by waiting longer: no added sleep, no raised time limit, unless you measured that the work itself needs the time and you say so.
- You MUST NOT change what the application does. This run changes tests. The one exception is a seam a test cannot do without: a clock, a random source or an address passed in where it was reached for directly, with the behaviour unchanged for every existing caller. Name each such change in this phase’s document.
- You MUST NOT add or upgrade a dependency, a test library or a tool. If the work needs one, STOP: that is the person’s decision.
- You MUST NOT weaken what a test checks to make it steady: no looser comparison, no removed assertion.
- You MUST NOT edit `flaky.md`, `survey.md` or anything under `docs/testing/<slug>/proof/`. They are protected.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A test is flaky because the application has a race, a leak or another real defect. Report it with what shows it.
- A fix needs a change to the application that an existing caller could notice.
- A fix needs a new dependency or a new tool.
- After its fix a test still fails now and then.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/testing/<slug>/stabilized.md` exists with the sections "Fixes", "Application changes", "Left unfixed", none of them empty, and names every `F-` id in `flaky.md`.
- lilcaddie ran the tests 5 times: no test failed, every test gave the same result in each run, and every test it recorded as flaky or failing passed in all of them under its recorded name.
- `survey.md`, `flaky.md` and the record are unchanged.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

With the suite steady, a failure from here on means a change broke something. The next phase changes the shape of the tests and relies on that.
