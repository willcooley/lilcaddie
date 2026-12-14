---
name: lilcaddie-testing-strengthen
description: 'Use when a lilcaddie testing run is in its strengthen phase: closing each hole an adversarial review found in the tests, and proving each is closed by repeating the break that got through.'
---

# Strengthen

Close each hole the review found, and prove it is closed the same way it was found: by making the break again and watching a test fail this time.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `strengthen`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/testing/<slug>/review.md`: every row under "Probes" marked as survived, and every `W-` finding.
3. Know the command lilcaddie itself runs at this phase’s gate: the tests, `__TEST_COMMAND__`. Run the same one, so you see what the gate will see.

## 2. Write

New and corrected tests, one document, `docs/testing/<slug>/strengthened.md`, and at least one evidence record of kind `probe`.

Use exactly these headings, in this order:

```markdown
# <Part of the suite> — strengthened

## Answers

- **W-1** Added `"ships free at exactly the limit"` and `"charges shipping one cent under the limit"` in `totals.test.ts`. P-2 repeated: now caught by the first.
- **W-2** Added `"reports a file that cannot be read"`. P-3 repeated: caught.
- **W-3** `"saves the order"` now reads the order back and compares it whole.

## Left as it is

- **W-4** Renaming left for the team: the names are used in a dashboard. (Minor.)
```

## 3. Steps

1. Take the findings in order: Critical, then Important, then Minor.
2. For each one, write the test it asks for, or correct the test it names, at the lowest level that can prove it, as Arrange, Act, Assert, with the expected value worked out by hand from what the code is meant to do.
3. Run the new test: it must pass on the code as it is. If it FAILS, the hole was hiding a defect in the application: do not fix the application; keep the test as expected to fail, give the defect the next free `D-` id, add it to your answer, and raise the `defects_found` output by one with `output_set`.
4. For a finding that came from a probe: make that same break again, run the test, and see it fail. Restore the code and confirm with `git diff`. If the test still passes on the broken code, it does not close the hole: write it again.
5. Write one line for every `W-` id under "Answers", or under "Left as it is" with the reason. Every Critical and Important finding MUST be under "Answers".
6. Run the whole suite. Call `evidence_add` with kind `probe`, a one-line summary, and in `data` the real output of each repeated probe.
7. Call `loop_advance`.

## 4. You MUST

- Answer every `W-` id from `review.md` in `strengthened.md`.
- Repeat the probe behind each finding that has one, and see it caught.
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

- You MUST NOT leave a Critical or Important finding under "Left as it is".
- You MUST NOT fix a defect in the application that a new test uncovers.
- You MUST NOT change what the application does. This run changes tests. The one exception is a seam a test cannot do without: a clock, a random source or an address passed in where it was reached for directly, with the behaviour unchanged for every existing caller. Name each such change in this phase’s document.
- You MUST NOT replace the code under test with a stand-in. Stand in only for what lies outside it and cannot run in a test: another machine, a paid service, the clock.
- You MUST NOT make a test pass by running it again: no retry setting, no retry loop, no "flaky" marker that reruns it.
- You MUST NOT skip, disable, comment out or delete a test to get a passing run. A test that should go is named in this phase’s document with the reason.
- You MUST NOT make a test pass by waiting longer: no added sleep, no raised time limit, unless you measured that the work itself needs the time and you say so.
- You MUST NOT add or upgrade a dependency, a test library or a tool. If the work needs one, STOP: that is the person’s decision.
- You MUST NOT leave broken code behind. After every repeated probe, restore the file and confirm with `git diff`.
- You MUST NOT edit `review.md`, the other earlier documents or anything under `docs/testing/<slug>/proof/`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A finding cannot be closed without changing what the application does or how it is built.
- A finding is wrong: the probe was caught after all, or the test it calls weak is not. Say which and why; the person decides.
- A new test uncovers a defect that loses or corrupts stored data, or lets a caller do what they may not.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/testing/<slug>/strengthened.md` exists with the sections "Answers", "Left as it is", neither of them empty, and names every `W-` id in `review.md`.
- The tests pass when lilcaddie runs them.
- At least one evidence record of kind `probe` was added in this phase.
- The earlier documents and the record are unchanged.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The next phase changes nothing. lilcaddie runs the finished suite several times, and you write down what it is now worth.
