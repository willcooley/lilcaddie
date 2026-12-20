# Clubhouse buttons at their old height, and a hint shown whole — code review

## Scope

The run's changes in the working tree, none committed, read line by line against `spec.md`, `plan.md` and `architecture.md`:

- `apps/clubhouse-web/src/styles.scss`: the variable `$button-label-line-height` (lines 10-12) and `line-height` in the `button[matButton]` rule (line 92).
- `apps/clubhouse-web/src/app/checkouts_page.ts`: `subscriptSizing="dynamic"` on the Repository field (line 152).
- `apps/clubhouse-web/src/app/running_text.test.ts`: two page helpers, `labelLineOf`, and six tests (lines 457-550).

The review was made by the session that wrote the change. The page's tests were run (135 of 135), and the page was measured in Chrome before and after, as `plan.md` records.

## Findings

| ID  | Severity | Where                                                                                                         | Problem                                                                                                                                                                           | Recommendation                                                                                                                  |
| --- | -------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| R-1 | Minor    | `apps/clubhouse-web/src/app/running_text.test.ts:537-549`; `apps/clubhouse-web/src/app/checkouts_page.ts:152` | No automated test holds AC-7, the 35 px from the Repository field to the button at the default text size. jsdom lays nothing out, so only the measurement in Chrome shows it      | Leave it: the repository has no browser test runner. Measure it again at verification                                           |
| R-2 | Minor    | `apps/clubhouse-web/src/app/running_text.test.ts:542-545`                                                     | The hint's test reads the position of `hint.parentElement`, the element Material wraps a hint in. If Material changes that structure, the test fails while the page still behaves | Leave it: it names no inner class, and the alternative, the form field's own class for dynamic sizing, is as much an inner part |
| R-3 | Minor    | `apps/clubhouse-web/src/styles.scss:92`                                                                       | The rule also changes the label's line in the outlined "Try again" and "Show more" buttons, which no test names                                                                   | They share the one rule and the one label size; measure them at verification under AC-3                                         |

What the passes found, where it was nothing:

- Correctness: AC-1 to AC-5 follow from line 92 with the rule's unchanged least height and padding: 20 + 16 + 2 is 38 px, under 40. AC-6 and AC-8 follow from line 152: the hint is in the flow, and the problem line and the button follow it in the form. AC-7 and AC-9 hold as measured.
- Edges: no input is read. A label of two lines at 200% grows the button (114 px measured for "Check again" at 320).
- Failure paths, cost, what is exposed: no operation that can fail, no loop, no read, no export is added.
- Repetition: the token and the input are Material's own; the value has one named definition. The two new page helpers call the shared `opened`, each with its own data.
- Placement: no new file.
- Strength of the tests: each of the six was seen to fail before the change, on `24px`, `48px` and `absolute`. Removing line 92 fails five; removing the attribute fails the sixth.
- Comments: the one new comment says why the line height is set, which the code cannot. No comment or document describes the changed code wrongly.
- Fit: the code is D-1 to D-3 of the architecture. D-4 needed no rule, as `plan.md` records.

## Verdict

approve: no Critical or Important finding; the three findings are Minor and are answered at verification.
