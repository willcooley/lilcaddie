# Clubhouse with enlarged text, and a test that cannot hang — verification

## Functional checks

**The page.** It ran as built in this worktree (`apps/clubhouse-web/dist`, with the rule for every button). This worktree's server jar served it on `http://localhost:8095`, against a scratch PostgreSQL 18.7 with throwaway keys. It had one checkout of the repository `customer-order-history-and-invoices`, linked through lilcaddie's own `linkCheckout`, with three runs.

**How it was measured.** Headless Chrome, driven over the DevTools protocol, opened each screen: sign in, the list of checkouts, a checkout's page, and a run's page. It did so at 320, 375, 768, 1024 and 1280 wide, at the default text size and at 200%. The text size was Chrome's own (`Page.setFontSizes`, 16 px and 32 px), the way a reader sets it in Chrome's settings. Each measure was read from the page's layout.

**The runner.** It was called outside Gradle, with the running-server test's own limit and cap (60 s, 1 MiB), from this worktree's compiled test classes. Each case ran five times, and each run was timed from the call to its return. Every program was marked, so that any of its processes still alive afterwards could be found.

| Criterion | What I did                                                                                                                                        | What happened                                                                                                                                                                                                                                                        | Result |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-1      | Opened a run's page with 200% text at each of the five widths, and compared the box of the "Check again" label with the button's box              | The label is inside the button at every width. The button is 82 px tall, or 130 px at 320 wide, where the label takes two lines                                                                                                                                      | pass   |
| AC-2      | The same at the default text size                                                                                                                 | The label is on one line inside the button at every width                                                                                                                                                                                                            | pass   |
| AC-3      | Opened every screen with 200% text at 320 wide, and measured each word of the site's name for the lines it takes                                  | "Clubhouse" is never broken across lines, on any screen at any width                                                                                                                                                                                                 | pass   |
| AC-4      | The same for every `h1` and `h2`. Each word broken across lines was measured again set whole, to see whether it fits its line                     | No word that fits its line is broken. The only broken words are wider than their line: "Checkouts" (257 px in 256), the repository's name (716 in 256), the checkout's id (685 in 256) and the run's id (461 in 256)                                                 | pass   |
| AC-5      | The same headings, checking where each one ends                                                                                                   | Each of those words is broken, and every heading ends inside the window (its right edge at 288 of 320)                                                                                                                                                               | pass   |
| AC-6      | Compared the page's scroll width with the window's on every screen, at every width, with 200% text (and at the default size)                      | Equal in all 40 states, from 320 of 320 to 1280 of 1280                                                                                                                                                                                                              | pass   |
| AC-7      | On a checkout's page at 640 wide, gave the first run's link a made-up 122-character id in this tab only, so that the table was wider than its box | The box scrolls (1158 px of table in 608 px of box), and the page stays 640 of 640                                                                                                                                                                                   | pass   |
| AC-8      | Reached the "Runs" box with Tab alone, then pressed the right arrow 25 times                                                                      | Focus is on the box, named "Runs", with its 3 px ring. It scrolled from 0 to 550 px, as far as it goes, so the last column's header is inside the box, and the page did not move (`scrollX` 0)                                                                       | pass   |
| AC-9      | On every screen, at every width and both text sizes, counted the characters on each line of running text, spaces included                         | At most 72, on the line "A link code lets one checkout link itself to this server. It works once,"                                                                                                                                                                   | pass   |
| AC-10     | Opened a run's page at the default text size at each width, and measured "Check again"                                                            | 42 px tall at every width. Before this change it was 40 px, Material's fixed height. Its label's line is the body's 24 px; with 8 px of padding above and below and its 1 px border, that makes 42, and the 40 px least height does not hold it down                 | fail   |
| AC-11     | Ran a script that prints "started", starts a child of its own, and then hangs with its output open, five times                                    | Each run failed and returned in 60,042 to 60,084 ms (middle 60,053), within the 65 s allowed                                                                                                                                                                         | pass   |
| AC-12     | The same runs, reading each failure's message                                                                                                     | Each says "The script took more than 60 seconds. It printed: started"                                                                                                                                                                                                | pass   |
| AC-13     | The same runs, looking afterwards for any process of the script or of its child                                                                   | None was left, after any of the five runs                                                                                                                                                                                                                            | pass   |
| AC-14     | Ran a script that prints 3 MiB and ends with 0, five times                                                                                        | Each returned exactly 1,048,576 characters, the first 1 MiB, in 83 to 106 ms (middle 84), with no process left                                                                                                                                                       | pass   |
| AC-15     | Ran a script that prints 2 MiB and then hangs, five times                                                                                         | Each run failed and returned in 60,068 to 60,309 ms (middle 60,081), within the 65 s allowed. Each failure message held exactly the first 1 MiB of what was printed (1,048,626 characters: the 50 of the message's opening, then 1,048,576), and no process was left | pass   |
| AC-16     | Ran the running-server test itself, in the whole suite: the script, a running server, and lilcaddie's own answer for each kind of record          | Its one test, "gives the answer lilcaddie gives to a record of each kind lilcaddie makes with a fresh key", passed when run again on its own (`node scripts/gradle.mjs test --rerun`, 8.8 s), as it did in the whole suite                                           | pass   |
| AC-17     | Measured every button on every screen with 200% text at the five widths, comparing each label's box with its button's                             | Every label is inside its button. "Sign in" and "Sign out" are 80 px. "Make a link code" is 128 px at 320 wide (two lines) and 80 px elsewhere. "Revoke" is 82 px, and "Check again" 82 px, or 130 px at 320                                                         | pass   |
| AC-18     | The same at the default text size                                                                                                                 | "Sign in", "Sign out" and "Make a link code" are 40 px, as before. "Revoke" and "Check again", the outlined buttons, are 42 px, for the reason given at AC-10                                                                                                        | fail   |

**Failure cases.**

- The hanging script and the flooding script are the two failure cases of the runner; AC-11, AC-13 and AC-15 above.
- The text field and its refusal are not changed by this run.

**Not verified here.** Page zoom, the empty and error states, and the keyboard pass over every control were checked in this run's accessibility phase, after the same build (`accessibility.md`). They were not done again here.

**What fails.** AC-10 and AC-18 fail by 2 px on the outlined buttons. The cause is in the code, not in a test. The buttons' labels take the body's line height (24 px), not Material's label line height (1.25rem, 20 px). The outlined button also adds a 1 px border above and below, and once its height is `auto` these add up past the 40 px least height. Giving the buttons Material's label line height is the fix to try; whether it brings both back to 40 px, with every label still inside at 200%, is for the build phase to measure. Apart from the criteria, the visual review found the Repository field's hint covered by the "Make a link code" button at 200% text and 320 wide (V-3, below).

## Visual checks

Every picture is in `screenshots/`. Each was taken after the latest change, in the dark scheme. I looked at each one.

- `screenshots/sign-in-text100-320.png`, `-768.png`, `-1280.png` — sign in at the default size. One heading, the key field and "Sign in".
- `screenshots/sign-in-text200-320.png`, `-768.png`, `-1280.png` — the same at 200% text. "Sign in" holds its label (80 px).
- `screenshots/checkouts-text100-320.png`, `-768.png`, `-1280.png` — the list of checkouts: the table as cards at 320 and as a table above, in its box.
- `screenshots/checkouts-text200-320.png`, `-768.png`, `-1280.png` — the same at 200% text. At 320, "Checkouts" breaks as "Checkout" and "s", since it is 1 px wider than its line (AC-5's case), and "Make a link code" takes two lines inside its 128 px button. The hint under the Repository field loses its last word behind that button (V-3). At 768, below `40em` with this text size, the table is shown as cards.
- `screenshots/checkout-text100-320.png`, `-768.png`, `-1280.png` — a checkout's page: the runs in their box, "Revoke".
- `screenshots/checkout-text200-320.png`, `-768.png`, `-1280.png` — the same at 200% text. The checkout's id breaks inside the heading at 320 and 768, at a hyphen or where it no longer fits.
- `screenshots/run-text100-320.png`, `-768.png`, `-1280.png` — a run's page: the mark, "Check again" on one line.
- `screenshots/run-text200-320.png`, `-768.png`, `-1280.png` — the same at 200% text. "Check again" takes two lines at 320 inside its 130 px button.

Visual review, by the rules of the `lilcaddie-visual-review` skill. It does not pass: V-1 and V-3 are Important, so those two visual checks fail.

- **V-1, Important.** `run-text100-*` and `checkout-text100-*`: the outlined buttons, "Check again" and "Revoke". R3: each is 42 px tall, where every filled button is 40 px and both were 40 px before this change. This is the failure of AC-10 and AC-18.
- **V-2, Minor.** `checkouts-text200-320`, the site's name. R6: there is no space above it; the header's content (152 px) outgrows the header's least height (128 px). This is accessibility finding A11Y-4.
- **V-3, Important.** `checkouts-text200-320`, the hint under the Repository field, "The name to list the checkout under". R5: at 200% text and 320 wide the hint takes three lines (2410 to 2506 px down the page), but the field keeps room for one. The "Make a link code" button starts at 2474 px, so it covers the third line, the word "under". At 375 wide the hint takes two lines and ends where the button starts. The fix is to give the hint room for every line it takes, not one line only. The field and its hint were not changed by this run.
- **V-4, Minor.** `checkout-text200-768`, the heading "Checkout R-0WAmjFQ0T4-a_nnhCJBA". R9: the id breaks after a hyphen inside it, though it would fit whole on the next line. This is the browser's ordinary line break at a hyphen, outside AC-4's width of 320.

Not checked:

- R8, nothing moving after it appears: no capture was taken while loading.
- R31, reduced motion: the browser tool cannot turn it on.
- The light scheme was checked by axe in the accessibility phase, not photographed here.

The wide table (AC-7, AC-8) was measured, not photographed. A capture beyond the window showed the box without its scroll, so that picture was not kept.

## Integration tests

`pnpm run test --force` from the repository root, so Turbo replayed nothing (0 of 17 tasks from its cache). It exited 0 after 6 min 50 s, with 17 of 17 tasks successful.

| Package           | Passed    | Failed | Skipped |
| ----------------- | --------- | ------ | ------- |
| shared            | 114       | 0      | 0       |
| core              | 1938      | 0      | 5       |
| mcp               | 103       | 0      | 0       |
| harness           | 1441      | 0      | 0       |
| viewer            | 311       | 0      | 0       |
| cli (`lilcaddie`) | 757       | 0      | 0       |
| clubhouse-web     | 129       | 0      | 0       |
| clubhouse-api     | see below | 0      | 0       |

**clubhouse-api.** Gradle judged its tests up to date, since nothing they read had changed since they last ran (294 passed, 0 failed, at 09:42 this morning, after the last change). So in this phase I ran the two classes this run changed again, on their own, with `node scripts/gradle.mjs test --rerun`. That was `LilcaddieAndARunningServerTest` (1 passed) and `TimedProgramTest` (9 passed), with 0 failed and BUILD SUCCESSFUL. The rest of the Kotlin suite was not run again in this phase.
