---
name: lilcaddie-bug-verify
description: 'Use when a lilcaddie bug run is in its verification phase: proving a built bug works as a user would meet it, with screenshots and integration tests.'
---

# Visual and functional verification

Prove the bug is gone as the person who reported it would meet it.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `verify`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/bugs/<slug>/bug.md` and `docs/bugs/<slug>/review.md`.
3. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__INTEGRATION_COMMAND__`; the screenshots, `__VISUAL_COMMAND__`. An empty command is not run.

## 2. Write

Exactly one file: `docs/bugs/<slug>/verification.md`. Screenshots in `docs/bugs/<slug>/screenshots/` if the fix has a user interface. One output, `verify_verdict`. And at least one evidence record of kind `verification`.

Use exactly these headings, in this order:

```markdown
# <Bug name> — verification

## Functional checks

| Criterion | What I did                                   | What happened                   | Evidence                             | Result |
| --------- | -------------------------------------------- | ------------------------------- | ------------------------------------ | ------ |
| AC-1      | Requested /orders/export as a signed-in user | Received orders.csv with 3 rows | #12, `screenshots/export-button.png` | pass   |

## Visual checks

- `screenshots/export-button.png` — the Export button, enabled, in the orders toolbar.
- `screenshots/export-empty.png` — the empty state.

## Integration tests

The command run, its exit code, and the counts of passed and failed.
```

## 3. Steps

1. Follow the "Steps to reproduce" in the report, exactly, against the fixed code.
2. Confirm the symptom is gone. For EACH `AC-` id, observe the expected behaviour yourself and write one row.
3. Record what you see as you go, before you write its row, and keep the number lilcaddie answers with. Where a command shows it, call `evidence_observe` with kind `verification`, so that lilcaddie runs the command itself; where you saw it by hand, call `evidence_add` with kind `verification`, a one-line summary, and what you observed in `data`. In the "Evidence" column name what shows the row holds: that record (`#12`), a screenshot (`screenshots/<name>.png`) or a test file by its path. One record may serve several rows when it shows each of them.
4. Try the neighbouring cases: the same action with other inputs, and each place listed under "Where else" in `root-cause.md`.
5. Run the project's integration test command. Read the output.
6. If the `has_ui` output is `true`: capture a screenshot of the corrected behaviour into the `screenshots/` folder, as a `.png` file, and LOOK AT it.
7. If `has_ui` is `true`: use the `lilcaddie-visual-review` skill on the screens you captured. It says which widths and states to capture, what to check in each picture, and how to record the result so the pictures show on the page of the run in `lilcaddie view`. Under "Visual checks", write each finding it gives beside the screenshot it was found in.
8. List each screenshot under "Visual checks". If `has_ui` is `false`, write "No user interface."
9. Where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check` and read each line. The gate runs the same checks. One that needs the running service needs it running now. Treat a rule that fails as you treat a criterion that fails.
10. Call `output_set` with key `verify_verdict`: `pass` only if every row under "Functional checks" passed (in a parity check: behaved as it did before) and the integration tests passed; otherwise `fail`.
11. Call `loop_advance`.

## 4. You MUST

- Observe every result yourself, in this phase.
- Write "fail" in the Result column for anything that did not behave as the criterion says.
- Say exactly what you could not verify, and why, under the relevant heading.
- When a criterion states a speed, a size or a limit, measure it with the input size it names: at least five runs, reporting the middle value, the lowest and the highest. Where it compares with how things were before, run the old code and the new code in turn on the same machine in the same sitting. One run is not a measurement.

## 5. You MUST NOT

- You MUST NOT write "pass" for anything you did not observe.
- You MUST NOT name evidence that does not show the row it stands in. The gate checks that it is there; only you can see that it is the right one.
- You MUST NOT write "it should work" or any other prediction in place of an observation.
- You MUST NOT change any code or test in this phase. A failure is fixed in the `fix` phase.
- You MUST NOT save a screenshot you have not looked at.
- You MUST NOT reuse a screenshot from before the latest change.
- You MUST NOT update a baseline or snapshot image to make a visual difference pass. If the difference is intended, STOP and ask the user.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot run the fix: no browser, no credentials, no data, no server.
- A criterion fails. Record it as "fail", set `verify_verdict` to `fail`, and call `loop_advance` each time it refuses, until the run returns to the `fix` phase.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/bugs/<slug>/verification.md` exists.
- It has the sections "Functional checks", "Visual checks", "Integration tests", and none is empty.
- Every `AC-<number>` id in `bug.md` has a row under "Functional checks", with the id in its first cell, "pass" under "Result", and under "Evidence" an evidence record of this phase, a screenshot or a test file that is there. A gate reads each row: one that says anything else holds this phase, whatever `verify_verdict` says. Complete a row that left something out; a criterion that does not hold sends the work back.
- The project's integration test command exits with code 0, without timing out.
- If `has_ui` is `true`: at least one real screenshot exists in `docs/bugs/<slug>/screenshots/`: a real image, at least 200 by 200 pixels, that is not one flat colour. lilcaddie opens each one. Where the loop file names a command that takes the screenshots, only the ones that command writes count.
- At least one evidence record of kind `verification` was added in this phase.
- The `verify_verdict` output is `pass`. With `fail`, this phase does not pass: after it fails three times, the run returns to the `fix` phase, which is the intended outcome.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The final audit reads `verification.md` as the evidence for each acceptance criterion.
