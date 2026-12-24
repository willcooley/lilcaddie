# Clubhouse in the viewer's look — audit

## Traceability

"look" is `viewer_look.test.ts`, "scheme" is `colour_scheme.test.ts` and "running text" is `running_text.test.ts`, in `apps/clubhouse-web/src/app/`; "shared" is `packages/harness/src/clubhouse_look.test.ts`. `tests.md` names each test under its criterion. "Verified by" is the row of that criterion under "Functional checks" in `verification.md`, with any other place named.

| Criterion | Tasks                                    | Tests                                                                                | Verified by                                                             | Met? |
| --------- | ---------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ---- |
| AC-1      | T-1 to T-6, T-19                         | look; shared                                                                         | row AC-1: eight pages, dark                                             | yes  |
| AC-2      | T-1 to T-6, T-19                         | look; shared                                                                         | row AC-2: eight pages, light                                            | yes  |
| AC-3      | T-19                                     | look                                                                                 | row AC-3                                                                | yes  |
| AC-4      | T-20, T-52                               | look: a time, a column heading, a hint, the name of a fact, a count                  | row AC-4                                                                | yes  |
| AC-5      | T-21                                     | look                                                                                 | row AC-5: table, menu, dialog measured; cards by eye                    | yes  |
| AC-6      | T-21                                     | look                                                                                 | row AC-6                                                                | yes  |
| AC-7      | T-22, T-35                               | look                                                                                 | row AC-7: two buttons measured, two by eye                              | yes  |
| AC-8      | T-23                                     | look                                                                                 | row AC-8                                                                | yes  |
| AC-9      | T-16, T-17, T-18, T-24, T-39, T-40, T-41 | look: all six states; shared                                                         | row AC-9: completed, failed, waiting; the other three by tests only     | yes  |
| AC-10     | T-25                                     | look                                                                                 | row AC-10: the dialog measured, revoking by eye                         | yes  |
| AC-11     | T-26                                     | look; running text                                                                   | row AC-11                                                               | yes  |
| AC-12     | T-27, T-38, T-53 to T-57, T-61           | look                                                                                 | row AC-12                                                               | yes  |
| AC-13     | T-26, T-50, T-62                         | look                                                                                 | row AC-13                                                               | yes  |
| AC-14     | T-21, T-22, T-51                         | look                                                                                 | row AC-14                                                               | yes  |
| AC-15     | T-13, T-32, T-36, T-37                   | look                                                                                 | row AC-15, by eye                                                       | yes  |
| AC-16     | T-14, T-32, T-36, T-37                   | look                                                                                 | row AC-16; `accessibility.md`, "Names and structure"                    | yes  |
| AC-17     | T-2, T-7                                 | scheme; shared                                                                       | row AC-17                                                               | yes  |
| AC-18     | T-8                                      | scheme                                                                               | row AC-18                                                               | yes  |
| AC-19     | T-9, T-33                                | scheme                                                                               | row AC-19                                                               | yes  |
| AC-20     | T-10, T-49                               | scheme; shared                                                                       | row AC-20: the first paint included                                     | yes  |
| AC-21     | T-11                                     | scheme; shared                                                                       | row AC-21                                                               | yes  |
| AC-22     | T-12                                     | scheme; shared                                                                       | row AC-22                                                               | yes  |
| AC-23     | T-17, T-18, T-34, T-42                   | the page's other tests; `projects_page.test.ts`; `pages.test.ts`                     | row AC-23: 18 states against the page as it was                         | yes  |
| AC-24     | T-34, T-42, T-43, T-44                   | the page's other tests; `meaning_files.test.ts`; `trust.test.ts`                     | row AC-24; `accessibility.md`, "Keyboard"                               | yes  |
| AC-25     | T-28                                     | look                                                                                 | row AC-25; `accessibility.md`, "Keyboard"                               | yes  |
| AC-26     | T-29                                     | shared; look                                                                         | row AC-26; `accessibility.md`, "What neither of the passes above shows" | yes  |
| AC-27     | T-30                                     | look; running text                                                                   | row AC-27; `accessibility.md`, the same place                           | yes  |
| AC-28     | T-4, T-15                                | no automated test; the scripted check in Chrome that `tests.md`, "End to end", names | row AC-28: every request listed                                         | yes  |
| AC-29     | T-31                                     | look                                                                                 | row AC-29                                                               | yes  |

