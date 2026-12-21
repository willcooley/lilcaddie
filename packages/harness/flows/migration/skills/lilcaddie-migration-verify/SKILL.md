---
name: lilcaddie-migration-verify
description: 'Use when a lilcaddie migration run is in its verification phase: proving a built migration works as a user would meet it, with screenshots and integration tests.'
---

# Verification of parity

Prove that nothing a user or a caller relies on has changed, and that the change is complete.

Follow every step in order. A gate checks the result as written, and the later
phases rely on exactly what this one leaves, so a MUST or a MUST NOT here has
no exception. Where one seems wrong for the case in front of you, stop and say
so; do not work around it.

## 1. Read first

1. Call `loop_status`. Confirm the phase is `verify`. If it is not, STOP: you are using the wrong skill.
2. Read `docs/migrations/<slug>/scope.md` and `docs/migrations/<slug>/review.md`.
3. Know the commands lilcaddie itself runs at this phase's gate. Run the same ones, so you see what the gate will see: the tests, `__INTEGRATION_COMMAND__`; the screenshots, `__VISUAL_COMMAND__`. An empty command is not run.

## 2. Write

Exactly one file: `docs/migrations/<slug>/verification.md`. Screenshots in `docs/migrations/<slug>/screenshots/` if the migration has a user interface. One output, `verify_verdict`. And at least one evidence record of kind `verification`.

Use exactly these headings, in this order:

```markdown
# <Migration name> — verification

## Functional checks

| Behaviour | What I did                                   | Before             | After              | Evidence | Same? |
| --------- | -------------------------------------------- | ------------------ | ------------------ | -------- | ----- |
| B-1       | Requested /orders/export as a signed-in user | orders.csv, 3 rows | orders.csv, 3 rows | #12      | yes   |

## Visual checks

- `screenshots/orders-after.png` — the orders page, unchanged.

## Integration tests

The command run, its exit code, and the counts of passed and failed.

## Leftovers

Searched for `from 'moment'` in `src/`: none found. `moment` removed from the dependency list.
```

## 3. Steps

1. Run the program for real.
2. For EACH `B-` id, perform its trigger and observe the response yourself. Compare it with what the scope says the code did before. Write one row.
3. Record what you see as you go, before you write its row, and keep the number lilcaddie answers with. Where a command shows it, call `evidence_observe` with kind `verification`, so that lilcaddie runs the command itself; where you saw it by hand, call `evidence_add` with kind `verification`, a one-line summary, and what you observed in `data`. In the "Evidence" column name what shows the row holds: that record (`#12`), a screenshot (`screenshots/<name>.png`) or a test file by its path. One record may serve several rows when it shows each of them.
4. Run the project's integration test command. Read the output.
5. If the `has_ui` output is `true`: capture a screenshot of each affected screen into the `screenshots/` folder, as `.png` files, and LOOK AT each. If `false`, write "No user interface."
6. If `has_ui` is `true`: use the `lilcaddie-visual-review` skill on the screens you captured. It says which widths and states to capture, what to check in each picture, and how to record the result so the pictures show on the page of the run in `lilcaddie view`. Under "Visual checks", write each finding it gives beside the screenshot it was found in.
7. For EACH condition under "Done means" in the scope, run the command or the search that decides it. Record the command and its result under "Leftovers".
8. Search the whole repository for any remaining use of the old thing: imports, configuration, documentation, the dependency list. Record what you searched for and what you found.
9. Where the project uses rule packs (`.lilcaddie/standards/profile.json` is there): run `lilcaddie standards check` and read each line. The gate runs the same checks. One that needs the running service needs it running now. Treat a rule that fails as you treat a criterion that fails.
10. Call `output_set` with key `verify_verdict`: `pass` only if every row under "Functional checks" passed (in a parity check: behaved as it did before) and the integration tests passed; otherwise `fail`.
11. Call `loop_advance`.

## 4. You MUST

- Observe every result yourself, in this phase.
- Write "fail" in the Result column for anything that did not behave as the behaviour says.
- Say exactly what you could not verify, and why, under the relevant heading.
- When a behaviour states a speed, a size or a limit, measure it with the input size it names: at least five runs, reporting the middle value, the lowest and the highest. Where it compares with how things were before, run the old code and the new code in turn on the same machine in the same sitting. One run is not a measurement.

## 5. You MUST NOT

- You MUST NOT write "pass" for anything you did not observe.
- You MUST NOT name evidence that does not show the row it stands in. The gate checks that it is there; only you can see that it is the right one.
- You MUST NOT write "it should work" or any other prediction in place of an observation.
- You MUST NOT change any code or test in this phase. A failure is fixed in the `migrate` phase.
- You MUST NOT save a screenshot you have not looked at.
- You MUST NOT reuse a screenshot from before the latest change.
- You MUST NOT update a baseline or snapshot image to make a visual difference pass. If the difference is intended, STOP and ask the user.
- You MUST NOT declare this phase finished. Only `loop_advance` decides that.
- You MUST NOT do the work of a later phase. Finish this one and advance.
- You MUST NOT change the wording of a gate, a loop file, or anything under `.lilcaddie/`.
- You MUST NOT approve, reject or abort a run. Those belong to a human.

## 6. STOP and ask the user when

- You cannot run the migration: no browser, no credentials, no data, no server.
- A behaviour fails. Record it as "fail", set `verify_verdict` to `fail`, and call `loop_advance` each time it refuses, until the run returns to the `migrate` phase.

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

- `docs/migrations/<slug>/verification.md` exists.
- It has the sections "Functional checks", "Visual checks", "Integration tests", "Leftovers", and none is empty.
- Every `B-<number>` id in `scope.md` has a row under "Functional checks", with the id in its first cell, "yes" under "Same?", and under "Evidence" an evidence record of this phase, a screenshot or a test file that is there. A gate reads each row: one that says anything else holds this phase, whatever `verify_verdict` says. Complete a row that left something out; a criterion that does not hold sends the work back.
- The project's integration test command exits with code 0, without timing out.
- If `has_ui` is `true`: at least one real screenshot exists in `docs/migrations/<slug>/screenshots/`: a real image, at least 200 by 200 pixels, that is not one flat colour. lilcaddie opens each one. Where the loop file names a command that takes the screenshots, only the ones that command writes count.
- At least one evidence record of kind `verification` was added in this phase.
- Where the project uses rule packs: every rule the work owes passes its check, run by lilcaddie, or a person set it aside.
- The `verify_verdict` output is `pass`. With `fail`, this phase does not pass: after it fails three times, the run returns to the `migrate` phase, which is the intended outcome.

Then call `loop_advance`. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call `loop_status` and use that phase's skill.

## Handoff

The final audit reads `verification.md` as the evidence for each behaviour to preserve.
