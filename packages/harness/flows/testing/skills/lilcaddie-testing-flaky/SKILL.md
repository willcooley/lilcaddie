---
name: lilcaddie-testing-flaky
description: 'Use when a lilcaddie testing run is in its flaky diagnosis phase: finding the tests that pass on one run and fail on another, reproducing each, and tracing each to its cause before anything is fixed.'
---

# Flaky tests: diagnosis

Find every test that does not give the same answer on every run, and find out why, before touching any of them. A flaky test is fixed by removing its cause. A fix made before the cause is known is a guess, and the usual guess (run it again, wait longer) hides a real fault in the test or in the application.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `flaky`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/testing/<slug>/survey.md`: the scope, the commands, and "Known trouble".
3. Know what lilcaddie itself does at this phase's gate: it runs the tests, `__TEST_COMMAND__`, 5 times in a row and compares the result of every test across the runs. Run the same command, so you see what the gate will see.

## 2. Write

Exactly one file: `docs/testing/<slug>/flaky.md`. And at least one evidence record of kind `flaky-run`. lilcaddie writes `docs/testing/<slug>/proof/flaky.json` itself: what it saw over its own runs.

Use exactly these headings, in this order:

```markdown
# <Part of the suite> — flaky tests

## Runs

| What was run           | Times | Failed runs |
| ---------------------- | ----- | ----------- |
| `__TEST_COMMAND__`     | 10    | 3           |
| the same, shuffled     | 5     | 4           |
| `orders.test.ts` alone | 20    | 0           |

## Flaky tests

### F-1 `orders › lists the newest order first`

- **Seen:** failed 3 of 10 whole-suite runs; never alone.
- **Reproduce:** run `orders.test.ts` after `import.test.ts`: fails every time.
- **Cause:** shared state. `import.test.ts` leaves two orders in the table; this test assumes it is empty.
- **Kind:** order and shared state.
- **Where the fault is:** the tests (no clean-up in `import.test.ts`, line 88).
- **Fix to make:** each test creates and removes its own rows.

## Failing every time

Tests that failed on every run: broken, not flaky. The exact name of each, and what it reports.

## Not reproduced

Tests under "Known trouble" in the survey that did not fail here, with how many times and in which ways each was run.
```

## 3. Steps

1. Run the whole suite at least 5 times in a row. Note for each run which tests failed. Where the test runner writes a report, compare the reports; do not rely on reading the output.
2. If the runner can change the order of tests, or run them in parallel and in sequence, run each way at least three times. A test that passes only in one order is flaky.
3. Take every test that failed at least once, and every test under "Known trouble" in the survey. Run each one ALONE at least ten times. Then run its file alone.
4. For a test that fails only in company, find the test that spoils it: run it after each half of the tests that ran before it, and halve again, until one remains.
5. Read the test and the code it runs, and find the cause. It is one of these kinds. TIME: it reads the clock, the date or the time zone, or waits a fixed time for work to finish. ORDER AND SHARED STATE: it needs another test to have run, or not to have; they share a variable, a file, a row, a port, a cache. CONCURRENCY: work is started and not waited for, or two things race for one resource. RANDOMNESS: a random value with no fixed seed, or an order that is not promised (a set, a map, a directory listing). OUTSIDE WORLD: the network, another service, the speed of the machine, the locale. LEAKS: a timer, a handle, a listener or a server left open by an earlier test. If it fits none, say what you saw and write "cause not found".
6. Prove the cause: change the condition you blame and show the result follow it. Make the test fail every time (set the clock, fix the order, slow the racing side) or pass every time. Do this in a scratch copy of the test under this run’s folder, or by a setting on the command line; the tests themselves stay as they are.
7. Decide where the fault is: in the test, or in the application. A race in the application that a test happens to expose is a defect in the application, and the test is right.
8. Write each flaky test under "Flaky tests" as `### F-<n> <its exact name in the test report>`, with the six lines of the template.
9. Write "Failing every time" and "Not reproduced". Write "None" plus what you ran if a section has nothing.
10. Call `evidence_add` with kind `flaky-run`, a one-line summary, and in `data` the commands and the real counts of each repeated run.
11. Call `loop_advance`. lilcaddie runs the suite 5 times itself. If it names a test that `flaky.md` does not, that test is flaky too: diagnose it the same way, add it, and advance again.
12. If a test is flaky for a reason a later session would trip over, call `memory_write` with one self-contained sentence naming the test and the cause.

## 4. You MUST

- Name every flaky test exactly as the test report names it, so that lilcaddie can find it.
- Reproduce before you explain. A cause you did not make happen on purpose is a guess: write "cause not proven" beside it.
- Say for each one how often it failed and out of how many runs.
- Say for each one whether the fault is in the test or in the application.
- Take what the code does as the truth: what its body says when you read it, and what happens when you run it. A comment, a README, a document, a commit message, a name or a note from an earlier session tells you what someone intended, required or believed. Read it as a goal or a lead, and confirm it in the code before you rely on it.
- When a comment or a document disagrees with what the code does, the code is what happens. Write the disagreement down in the document this phase writes, naming both places. Do not decide alone which of the two is wrong.

## 5. You MUST NOT

- You MUST NOT change any file outside `docs/testing/<slug>/` in this phase: no test, no source, no configuration. lilcaddie checks this from git when you advance.
- You MUST NOT fix anything here, however small. The fix is the next phase, after the cause is written down.
- You MUST NOT call a test "probably fine" because it passed. Passing ten times shows it did not fail ten times; say that.
- You MUST NOT leave out a test lilcaddie saw change because you could not reproduce it. Name it, and write what you tried.
- You MUST NOT edit `docs/testing/<slug>/proof/flaky.json` or `docs/testing/<slug>/survey.md`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A flaky test’s cause is in the application: a real race, a real leak. Report it. The person decides whether this run goes on with the tests, or stops for the application to be fixed first.
- A test needs something outside this machine to run at all.
- The suite hangs on some runs and you cannot find what hangs.
- The gate says a file outside this run’s folder changed, and it is something the test command itself writes (a report, a coverage folder, a snapshot). Say which file: it belongs in `.gitignore`, and adding it is the person’s decision.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/testing/<slug>/flaky.md` exists with the sections "Runs", "Flaky tests", "Failing every time", "Not reproduced", none of them empty.
- lilcaddie ran the tests 5 times, and `flaky.md` contains the exact name of every test whose result changed between those runs and of every test that failed in all of them.
- At least one evidence record of kind `flaky-run` was added in this phase.
- Nothing outside `docs/testing/` was changed.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase fixes each `F-` item. From there on `flaky.md` and the record lilcaddie made are protected, and every test named in that record must pass on every run, under the same name.
