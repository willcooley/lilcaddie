# Clubhouse buttons at their old height, and a hint shown whole — accessibility check

## Scope

The screens this change touches are every screen with a button, and the form with the Repository field. Each was opened on the page as built after the change, served by this worktree's server on `http://localhost:8095` with a scratch database and one linked checkout with three runs. The text size is Chrome's own (16 px, and 32 px for 200%).

| Screen                                                   | Reached by                                                    | Text       | Widths    |
| -------------------------------------------------------- | ------------------------------------------------------------- | ---------- | --------- |
| Sign in                                                  | `/`, signed out                                               | 100%       | 320       |
| Checkouts, as an administrator, with the Repository form | `/`, after signing in with the administrator's key            | 100%, 200% | 320, 1280 |
| A checkout, with "Revoke"                                | `/checkouts/<id>`                                             | 100%, 200% | 320, 1280 |
| A run, with "Check again"                                | `/checkouts/<id>/runs/<run>`                                  | 100%, 200% | 320, 1280 |
| A run, checked again                                     | the same, "Check again" reached by Tab and pressed with Enter | 100%, 200% | 320, 1280 |

That is 17 states, each in the dark and the light scheme. The form's refusal line was not produced by a real refusal; its place in the layout was measured with a line of the same class put into the page (below).

## Automated checks

| Tool                                 | Command                                                                                                                                                                                                    | Screens                       | Standard    | Exit code | Violations                                                                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ----------- | --------- | ------------------------------------------------------------------------------------------------------------------------- |
| axe-core, as in the last run's check | `node check.mjs <checkout> <run>`, a scratch script that drives headless Chrome over the DevTools protocol and runs axe in each state with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` | all 17 states, dark and light | WCAG 2.2 AA | 0         | none in any state. axe left one item it could not decide, `color-contrast`, in eight states; it was checked by hand below |

The loop file sets no accessibility command, so the gate runs none.

## Keyboard

| Screen                                  | Reached everything                                                                                        | Order follows the screen | Focus always visible                                                        | No trap                                              | Result |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------- | ---------------------------------------------------- | ------ |
| Sign in                                 | yes: the Key field, "Sign in"                                                                             | yes                      | yes: Material's outline on the field, a 3 px ring offset 2 px on the button | none                                                 | pass   |
| Checkouts, 320 and 1280, 100% and 200%  | yes: "Sign out", the table's box, the checkout's link, the Repository field, "Make a link code" (5 stops) | yes                      | yes: the 3 px ring on each; Material's outline on the field                 | none                                                 | pass   |
| A checkout, 320 and 1280, 100% and 200% | yes: 7 stops, "Revoke" among them                                                                         | yes                      | yes                                                                         | none                                                 | pass   |
| A run, 320 and 1280, 100% and 200%      | yes: "Sign out", the two links, "Check again"                                                             | yes                      | yes                                                                         | none; after Enter on "Check again" focus stays on it | pass   |

## Names and structure

| Screen              | What I read from the accessibility tree                                                                                                                                                                                                                    | Result |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Checkouts, the form | The field is named "Repository" by its label and is required. Its description is still the hint, "The name to list the checkout under", tied by `aria-describedby`, with dynamic sizing as before. The button is named "Make a link code", the words on it | pass   |
| A checkout          | One level-1 heading; the region "Runs"; button "Revoke" named by its words                                                                                                                                                                                 | pass   |
| A run               | One level-1 heading; button "Check again" named by its words; the status region                                                                                                                                                                            | pass   |
| Sign in             | The field "Key", required; button "Sign in"                                                                                                                                                                                                                | pass   |

## Findings

| ID  | Severity | WCAG | Where | Problem | Resolution |
| --- | -------- | ---- | ----- | ------- | ---------- |

No findings.

What else was checked by hand, with no failure:

- **1.4.4 Resize text and 1.4.10 Reflow.** With the text at 200%, at 320, 375, 768, 1024 and 1280 wide, every button's label is inside its button (80 px; 112 px for "Make a link code" and 114 px for "Check again" on two lines at 320). The hint's three lines at 320 all end above the top of "Make a link code", where the last run found the third covered. The page's scroll width equals the window's in every state.
- **The refusal line.** A line of class `problem` put into the form at 200% starts below the hint's last line and ends above the button, at every width.
- **2.5.8 Target size.** Every button is 40 px tall at the default text size, and none is narrower than 24 px.
- **1.4.3 Contrast, the item axe left undecided.** This change sets no colour. The buttons' label and container colours are Material's, as the last run measured them.
- **The last run's open findings.** A11Y-1, A11Y-3 and A11Y-4 of `clubhouse-zoom-timeout` are Low, outside this run, and unchanged by it.

## Verdict

pass: axe finds no violation in 17 states and both schemes, every control is reached and shown by the keyboard, the field keeps its name and description, and no finding is open.
