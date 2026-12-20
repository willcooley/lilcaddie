# Clubhouse with enlarged text, and a test that cannot hang — audit

## Traceability

The tests are in `apps/clubhouse-web/src/app/running_text.test.ts` (the page). The runner's tests are in `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/TimedProgramTest.kt` and `.../record/LilcaddieAndARunningServerTest.kt`. `tests.md` names each test by the criterion it proves. The checks are the rows of the table under "Functional checks" in `verification.md`.

| Criterion | Tasks          | Tests                                                                                                                                                                                                                                                      | Verified by                                                                                                                       | Met? |
| --------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---- |
| AC-1      | T-1, T-3, T-18 | running_text.test.ts, "grows with its label when the text is at 200%, with room above and below it"                                                                                                                                                        | verification.md, functional check AC-1: label inside at all five widths, 82 px, 130 px at 320                                     | yes  |
| AC-2      | T-2, T-18      | running_text.test.ts, "is at least 40 pixels tall at the default text size, as before"                                                                                                                                                                     | verification.md, functional check AC-2: label on one line inside the button at every width                                        | yes  |
| AC-3      | T-4, T-5       | running_text.test.ts, "breaks the name of the site only where a word cannot fit"; "lets the name of the site and "Sign out" go onto two lines rather than squeeze the name"                                                                                | verification.md, functional check AC-3: "Clubhouse" never broken on any screen                                                    | yes  |
| AC-4      | T-4            | running_text.test.ts, "breaks the headings of a checkout's page only where a word cannot fit"                                                                                                                                                              | verification.md, functional check AC-4: at 320 and 200%, no word that fits its line is broken                                     | yes  |
| AC-5      | T-4            | running_text.test.ts, "breaks a run's heading, which holds its id, only where a word cannot fit"                                                                                                                                                           | verification.md, functional check AC-5: each over-wide word broken, every heading ends at 288 of 320                              | yes  |
| AC-6      | T-6, T-10      | running_text.test.ts, "is laid out as cards below a width of 40 times the browser's text size"; "sits on the list of checkouts in a box named for its repository…"                                                                                         | verification.md, functional check AC-6: page scroll width equals the window in all 40 states                                      | yes  |
| AC-7      | T-7, T-9       | running_text.test.ts, "sits on a checkout's page in a box named "Runs" that Tab reaches and that scrolls sideways"                                                                                                                                         | verification.md, functional check AC-7: 1158 px of table scrolls in a 608 px box, page 640 of 640                                 | yes  |
| AC-8      | T-8, T-9, T-10 | the same test                                                                                                                                                                                                                                              | verification.md, functional check AC-8: box reached by Tab, 3 px ring, scrolled 0 to 550 px by the right arrow, page did not move | yes  |
| AC-9      | T-4            | running_text.test.ts, "still lets running text break anywhere, keeping its measure", and the six tests of the 55-character measure                                                                                                                         | verification.md, functional check AC-9: at most 72 characters a line                                                              | yes  |
| AC-10     | T-2            | running_text.test.ts, "is at least 40 pixels tall at the default text size, as before" (checks the floor, not the laid-out height)                                                                                                                         | verification.md, functional check AC-10: **fail**, "Check again" is 42 px, it was 40 px                                           | no   |
| AC-11     | T-11, T-12     | TimedProgramTest.kt, "fails within the limit and 5 seconds when a program hangs with its output open"; LilcaddieAndARunningServerTest.kt                                                                                                                   | verification.md, functional check AC-11: five runs at the real 60 s limit, 60,042 to 60,084 ms                                    | yes  |
| AC-12     | T-13           | TimedProgramTest.kt, "says the program took more than the limit, and what it had printed"                                                                                                                                                                  | verification.md, functional check AC-12: "The script took more than 60 seconds. It printed: started"                              | yes  |
| AC-13     | T-14           | TimedProgramTest.kt, "leaves neither the program nor a process it started running once it took too long"                                                                                                                                                   | verification.md, functional check AC-13: no process left after any of five runs                                                   | yes  |
| AC-14     | T-15, T-16     | TimedProgramTest.kt, "keeps only the first MiB of what a program printed"; "keeps exactly the cap when a program prints exactly that much"; "gives the first MiB of a program that prints far more than any pipe holds, and then ends"                     | verification.md, functional check AC-14: 1,048,576 characters returned in five runs                                               | yes  |
| AC-15     | T-16           | TimedProgramTest.kt, "fails within the limit and 5 seconds when a program prints more than the cap without ending"                                                                                                                                         | verification.md, functional check AC-15: five runs, 60,068 to 60,309 ms, 1 MiB kept, nothing left                                 | yes  |
| AC-16     | T-17           | TimedProgramTest.kt, "gives what a program printed when it ends with 0"; "fails with the exit code and what was printed…"; LilcaddieAndARunningServerTest.kt, "gives the answer lilcaddie gives to a record of each kind lilcaddie makes with a fresh key" | verification.md, functional check AC-16, and "Integration tests"                                                                  | yes  |
| AC-17     | T-18           | running_text.test.ts, "the filled and text buttons": the two tests at 200% ("grow "Sign in"…", "grow "Sign out"…")                                                                                                                                         | verification.md, functional check AC-17: every label inside its button at all five widths                                         | yes  |
| AC-18     | T-18           | running_text.test.ts, "the filled and text buttons": the two tests at the default size ("keep "Sign in" at least 40 pixels tall…", "keep "Sign out"…")                                                                                                     | verification.md, functional check AC-18: **fail**, "Revoke" and "Check again" are 42 px, they were 40 px                          | no   |

