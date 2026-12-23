# Clubhouse: close the gaps the first audit found — plan audit

## Spec coverage

| Criterion | Tasks                    | Covered?                                                                         |
| --------- | ------------------------ | -------------------------------------------------------------------------------- |
| AC-1      | T-1, T-2, T-3, T-5       | yes                                                                              |
| AC-2      | T-1, T-2, T-3, T-5       | yes                                                                              |
| AC-3      | T-4                      | yes                                                                              |
| AC-4      | T-10                     | yes: the behaviour exists; the tests phase shows it over a socket (D-6)          |
| AC-5      | T-10                     | yes: as AC-4                                                                     |
| AC-6      | T-10                     | yes: as AC-4                                                                     |
| AC-7      | T-10                     | yes: as AC-4                                                                     |
| AC-8      | T-10                     | yes: as AC-4                                                                     |
| AC-9      | T-10                     | yes: as AC-4                                                                     |
| AC-10     | T-10                     | yes: as AC-4                                                                     |
| AC-11     | T-6, T-7, T-8, T-9, T-11 | yes                                                                              |
| AC-12     | T-12                     | yes: the reordering of the test is test work, done in the tests phase (D-2, D-6) |

## Architecture conformance

All tasks conform:

- T-1 to T-5 are the `styles.scss` component and D-1.
- T-6 to T-8 are the three script components and D-3 and D-4.
- T-9 is the `turbo.json` component and D-5.
- T-10 to T-12 are the two README components.

Every new file in a `Files:` line has a line under "File placement" at the same path, naming the file it copies: `packages/core/scripts/made_records.mjs` and `packages/core/scripts/send_fresh_records.mjs` copy `record_examples.mjs`.

## Findings

| ID  | Severity | Where                                                         | Problem                                                                                                                                                            | Recommendation                                                                                                                                                    |
| --- | -------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | `plan.md` T-6; `architecture.md` Components                   | T-6 moves `recordOf` as it is. The architecture says the moved `recordOf` takes the run's id as an argument, defaulting to the old one. The task does not say so.  | The worker on U-2 follows the architecture: the run's id is an argument with the old value as its default. Note it in the brief.                                  |
| F-2 | Minor    | `plan.md` T-10, T-11, T-12; `spec.md` AC-4 to AC-10, AC-12    | These criteria are met by behaviour that exists. Their only build tasks are sentences in two READMEs, so nothing in the build phase could fail them.               | Accepted by D-6. The tests phase writes the tests over a socket and the reordered viewer test, and tests.md says they pass when written.                          |
| F-3 | Minor    | `architecture.md` Components, "a test of the page's measures" | Whether jsdom gives a stylesheet's values to `getComputedStyle` is an unknown carried from the investigation. The page's measure may not be testable in the suite. | The tests phase tries it first. If jsdom cannot see the stylesheet, it says so in tests.md, and the count in Chrome at verification is the check of AC-1 to AC-3. |

## Verdict

pass: every criterion has a task, every new file is placed, and the three findings are Minor.
