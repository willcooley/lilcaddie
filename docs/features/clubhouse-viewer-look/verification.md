# Clubhouse in the viewer's look — verification

The server built from this worktree served the page built from it, against a scratch PostgreSQL, to headless Chrome 160 driven over the DevTools protocol. Company sign-in went through a stand-in provider. The data was made through the page and by real lilcaddie checkouts sending signed records. No code has changed since the pictures and measurements were taken.

## Functional checks

A script read the values below: 106 checks, 105 as wanted. The other one asks for a console without errors, and found two that this change did not cause: the browser asks for `/favicon.ico`, which Clubhouse has never had (404), and the page asks for the checkouts before anybody has signed in (401).

| Criterion | What I did                                                                                                                                          | What happened                                                                                                                                                        | Result |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-1      | Opened eight pages in the dark scheme and read the background                                                                                       | `rgb(18, 20, 28)`, `#12141c`, on each                                                                                                                                | pass   |
| AC-2      | The same in the light scheme                                                                                                                        | `rgb(247, 246, 251)`, `#f7f6fb`, on each                                                                                                                             | pass   |
| AC-3      | Read the colour of the main text on the eight pages                                                                                                 | `#eeeef4` dark, `#1e2230` light                                                                                                                                      | pass   |
| AC-4      | Read a time, a column heading and a count of people                                                                                                 | `#9ea2b4` dark, `#5b6072` light                                                                                                                                      | pass   |
| AC-5      | Read the surface of a table, an open menu and the dialog; looked at the cards in the pictures                                                       | `#1a1d28` dark, `#ffffff` light                                                                                                                                      | pass   |
| AC-6      | Read their edges                                                                                                                                    | 1 px, `#2a2e3d` dark, `#e4e2ee` light                                                                                                                                | pass   |
| AC-7      | Read the fill of "Sign in with your company account" and "Make a project"; looked at Add and Link a checkout                                        | `#a98bf5` dark, `#6d3fc0` light. The confirming button of the one dialog is danger, as AC-10 asks, because it removes                                                | pass   |
| AC-8      | Opened Runs and read the current item                                                                                                               | On the panel colour, its icon and underline in accent                                                                                                                | pass   |
| AC-9      | Opened Runs with completed, failed and waiting runs                                                                                                 | completed is proceed, failed is danger, waiting for a person is caution, each a word in a badge. Active, paused and aborted: the tests only, as no such run was sent | pass   |
| AC-10     | Opened the dialog that removes, and asked to revoke                                                                                                 | Remove is `#f2766c` dark, `#c0362c` light; "Yes, revoke this checkout" is the same red in the picture                                                                | pass   |
| AC-11     | Read the size and line of the running text on eight pages at 1280                                                                                   | 13.125 px on 18.75 px, the viewer's. Inter is drawn where the machine has it; the page asks for no font                                                              | pass   |
| AC-12     | Read the font of a run's id, of the address in the dialog and of the server's address in a refusal                                                  | Each in the monospace font                                                                                                                                           | pass   |
| AC-13     | Read the h1 of eight pages and the dialog's title                                                                                                   | 18.75 px, weight 600; the title 16.875 px on 26.25 px, weight 600, and it starts where the text under it starts                                                      | pass   |
| AC-14     | Read the corners                                                                                                                                    | Button 8 px, table, menu and dialog 10 px, links of the header and the scheme control 6 px                                                                           | pass   |
| AC-15     | Looked at each control in the pictures                                                                                                              | Projects, Repositories, Runs, Pages, Account, Add, Make a project, Link a checkout, Actions and the scheme control each show their icon                              | pass   |
| AC-16     | Read the accessibility tree of 18 states, now and of the page before this change                                                                    | Every control has the name it had; every icon is hidden from the tree                                                                                                | pass   |
| AC-17     | Opened the page on a dark and on a light system with nothing chosen                                                                                 | Dark on the one, light on the other                                                                                                                                  | pass   |
| AC-18     | Changed the system from dark to light with the page open                                                                                            | The page turned light without a reload                                                                                                                               | pass   |
| AC-19     | Used the scheme control on a light page                                                                                                             | The page turned dark, and the control offers the light scheme                                                                                                        | pass   |
| AC-20     | Opened the page again on a light system after choosing dark; held its code back and looked at the first paint                                       | Dark, from the first paint on                                                                                                                                        | pass   |
| AC-21     | Made the browser refuse to keep anything, then used the control                                                                                     | The open page changed                                                                                                                                                | pass   |
| AC-22     | Put "purple" where the choice is kept, on a light system                                                                                            | Light, as the system prefers                                                                                                                                         | pass   |
| AC-23     | Read the words, names, links and titles of 18 states, now and of the page before this change, on one server with the same data                      | The same, in the same order. The scheme control is the one addition; the only words that differ are the time a record was last checked, which moves by itself        | pass   |
| AC-24     | Used the controls on both pages for those states here; used every control by keyboard after the last change to the code, in the accessibility phase | Each did what it did: forms open and refuse, menus open, the dialog cancels and removes, a checkout is revoked, a run is checked again, signing in and out work      | pass   |
| AC-25     | Walked eleven light pages and a menu by keyboard here; the dark ones in the accessibility phase                                                     | Every stop has an outline 2 px thick. The weakest is 6.16 to 1 dark, 6.25 to 1 light; the menu item has one too                                                      | pass   |
| AC-26     | Measured every text of 53 states in the accessibility phase, on this build                                                                          | The lowest is 5.99 to 1 dark, 5.13 to 1 light                                                                                                                        | pass   |
| AC-27     | Opened eight pages at 320 wide in both schemes here; 200% text in the accessibility phase, on this build                                            | None scrolls sideways, no text is cut off                                                                                                                            | pass   |
| AC-28     | Listed every request of the session                                                                                                                 | All went to Clubhouse itself, but for signing in at the company's provider. No font was asked for                                                                    | pass   |
| AC-29     | Turned reduced motion on and opened the menu and the dialog                                                                                         | No animation longer than a hundredth of a second                                                                                                                     | pass   |