**Correct.** I checked each "yes" against what its criterion says. For AC-3, AC-4 and AC-5 the check is at 320 wide with 200% text, as the criteria name. AC-11, AC-13 and AC-15 were timed at the real 60 s limit, not the tests' 2 s.

**Why AC-10 and AC-18 are "no".** Each criterion asks for the height the button had before, 40 px. The tests check only the floor (`min-height` 40px), never the laid-out height, so they pass while the outlined buttons stand at 42 px. Their label's 24 px line, 8 px of padding above and below, and a 1 px border add up to 42 px once the height is `auto`. AC-18 holds for the filled and text buttons ("Sign in", "Sign out", "Make a link code", 40 px), and fails for the two outlined ones.

**Coherent.** The code matches D-1 and D-3 to D-6 in `architecture.md`. It departs from D-2, as listed below.

## Deviations

From the plan and the architecture:

- **D-2's selector.** `architecture.md` (Data flow step 2, D-2) puts the growing height in the `[matButton='outlined']` rule. The code puts it in one `button[matButton]` rule for every button, filled, text and outlined (T-18). A second `button[matButton='outlined']` rule keeps only the disabled label's colour. `architecture.md` no longer describes what was built. Reason: AC-17 and AC-18, added by the owner after the accessibility check found the filled buttons fixed at 40 px (decision d_mxt3eqekbef65b).
- **D-2 and AC-10.** D-2 claims that "the floor in rem keeps 40 px at the default size". It does not for the outlined buttons, which are 42 px (above).
- **The spec grew.** AC-17 and AC-18 were added to `spec.md` by the owner's choice on 2026-12-18, with T-18 in the plan.
- **The plan was revised** after plan-audit findings F-1 to F-3, and passed on its second visit.
- **Plan-audit F-4, Minor, left.** `impact.md` still names a temporary file for the script's output, which D-1 replaced with a reading thread. The document is out of date on that row.
- **Plan-audit F-5, Minor, left.** `ComposeConfig.kt` and `InstallTest.kt` keep the read-then-wait order. They are outside this run, and are recorded as SEC-2 below.
- **Who built U-2.** The coordinating session built U-2 itself, within its own files.
- **The runner's failures.** Beyond the timeout and the exit code the plan names (T-13, T-17), `TimedProgram.kt` fails in three more ways. They are processes still running after the shared deadline, the output still open after it, and reading the output failing. Each names the program.

Review findings (`review.md`):

- R-1, Resolved: the repeated helper block in `running_text.test.ts` became one `opened` helper.
- R-2, Minor, left: below `40em` the table's box still takes focus when laid out as cards. Recorded again as A11Y-1.
- R-3, Minor, left: `end` in `finally` can itself fail where a process outlives the deadline, and its failure then replaces the one already thrown, whose message is lost.
- R-4, Minor, left: the region's name "Runs" repeats the visible heading.
- R-5, Minor, left: a program that ends within its limit but leaves a process holding its output: that process has no living parent, so it is not ended, and the runner fails at the deadline. The script starts none. This is SEC-1.
- R-6, Resolved: a test now fails if the drain past the cap is removed (checked by mutation).
- R-7, Resolved: four tests of the filled and text buttons were added, after AC-17 and AC-18. They check the floor and the padding, not the laid-out height, which is why AC-18's failure on the outlined buttons was not caught.

Security findings (`security.md`, verdict pass):

- SEC-1, Low, CWE-404: a process left holding the output after its parent ended is not ended; the runner fails at the deadline saying the output was still open. Left.
- SEC-2, Low, CWE-835: `ComposeConfig.kt` and `InstallTest.kt` still read and then wait. Outside this run; left for a run of its own.

Accessibility findings (`accessibility.md`, verdict pass):

- A11Y-1, Low: the table's box is a Tab stop even where it does not scroll. Left.
- A11Y-2, Resolved: the filled buttons now grow at 200% (AC-17).
- A11Y-3, Low: "Checkouts" breaks inside the word at 200% and 320 wide, since it is 1 px wider than its line; AC-5 allows it.
- A11Y-4, Low: at 200% and 320 the header has no room above the site's name. Left.

Verification findings (`verification.md`, visual review does not pass):

- V-1, Important: the outlined buttons are 42 px at the default text size; the failure of AC-10 and AC-18. Open.
- V-2, Minor: the same as A11Y-4.
- V-3, Important: at 200% and 320 wide the "Make a link code" button covers the last line of the Repository field's hint, "under". It is not a criterion of this run, and the field was not changed by it. Open.
- V-4, Minor: a checkout's id breaks after a hyphen in its heading at 768 wide with 200% text, where it would fit whole on the next line. That is outside AC-4's width.

## Verdict

fail: AC-10 and AC-18 are not met, because the outlined "Check again" and "Revoke" buttons are 42 px at the default text size where they were 40 px; verification found it and no test checks the laid-out height.
