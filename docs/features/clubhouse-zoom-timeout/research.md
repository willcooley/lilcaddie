# Clubhouse with enlarged text, and a test that cannot hang — research

## Question

For each of the four gaps, which means already in the repository is the one to use, without a new dependency? Those means are Angular Material's theming API and the browser's own CSS for the page, and the JDK or JUnit for the test.

## Options

- **OPT-1** Use only what the repository already has, through its supported doors. On the page: free the outlined button's height through Material's token override (`mat.button-overrides`, already used once in `styles.scss`) and give it a floor of its own. Have headings and the site's name wrap with `overflow-wrap: break-word` in place of the inherited `anywhere`, and let the header wrap. Switch the table to its card layout by a media query in `em`, which follows the browser's text size, and give each table a box that scrolls on its own. In the test: send the script's output to a file (`ProcessBuilder.Redirect.to`), wait with the limit first (`Process.waitFor(long, TimeUnit)`), then read the file's first 1 MiB.
- **OPT-2** The same page changes as OPT-1. In the test, keep the pipe and read it on a second thread while the test's own thread waits with the limit. On a timeout, kill the script so the reading thread sees the end of the stream.
- **OPT-3** The same page changes as OPT-1. In the test, wrap the existing code in JUnit's preemptive timeout (`assertTimeoutPreemptively`, or `@Timeout` with a separate thread), and leave the read-then-wait order as it is.
- **OPT-4** Override Material's own button classes (`.mat-mdc-outlined-button { height: auto }`) in place of its token, with the rest as OPT-1.

## Comparison

| Option | Weekly downloads                                                               | Stars     | Last release                                   | Licence                                                    | Fits our code?                                                                                                                                                                                                                                                                                                       | Cost of leaving later                               |
| ------ | ------------------------------------------------------------------------------ | --------- | ---------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| OPT-1  | n/a: no new dependency                                                         | n/a       | n/a (Material 22.3.2, JDK 25, already pinned)  | n/a (MIT for Material, GPLv2+CE for the JDK, already used) | Yes. The token override is Material's supported door, and the file already uses it. The JDK documents redirection as the remedy for a pipe that is not read promptly. A file has no buffer to fill, so `waitFor`'s limit always starts at once.                                                                      | None: a few lines of one stylesheet and one helper. |
| OPT-2  | n/a: no new dependency                                                         | n/a       | n/a                                            | n/a                                                        | Yes, but it adds a thread to manage, and a thread that must be shut down on every path. The 1 MiB cap then needs its own reading loop.                                                                                                                                                                               | Low.                                                |
| OPT-3  | n/a: JUnit Jupiter is already in the build, its version managed by Spring Boot | not found | not found; the docs read were "current", 6.1.3 | EPL-2.0 (not confirmed on the pages read)                  | No. JUnit aborts the callback by interrupting its thread. If the thread does not return when interrupted, it "will continue to run in the background", and a read blocked on a pipe does not return when interrupted. So `finally` never kills the script, which breaks AC-13. The test also leaves Spring's thread. | Low.                                                |
| OPT-4  | n/a: no new dependency                                                         | n/a       | n/a                                            | n/a                                                        | No. Material's theming guide strongly discourages overriding component CSS outside the theming APIs. It calls DOM structure and CSS classes private details that may change at any time.                                                                                                                             | Breaks silently on a Material upgrade.              |

What else the pages settle:

- **Headings (V-2).** `overflow-wrap: anywhere` counts its break points when the browser works out an element's narrowest width, so a flex item or a heading can shrink to one letter. `break-word` breaks a word only when the word cannot fit, and does not count those breaks in the narrowest width, so the word keeps its width (MDN). This is what the table cells in `styles.scss` already rely on.
- **Button (V-1).** Material's M3 button styles have an `outlined-container-height` token, 40 px at the page's density 0. The compiled CSS sets `height` from it, with no `min-height`, so freeing the height needs a floor set beside it.
- **Table (V-3).** WCAG 2.2 Reflow (1.4.10) requires no scrolling in two directions at 320 CSS pixels, but lets a data table scroll in two dimensions. Headings and the controls next to the table must still reflow. So a table that scrolls inside its own box meets it, as long as the page does not scroll.
- **Process (SEC-2).** The JDK says that output not read promptly may make the subprocess block, or even deadlock. It points to `ProcessBuilder`'s redirection instead. `Redirect.to(File)` writes the output to a file, and `getInputStream()` then returns a null stream. `waitFor(long, TimeUnit)` returns `false` when the time runs out. `destroyForcibly()` may not end the process at once. Its descendants are only reachable through `descendants()`, which the script, starting none, does not need.

## Recommendation

OPT-1. It uses only doors that Material and the JDK document as supported. It changes one stylesheet and one helper, and it removes SEC-2's cause rather than racing it: with no pipe there is nothing to block, so the limit starts the moment the script starts.

What would change this recommendation:

- If Chrome shows that a media query in `em` does not follow the browser's text size, the card layout cannot be switched that way. Then the scrolling box alone has to carry V-3.
- If writing the output to a file is refused because of where temporary files may go (the server's tests already use the OS's temporary folder elsewhere), OPT-2 is next.

## Sources

- https://developer.mozilla.org/en-US/docs/Web/CSS/overflow-wrap: how `anywhere` and `break-word` differ in an element's narrowest width. Read 2026-12-18.
- https://developer.mozilla.org/en-US/docs/Web/CSS/length: `em` and `rem`, and that absolute lengths do not scale with user settings. The page does not say what `em` means inside a media query. That it is the browser's default size, not the root's CSS size, was **not** found on a page read today, and verification must confirm it. Read 2026-12-18.
- https://raw.githubusercontent.com/angular/components/main/guides/theming.md: components' `overrides` mixins, which check the token names, and the warning against overriding component CSS and classes outside the theming APIs. Read 2026-12-18.
- https://raw.githubusercontent.com/angular/components/main/src/material/button/_m3-button.scss: the `outlined-container-height` token, 40/36/32/28 px by density. Read 2026-12-18.
- https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Process.html: `waitFor(long, TimeUnit)`, the warning about output not read promptly, `destroyForcibly()`, `descendants()`. Read 2026-12-18.
- https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/ProcessBuilder.Redirect.html: `Redirect.to(File)`. Read 2026-12-18.
- https://docs.junit.org/current/api/org.junit.jupiter.api/org/junit/jupiter/api/Assertions.html: `assertTimeoutPreemptively` runs the callback in another thread and interrupts it, and a thread that does not return keeps running in the background. Read 2026-12-18.
- https://docs.junit.org/current/api/org.junit.jupiter.api/org/junit/jupiter/api/Timeout.html: `@Timeout` and its thread mode. Read 2026-12-18.
- https://www.w3.org/WAI/WCAG22/Understanding/reflow.html: 1.4.10 at 320 CSS pixels, and data tables as an exception that may scroll in two dimensions. Read 2026-12-18.

Not found: the JUnit user guide's page on timeouts (it returned 404), and Angular Material's own styling pages, which load their text by script and gave only a title. Their GitHub sources above were read instead. The JDK's and JUnit's licences were not read on a page today.