Not observed in the browser: a run that is active, paused or aborted (AC-9), which only the tests cover.

## Visual checks

50 pictures, each opened and looked at. The review passes: no Critical and no Important finding.

| ID  | Severity | Picture                               | Where                                                                         | Rule and what was measured                                                                                                                                                                               | Fix                                                                            |
| --- | -------- | ------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| V-1 | minor    | `screenshots/runs-light-1280.png`     | Running text on every page from 1024 pixels wide                              | R10, R11: It is 13.125 pixels on a line of 18.75, 1.43 times its size; the rules ask for 16 and 1.5. It is the viewer's own size, which AC-11 asks for and the specification foresaw                     | Raise the size in the viewer and here together, if the owner wants larger text |
| V-2 | minor    | `screenshots/project-light-1280.png`  | The edge of outlined buttons: Actions, Cancel, Revoke, Check again, Try again | R15: It has 1.19 to 1.36 to 1 against what is around it. The rule asks 3 to 1 of a field, an icon, a ring and the mark of a state, not of a button whose words name it, and those have 5.52 to 1 or more | Draw the edge in a stronger colour, in the viewer too                          |
| V-3 | minor    | `screenshots/projects-light-1280.png` | The links to runs in the latest runs                                          | R18: They are 15 pixels high with 8.9 to the next, 23.9 from one to the next where 24 is asked                                                                                                           | Give each line of the list one pixel more                                      |

V-1 breaks a rule of the review on purpose: the owner asked for the viewer's look, and a criterion holds the page to that size. It is called minor for that reason; without the criterion it would be important.

Not checked, or not to the letter:

- R3 was checked by the values of the viewer's theme and classes and by eye, not by a comparison of pixels.
- R8: the list of runs was pictured while loading and after; the header and the heading are at the same height by eye, not measured.
- R18 on a touch screen: buttons are 40 pixels high, under the 44 the rule asks there; an earlier run settled that height.

The pictures:

