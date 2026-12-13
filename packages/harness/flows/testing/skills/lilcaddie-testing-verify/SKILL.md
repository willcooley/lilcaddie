---
name: lilcaddie-testing-verify
description: 'Use when a lilcaddie testing run is in its verification phase: proving that an improved test suite is steady over repeated runs and writing down what it now catches and what it still does not.'
---

# Verification

Show that the suite, as it now stands, can be trusted: it gives the same answer every time, and it notices when the code is wrong. And say plainly what it still does not cover. This page is what the person approves.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `verify`. If it is not, STOP: you are using the wrong skill.
2. Read every document under `docs/testing/<slug>/`.
3. Call `loop_status` for the `defects_found` output as it was recorded.
4. Know what lilcaddie itself does at this phase's gate: it runs the tests, `__TEST_COMMAND__`, 5 times in a row and compares the result of every test across the runs. Run the same command, so you see what the gate will see.

## 2. Write

Exactly one file: `docs/testing/<slug>/verification.md`. One output: `summary`. And at least one evidence record of kind `verification`.

Use exactly these headings, in this order:

```markdown
# <Part of the suite> — verification

## Stability

The suite run 5 times, and shuffled where the runner can: failed runs out of how many. Each test that was flaky, and how many times it has now passed in a row.

## Shape

| Level | Tests before | Tests now | Time before | Time now |
| ----- | ------------ | --------- | ----------- | -------- |

## What the suite now catches

The probes: how many were made, how many were caught at first, how many are caught now. The scenarios added, in a line each.

## Defects for a person

- **D-1** Orders imported in the hour the clocks go back are dated a day early. Test waiting: `dates.test.ts`, `"keeps the local date across the end of daylight saving"`. To fix: `/lilcaddie-bug Orders imported as daylight saving ends are dated a day early`.

## Not done

What is still weak, untested or left as it was, taken from "Left unfixed", "Left as it is" and "Not covered" in the earlier documents.
```

## 3. Steps

1. Run the whole suite 5 times, and in a shuffled order where the runner can. Note the failed runs: there must be none.
2. Write "Stability" from those runs.
3. Count the tests at each level again and fill in "Shape", with the "Inventory" of the survey as the "before".
4. Write "What the suite now catches" from `review.md`, `strengthened.md` and `scenarios.md`.
5. Write "Defects for a person": every `D-` item from `scenarios.md` and `strengthened.md`, each with the test that is waiting for it and the command that starts a run to fix it. Write "None found." if there are none.
6. Write "Not done". Leave nothing out to make the page look better.
7. Call `output_set` with key `summary`: one sentence saying what changed in the suite and how many defects it found.
8. Call `evidence_add` with kind `verification`, a one-line summary, and in `data` the real output of the repeated runs.
9. Call `loop_advance`.

## 4. You MUST

- Take every number from a run or a count made in this phase, or from an earlier document of this run, and say which.
- List every defect, and everything left undone.
- Take what the code does as the truth: what its body says when you read it, and what happens when you run it. A comment, a README, a document, a commit message, a name or a note from an earlier session tells you what someone intended, required or believed. Read it as a goal or a lead, and confirm it in the code before you rely on it.

## 5. You MUST NOT

- You MUST NOT change any file outside `docs/testing/<slug>/` in this phase: no test, no source, no configuration. lilcaddie checks this from git when you advance.
- You MUST NOT fix a test that fails here. A failure sends the run back to the diagnosis of flaky tests, which is where it belongs.
- You MUST NOT describe the suite as complete, or the code as free of defects. Say what was checked.
- You MUST NOT edit the earlier documents or anything under `docs/testing/<slug>/proof/`.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- A test fails or changes its result during the repeated runs. Call `loop_advance` and let the run go back; do not patch it here.
- The gate says a file outside this run’s folder changed, and it is something the test command itself writes (a report, a coverage folder, a snapshot). Say which file: it belongs in `.gitignore`, and adding it is the person’s decision.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/testing/<slug>/verification.md` exists with the sections "Stability", "Shape", "What the suite now catches", "Defects for a person", "Not done", none of them empty.
- lilcaddie ran the tests 5 times: no test failed and every test gave the same result in each run.
- The `summary` output is set, and at least one evidence record of kind `verification` was added in this phase.
- Nothing outside `docs/testing/` was changed, and no test was changed.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The last phase shows this page to a person, who approves the changed suite and decides what happens to each defect.
