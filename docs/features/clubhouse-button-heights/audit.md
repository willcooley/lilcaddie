# Clubhouse buttons at their old height, and a hint shown whole — audit

## Traceability

The tests are in `apps/clubhouse-web/src/app/running_text.test.ts`, and `tests.md` names each by the criterion it proves. They read computed styles in jsdom, which lays nothing out, so `tests.md` also names, under "End to end", a scripted measurement in Chrome for each criterion. The checks are the rows under "Functional checks" in `verification.md`.

| Criterion | Tasks | Tests                                                                                                                                                                                                    | Verified by                                                                                                      | Met? |
| --------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---- |
| AC-1      | T-1   | "is 20 pixels for "Check again", an outlined button, at the default text size"                                                                                                                           | verification.md, functional check AC-1: 40 px at all five widths                                                 | yes  |
| AC-2      | T-1   | "is 20 pixels for "Revoke", an outlined button, at the default text size"                                                                                                                                | verification.md, functional check AC-2: 40 px at all five widths                                                 | yes  |
| AC-3      | T-1   | "is 20 pixels for "Sign in", a filled button, at the default text size"; "is 20 pixels for "Sign out", a text button, at the default text size"; the four existing tests of the least height and padding | verification.md, functional check AC-3: every other button 40 px, "Try again" and "Show more" among them         | yes  |
| AC-4      | T-1   | "is 40 pixels for "Check again" when the text is at 200%, under its least height of 80 with the room around it"; the three existing tests at 200%                                                        | verification.md, functional check AC-4: every label inside its button                                            | yes  |
| AC-5      | T-1   | The four tests of the 20 px line, which with the 40 px least height hold a one-line label's height, not the number of lines; tests.md, "End to end": each label's lines counted in Chrome                | verification.md, functional check AC-5: one line each                                                            | yes  |
| AC-6      | T-3   | "is laid out in the flow of the form, so what follows starts below its last line"                                                                                                                        | verification.md, functional check AC-6: the hint ends above the button at every width, three lines at 320        | yes  |
| AC-7      | T-2   | No automated test. tests.md, "End to end": the distance measured in Chrome by script, before and after the change in one sitting, and again at verification                                              | verification.md, functional check AC-7: 35 px at every width, as before                                          | yes  |
| AC-8      | T-3   | "is laid out in the flow of the form, so what follows starts below its last line"                                                                                                                        | verification.md, functional check AC-8: hint above the problem line, problem line above the button, in ten cases | yes  |
| AC-9      | T-3   | The existing "is laid out as cards below a width of 40 times the browser's text size" and the tests of the tables' boxes, unchanged and passing; tests.md, "End to end": scroll width measured in Chrome | verification.md, functional check AC-9: scroll width equals the window's in all 40 states                        | yes  |

**Correct.** Each check is at the text size and widths its criterion names. AC-1 to AC-3 were measured as laid-out heights, which the last run's tests did not do. AC-6 was measured at 320 wide with 200% text, where the last run found the fault.

**Coherent.** The code is D-1 to D-3 of `architecture.md`: the token under one named variable, in the one rule for every button, and dynamic sizing on the Repository field alone. D-4 needed no rule, since the distance did not change.

**AC-7's "yes".** No test in the suite holds it: jsdom cannot lay a page out, and the repository has no browser test runner. The owner was asked in chat on 2026-12-18 how to record it and chose to count the scripted Chrome measurement that `tests.md` names. AC-5 and AC-9 rest on the same kind of measurement, with tests that hold only part of what each says.

## Deviations

- **AC-7 has no automated test** (review R-1, Minor). Recorded as met on the measurement, by the owner's choice above. If Material's field changes, nothing in the suite will notice the distance move.
- **AC-5 and AC-9 are held by tests only in part**, as the table says. What shows them is the measurement in Chrome.
- **AC-8 was reworded after the spec phase, keeping its id** (plan-audit F-3, Minor). The Repository field has no error of its own; a refusal is a separate line. The spec's assumptions say so. At verification that line was a stand-in put in by the script, not a real refusal from the server.
- **T-2 changed nothing** (plan-audit F-1, Minor). It was ticked on two measurements, 35 px before and after, written in `plan.md`.
- **"Try again" and "Show more" are covered by the rule and named by no test** (plan-audit F-2, review R-3, Minor). Both were measured at verification: 40 px at the default size, labels inside at 200%. "Show more" was shown by altering the server's answer in Chrome to say a next page exists, since it appears only past 100 rows.
- **The hint's test reads Material's wrapping element** (review R-2, Minor). Left as it is; it names no inner class.
- **The coordinating session built both units itself**, where the build skill asks for one worker per unit. Recorded as a decision (d_mxtao1s0f11851): each unit is one line.
- **The suite at verification was replayed from Turbo's cache**; only the page's 135 tests ran fresh in that phase. The whole suite ran after the last change to the code, in the test phase: the page and the server fresh, the other packages from cache.
- **Trivy ended twice on its own time limit** before a third run exited 0 with no finding (`security.md`).
- **The light theme was not photographed**, and the visual rules about colour, loading and empty states were not rechecked, since the change sets none of them (`verification.md`).

No Critical or Important finding was raised by the plan audit, the review, the security review or the accessibility check.

## Verdict

pass: every criterion has its task, its check at verification and the test `tests.md` names for it, AC-7's being a scripted measurement by the owner's choice, and no Critical or Important finding is open.