- `screenshots/checkout-dark-1280.png` — a checkout's page, dark.
- `screenshots/checkout-light-1280.png` — a checkout's page, light.
- `screenshots/checkout-refusal-dark-1280.png` — a checkout with a refused record, the server's address in the monospace font.
- `screenshots/dialog-dark-1280.png` — the dialog that asks before a removal, dark.
- `screenshots/dialog-dark-320.png` — the same at 320 wide, Cancel with the focus from the keyboard.
- `screenshots/dialog-light-1280.png` — the same, light.
- `screenshots/first-paint-dark-on-light-system-1280.png` — the first paint, before the page's code has come, for a person who chose dark on a light system: dark already, and empty as it must be.
- `screenshots/link-code-1280.png` — a link code, replaced by x's for the picture.
- `screenshots/menu-dark-1280.png` — a row's menu open, dark.
- `screenshots/menu-light-1280.png` — a row's menu open, light.
- `screenshots/pages-unfolded-320.png` — the navigation unfolded at 320 wide, its button with the focus from the keyboard.
- `screenshots/person-refused-1280.png` — a refused address: the reason under the field, what was typed still there.
- `screenshots/person-refused-320.png` — the same at 320 wide.
- `screenshots/person-required-empty-1280.png` — the form sent with its field empty.
- `screenshots/person-required-empty-320.png` — the same at 320 wide.
- `screenshots/project-dark-1280.png` — a project's page, dark.
- `screenshots/project-dark-320.png` — a project's page, 320 wide.
- `screenshots/project-light-1280.png` — a project's page, light.
- `screenshots/project-light-768.png` — a project's page, 768 wide.
- `screenshots/project-long-1280.png` — a project with the longest content: a long address takes its Actions button to the next line.
- `screenshots/project-long-320.png` — the same at 320 wide.
- `screenshots/project-removed-1280.png` — after a removal: the page says so, and the heading has the focus.
- `screenshots/project-removed-320.png` — the same at 320 wide.
- `screenshots/project-text200-1280.png` — a project's page with the text at 200%.
- `screenshots/project-text200-320.png` — the same at 320 wide: nothing is cut off.
- `screenshots/projects-dark-1280.png` — Projects, dark.
- `screenshots/projects-dark-320.png` — Projects, 320 wide.
- `screenshots/projects-error-1280.png` — Projects after the server failed, with Try again.
- `screenshots/projects-error-320.png` — the same at 320 wide.
- `screenshots/projects-light-1280.png` — Projects, light.
- `screenshots/projects-light-768.png` — Projects, 768 wide.
- `screenshots/projects-long-1280.png` — Projects with a long name and a long address: both wrap.
- `screenshots/projects-long-320.png` — the same at 320 wide.
- `screenshots/repositories-dark-1280.png` — Repositories, dark, one checkout revoked.
- `screenshots/repositories-light-1280.png` — Repositories, light.
- `screenshots/revoke-asked-1280.png` — the question before a checkout is revoked.
- `screenshots/run-dark-1280.png` — a run's page, dark.
- `screenshots/run-light-1280.png` — a run's page, light.
- `screenshots/runs-dark-1280.png` — Runs, dark, with completed, failed and waiting runs.
- `screenshots/runs-dark-320.png` — Runs at 320 wide: each row is a card.
- `screenshots/runs-empty-1280.png` — Runs with nothing received: it says what to do first.
- `screenshots/runs-empty-320.png` — the same at 320 wide.
- `screenshots/runs-light-1280.png` — Runs, light.
- `screenshots/runs-light-768.png` — Runs, 768 wide.
- `screenshots/runs-loading-1280.png` — Runs while its list is on the way.
- `screenshots/runs-loading-320.png` — the same at 320 wide.
- `screenshots/runs-long-1280.png` — Runs with a long address.
- `screenshots/runs-long-320.png` — the same at 320 wide.
- `screenshots/signin-dark-1280.png` — Sign in, dark.
- `screenshots/signin-light-1280.png` — Sign in, light.

## Integration tests

`pnpm exec turbo run test --continue --concurrency=1`, the same tests as `pnpm run test`, one package at a time because side by side they time out on this machine. Exit code 0: 17 of 17 tasks, no test failed, 5 skipped. No source or test file has changed since.

| Package                    | Passed                                                |
| -------------------------- | ----------------------------------------------------- |
| `@lilcaddie/core`          | 2,399, and 5 skipped                                  |
| `@lilcaddie/harness`       | 1,728                                                 |
| `lilcaddie` (the CLI)      | 987                                                   |
| `@lilcaddie/clubhouse-web` | 542                                                   |
| `@lilcaddie/viewer`        | 354                                                   |
| `@lilcaddie/shared`        | 129                                                   |
| `@lilcaddie/mcp`           | 110                                                   |
| `@lilcaddie/clubhouse-api` | its task succeeded; its counts are not in that output |
