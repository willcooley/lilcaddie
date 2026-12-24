# Clubhouse with enlarged text, and a test that cannot hang — tests

## Unit

Return visit for the code review: R-1 is answered by one `opened` helper in `running_text.test.ts`. The four page helpers call it, each keeping its own data, and no test's input or expected value changed. R-6 is answered by the new test under AC-14 below.

Second return visit, for review finding R-7, after the owner added AC-17 and AC-18. `running_text.test.ts` has a new `describe`, "the filled and text buttons", with four tests. Removing `filled-container-height` and `text-container-height` from the page's rule failed all four, and they pass with it:

- AC-17 `apps/clubhouse-web/src/app/running_text.test.ts`: "grow "Sign in", a filled button, with its label when the text is at 200%" (height `auto`, at least 80px, 16px above and below); "grow "Sign out", a text button, with its label when the text is at 200%" (the same).
- AC-18 `apps/clubhouse-web/src/app/running_text.test.ts`: "keep "Sign in" at least 40 pixels tall at the default text size, as before"; "keep "Sign out" at least 40 pixels tall at the default text size, as before" (`auto`, 40px, 8px, 8px).

The page's tests are in `apps/clubhouse-web/src/app/running_text.test.ts`, which already loads the page's one stylesheet into jsdom. jsdom lays nothing out: it computes styles, but it breaks no line and measures no width. So these tests check the styles and the markup that produce each criterion. The criteria about where lines break and how wide the page is are measured in Chrome at verification, as the previous run's line counts were.

- AC-1 `running_text.test.ts` — "grows with its label when the text is at 200%, with room above and below it". The "Check again" button's height is `auto`, at least `80px`, with `16px` above and below the label.
- AC-2, AC-10 `running_text.test.ts` — "is at least 40 pixels tall at the default text size, as before". Height `auto`, at least `40px`, `8px` above and below. Whether the label stays on one line, and the button's laid-out height of 40 px, are measured at verification.
- AC-3 `running_text.test.ts` — "breaks the name of the site only where a word cannot fit" (`overflow-wrap: break-word`); "lets the name of the site and "Sign out" go onto two lines rather than squeeze the name" (`flex-wrap: wrap`).
- AC-4 `running_text.test.ts` — "breaks the headings of a checkout's page only where a word cannot fit" (both headings, `break-word`).
- AC-5 `running_text.test.ts` — "breaks a run's heading, which holds its id, only where a word cannot fit". `break-word` still breaks a word wider than its line; whether the id stays inside the window is measured at verification.
- AC-6 `running_text.test.ts` — "is laid out as cards below a width of 40 times the browser's text size" (the stylesheet's one media query on `.rows` is `(width < 40em)`); "sits on the list of checkouts in a box named for its repository that Tab reaches and that scrolls sideways".
- AC-7, AC-8 `running_text.test.ts` — "sits on a checkout's page in a box named "Runs" that Tab reaches and that scrolls sideways". The box is a `region` named "Runs", with `tabIndex` 0 and `overflow-x: auto`. Its focus ring and scrolling by the arrow keys are checked in the accessibility phase's keyboard pass.
- AC-9 `running_text.test.ts` — "still lets running text break anywhere, keeping its measure". The six existing tests of the 55-character measure and the 16 px mark sentence stay unchanged and must still pass.
- AC-11 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/TimedProgramTest.kt` — "fails within the limit and 5 seconds when a program hangs with its output open". With a 2 s limit, the call ends within 7,000 ms.
- AC-12 `TimedProgramTest.kt` — "says the program took more than the limit, and what it had printed": "The script took more than 2 seconds. It printed: started".
- AC-13 `TimedProgramTest.kt` — "leaves neither the program nor a process it started running once it took too long". The program prints its own id and its child's; after the failure, neither is alive.
- AC-14 `TimedProgramTest.kt` — "keeps only the first MiB of what a program printed" (1 MiB and 1 byte printed, 1 MiB kept); "keeps exactly the cap when a program prints exactly that much" (the boundary).
- AC-14, AC-16 `TimedProgramTest.kt` — "gives the first MiB of a program that prints far more than any pipe holds, and then ends" (8 MiB printed, exit 0, 1 MiB returned). Added on the return visit for review finding R-6: without the reading on past the cap, this program blocks on a full pipe and the call fails at the limit, which was checked by removing the drain and seeing this test fail.
- AC-15 `TimedProgramTest.kt` — "fails within the limit and 5 seconds when a program prints more than the cap without ending". It ends within 7,000 ms, with a message of the heading and exactly 1 MiB.
- AC-16 `TimedProgramTest.kt` — "gives what a program printed when it ends with 0"; "fails with the exit code and what was printed when a program ends with another code" ("The program ended with 3. It printed: broken").

## Integration

- AC-16 `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/record/LilcaddieAndARunningServerTest.kt` — "gives the answer lilcaddie gives to a record of each kind lilcaddie makes with a fresh key". It is unchanged in what it checks; its `sendFreshRecords` now calls `runWithinLimit("The script", …, 60 s, 1 MiB)`, so the real script runs under the bounded runner against a running server.
- AC-11, AC-13 — the same test: its script runs within the 60 s limit as before, and leaves nothing running.

## End to end

None as automated tests. The repository has no browser test runner, and adding one would be a new dependency. So the criteria about real lines and widths, AC-1 to AC-8 and AC-10 as a person sees them, are checked at verification. That check runs Chrome through its DevTools protocol, with the text at 200% set by Chrome's own setting and by the root font size, at 320, 375, 768, 1024 and 1280 pixels. It measures the button's laid-out box against its label's, where each heading breaks, and the page's scroll width against the window's.

The server's tests fail to compile until `runWithinLimit` exists, since Kotlin cannot run a test that calls a function that is not there. That is how this behaviour's absence shows up in Kotlin, not a typo or a missing import: every other server test is unchanged, and it would run once the function exists.
