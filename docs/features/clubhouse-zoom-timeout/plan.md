# Clubhouse with enlarged text, and a test that cannot hang — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. The button (AC-1, AC-2, AC-10), the headings and the site's name (AC-3 to AC-5), the tables (AC-6 to AC-8) and the measure (AC-9) are all in `styles.scss`, with the tables' boxes in `checkout_page.ts` and `checkouts_page.ts`. The test's bounded wait (AC-11 to AC-16) is in `LilcaddieAndARunningServerTest.kt`, with its shared runner under `testing/`. No conflicts.
- spec.md against impact.md: every risk is covered. The button's floor is T-2. The width a long id keeps under `break-word` is covered by AC-5 and AC-6 and checked in verification. The `em` query is T-6, backed by the scrolling box of T-7. The box's name, role and focus are T-9 and T-10. The measure is AC-9, held by T-4's scope. Everything after the limit shares one 5 s deadline (T-12), what is kept of the output is capped (T-15), and the rest is drained (T-16). A slow but healthy script is covered by the unchanged 60 s limit. The suite's time is covered by T-11's limit being an argument. No conflicts.
- research.md against investigation.md: The page changes common to OPT-1 and OPT-2 use `mat.button-overrides`, which `styles.scss` already uses. The runner uses the JDK's `Process.waitFor`, `destroyForcibly` and `descendants`, with a thread from Kotlin's standard library. All are already in the build. The architecture takes OPT-2's reading thread over OPT-1's file, because a file does not bound what a runaway program writes. No conflicts.
- Names: the same words are used throughout, as the spec's: "Check again", heading, site's name, runs table, the script, the time limit. "Its own area" in the spec is the table's box here. No conflicts.
- plan-audit.md, first visit: F-1 is answered by T-12, now one shared 5 s deadline for everything after the limit, so the worst case is the limit plus 5 s. F-2 is answered by T-16, the draining, split out of T-15. F-3 is answered by T-13: the caller names the program ("The script"), so AC-12's words are kept.
- review.md, first visit. R-1 (Important) is a test change, made in the tests phase's return visit: `running_text.test.ts` has one `opened` helper that the four page helpers call. No code task. R-6 (Important) is a test change too: `TimedProgramTest.kt` has a test of a program printing 8 MiB and ending, which fails when the drain is removed, as was checked. No code task. R-2, R-3, R-4 and R-5 (Minor) are left as the review notes them: an extra Tab stop where the table is cards, a failure in `finally` that may replace an earlier one, a region's name copied from its heading, and a process holding the output after its parent ended. None breaks a criterion, and the audit carries them.
- accessibility.md, first visit: A11Y-2 (High) is answered by T-18, after the owner added AC-17 and AC-18 to the spec. A11Y-1 and A11Y-3 (Low) are left as noted there.
- review.md, third visit: R-7 (Important) is a test change, made in the tests phase's second return visit. Four tests in `running_text.test.ts` hold the filled "Sign in" and the text button "Sign out" to the growing height at 200% text and to 40 px at the default size. No code task: T-18 already made the change.
- Unknowns carried forward: whether Chrome's text size setting moves an `em` media query, and whether "Checkouts" fits at 56 px in 256 px. Both are measured in verification; the plan does not depend on either, because T-7's box holds AC-6 and AC-7 even if T-6 does not switch.
- `LilcaddieAndARunningServerTest.kt` will call the runner. Changing it is test code, so it is written in the tests phase, not here.

## Approach

All three units share no file, and they can be built at the same time. U-1 is the page's stylesheet: the button, the headings, the header, the tables' layout and the style of a table's own box. U-2 puts each table of the page into that box, in the two templates. Its class name and its role are fixed by the architecture, so it does not wait for U-1. U-3 is the runner of a program with a time limit, which the running-server test of lilcaddie's records will call, under the server's shared test helpers. The order inside each unit runs from the change a user meets first to the detail.

## Work units

### U-1 Page styles at 200%

Files: `apps/clubhouse-web/src/styles.scss`
Depends on: none

- [x] T-1 [AC-1] Free the outlined buttons' height by setting `outlined-container-height` through `mat.button-overrides`, in the existing `[matButton='outlined']` rule (`apps/clubhouse-web/src/styles.scss`)
- [x] T-2 [AC-2] [AC-10] Give outlined buttons a minimum height of 2.5rem, 40 px at the default text size (`apps/clubhouse-web/src/styles.scss`)
- [x] T-3 [AC-1] Give an outlined button's label room above and below inside its outline (`apps/clubhouse-web/src/styles.scss`)
- [x] T-4 [AC-3] [AC-4] [AC-5] [AC-9] Wrap headings and the site's name with `overflow-wrap: break-word`, leaving running text as it is (`apps/clubhouse-web/src/styles.scss`)
- [x] T-5 [AC-3] Let the header wrap, so the site's name and "Sign out" stack rather than squeeze the name (`apps/clubhouse-web/src/styles.scss`)
- [x] T-6 [AC-6] Switch the tables to their card layout by a media query in `em`, at the width that is now 640 px (`apps/clubhouse-web/src/styles.scss`)
- [x] T-7 [AC-7] Style a table's own box so that it scrolls sideways within the page's width (`apps/clubhouse-web/src/styles.scss`)
- [x] T-8 [AC-8] Show a focus ring on a table's own box when it has keyboard focus (`apps/clubhouse-web/src/styles.scss`)
- [x] T-18 [AC-17] [AC-18] Give every button on the page, filled and text as well as outlined, the growing height and floor the outlined button has, in one rule (`apps/clubhouse-web/src/styles.scss`)

### U-2 Each table in its own box

Files: `apps/clubhouse-web/src/app/checkout_page.ts`, `apps/clubhouse-web/src/app/checkouts_page.ts`
Depends on: none

- [x] T-9 [AC-7] [AC-8] Put the runs table inside a named region that keyboard focus can reach (`apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-10 [AC-6] [AC-8] Put the checkouts table inside a named region that keyboard focus can reach (`apps/clubhouse-web/src/app/checkouts_page.ts`)

### U-3 A program run within a time limit

Files: `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/TimedProgram.kt`
Depends on: none

- [x] T-11 [AC-11] Add `runWithinLimit`, which starts a program, reads its output on a second thread, and waits for it on the caller's thread with the limit it is given (`apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/TimedProgram.kt`)
- [x] T-12 [AC-11] Bound everything after the limit, ending the processes, waiting for them and waiting for the reading thread, by one shared deadline of 5 seconds (`apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/TimedProgram.kt`)
- [x] T-13 [AC-12] Fail, when the limit passes, saying that the program, by the name its caller gives it, took more than the limit's seconds, followed by what it had printed (`apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/TimedProgram.kt`)
- [x] T-14 [AC-13] End the program with every process it started, on every path, waiting within the shared deadline for them to be gone (`apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/TimedProgram.kt`)
- [x] T-15 [AC-14] Keep at most the given number of bytes of what it printed (`apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/TimedProgram.kt`)
- [x] T-16 [AC-15] Read on past the kept bytes, discarding them, to the end of the output, so a program printing more is never blocked by a full pipe (`apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/TimedProgram.kt`)
- [x] T-17 [AC-16] Fail with the exit code and what was printed when the program ends with a code other than 0, and give what it printed when it ends with 0 (`apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/TimedProgram.kt`)