**AC-28's "yes".** No test in the suite holds it: jsdom loads no fonts, and the repository has no browser test runner. A script in Chrome listed the requests. In the run `clubhouse-button-heights` the owner was asked how to record a criterion held only by such a check, and chose to count it (its `audit.md`, "AC-7's yes"). This row follows that choice; the owner was not asked again.

AC-23 asks for the same controls as before, and AC-19 for a new one. The scheme control is that one, and nothing else was added.

## Deviations

Built differently from the plan or the architecture:

- **D-6, `architecture.md`:** it says no script in `index.html` sets the scheme. One does, with the policy's nonce, before the first paint: the review saw the wrong scheme for a moment, and D-6 names this as the way out. Recorded as decision `d_mxwqgub436dbcb` (R-23).
- **The name of a test, `architecture.md`, "Data flow" 1:** it says `theme_css.test.ts`. The test is `packages/harness/src/clubhouse_look.test.ts`, because the page is built where the shared package is not (R-16).
- **Components, `architecture.md`:** T-43 and T-44 correct two tests in `packages/core` that this branch had broken or that fail on Linux. No component covers them. `docs/ENGINEERING.md`, `turbo.json`, `tsconfig.build.json` and `src/testing/` are not named there either.
- **The height of buttons, `impact.md:32`:** it says 32 pixels. They stay 40, as an earlier run settled (R-16).
- **T-45, `plan.md`:** it gives the address of lucide's licence as `/LICENSE-lucide.txt`. The file is in `dist`, and so in the image, but the server gives out only scripts, styles and `/media`, so nobody can open it there. The specification leaves the server as it is (R-22).
- **SEC-3, `plan.md`:** it says the finding would be named in `.gitleaksignore`. Nothing was suppressed: the test cache the finding was in was emptied. It can come back when the page's tests run again.
- **`apps/cli/src/guide.test.ts`:** changed outside every unit. Semgrep refused the pattern it built, which came with `develop`, and the security gate could not pass. It compares whole words now.
- **The dialog, `remove_dialog.ts`:** T-62 put a container around the title's words. A space between title and text was added after it, by hand, when two existing tests showed that they were read as one word.
- **AC-7 and AC-10:** AC-7 names "the confirming button of a dialog" as accent. The one dialog there is removes something, so its button is danger, as AC-10 asks (F-7 of the plan's audit).

Findings of the review:

- First visit: R-1 to R-13 (Critical and Important) are fixed, by T-45 to T-57 and by tests. R-14, R-15 and R-17 are fixed by T-58 to T-60. R-16 is fixed in `tests.md` and otherwise listed above.
- Second visit: R-18 is fixed by T-61; R-19, R-21 and R-24 by tests; R-20 in `tests.md`. R-22 and R-23 are listed above. R-25 (a section's frame is rounded by 10 pixels where the viewer has 8) and R-26 ("none received" and the loading lines are in ink) are left, for the reasons `review.md` gives.
- Third and fourth visits: none.

Findings of the other checks:

- Security: SEC-1 to SEC-3, false positives, all gone, nothing suppressed.
- Accessibility: A11Y-1 and A11Y-2, Low, open and older than this change. A11Y-3 to A11Y-5, false positives with their reasons.
- Visual review: V-1 to V-3, minor, open. V-1 is the one to know of: running text is 13.125 pixels on a wide window, under the 16 the review asks, because the viewer's is and AC-11 asks for the viewer's. It would be important without that criterion.

Not run, and not claimed:

- The container image was not built with this change.
- The latest `develop` is not merged into this branch. Three tests of `packages/core` stay red in the pull request's Linux checks until it is, and CodeQL also failed there; neither was looked at again in this run.
- `pnpm verify` exited 0 before this document was written: 34 of 34 tasks. Its tests came from the cache of the full run in the run-tests phase, as no source had changed.

## Verdict

pass: every criterion has a task, a test (for AC-28 a scripted check in Chrome) and an observation in a real browser, and no Critical or Important finding of the review is open.
