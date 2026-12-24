# Clubhouse: close the gaps the first audit found — accessibility check

## Scope

This change alters one screen element: the page's stylesheet.

- Running text (paragraphs, the steps of a list, the goal a run quotes, the sentence beside a mark) is held to a measure of 55 characters.
- The sentence beside a mark is set at the body's size, 16 px.

That text appears on every page, so every state of the Clubhouse page was checked again.

The page ran as built in this worktree (`apps/clubhouse-web/dist`, which holds `max-width:55ch`), served by this worktree's server jar against a scratch PostgreSQL 18.7 with throwaway keys:

- one server on `http://localhost:8093` with one checkout, linked through lilcaddie's own `linkCheckout`, which sent three runs: one at `full`, one aborted, one at `results`;
- a second server on `http://localhost:8094` with an empty database, for the empty state.

| State                        | Address, and the steps that reach it                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Sign in                      | `/`, signed out                                                                                                         |
| Sign in, key refused         | `/`, a wrong key entered and Enter pressed                                                                              |
| Checkouts (administrator)    | `/`, signed in with the administrator's key: one repository, one checkout                                               |
| Checkouts, link code refused | the same, the repository `bad name!` entered and Enter pressed                                                          |
| Checkouts, link code made    | the same, the repository `payments` entered and Enter pressed                                                           |
| Checkout                     | `/checkouts/<id>`, by Tab and Enter on the checkout's link                                                              |
| Run at `full`                | `/checkouts/<id>/runs/<run>`, by Tab and Enter: goal, phases and checks, mark `verified`                                |
| Run, checked again           | the same, "Check again" pressed                                                                                         |
| Run at `results`             | `/checkouts/<id>/runs/<run>`: mark `signed`, no written text                                                            |
| Run, aborted                 | `/checkouts/<id>/runs/<run>`                                                                                            |
| Run unknown                  | `/checkouts/<id>/runs/r_notarun0000`                                                                                    |
| Checkout, server unreached   | `/checkouts/<id>` with every request to `/api/` answered 502 by the browser, then "Try again" with requests let through |
| Checkout, revoke asked       | the same, "Revoke" pressed                                                                                              |
| Checkout, after Escape       | the same, Escape pressed while asked                                                                                    |
| Checkouts (reader)           | `/`, signed in with the reader's key: no link code form                                                                 |
| Checkouts, empty             | `http://localhost:8094/`, administrator, no checkout linked: "Link the first checkout" with its four steps              |

Not opened:

- Revoking itself was not carried out. It changes nothing this work touches, and the question before it was opened.
- The sign-in page's warning about plain HTTP, for the same reason as in the first check: it shows only away from this machine.

## Automated checks

axe-core 4.14.1, the copy `apps/clubhouse-web` already depends on, was put into each state over the DevTools protocol. It ran with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa`, once in the dark colour scheme and once in the light. The loop file sets no accessibility command, so lilcaddie's gate runs none.

| Tool            | Command                                                                                                           | Screens                     | Standard    | Exit code | Violations |
| --------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------- | ----------- | --------- | ---------- |
| axe-core 4.14.1 | `axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})`, dark | all 16 states under "Scope" | WCAG 2.2 AA | 0         | none       |
| axe-core 4.14.1 | the same, light                                                                                                   | the same                    | WCAG 2.2 AA | 0         | none       |

axe left one check undecided, the same one as in the first check: the contrast of an empty text field (`#mat-input-0`, `#mat-input-1`), "Element has no value". This change does not touch the fields.

Nothing scrolls sideways in any state, at 320 px wide or at 200% zoom (a 640 px viewport at twice the scale). The page's width equals the window's in each: 320 of 320, and 640 of 640.

## Keyboard

Each screen was gone through with Tab, Shift+Tab, Enter and Escape only, from the top of the page.

| Screen                     | Reached everything                                        | Order follows the screen       | Focus always visible                                                                      | No trap                                                                           | Result |
| -------------------------- | --------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------ |
| Sign in                    | yes: Key, Sign in                                         | yes                            | yes: the field's border goes from 1 px to 2 px in the accent colour; the button is ringed | yes; after a wrong key, focus stays in the field                                  | pass   |
| Checkouts (administrator)  | yes: Sign out, the checkout, Repository, Make a link code | yes: header, table, form       | yes                                                                                       | yes                                                                               | pass   |
| Checkout                   | yes: Sign out, All checkouts, the three runs, Revoke      | yes                            | yes                                                                                       | yes; Escape leaves the question open with focus on Revoke, as in the first check  | pass   |
| Run at `full`              | yes: Sign out, All checkouts, the checkout, Check again   | yes                            | yes                                                                                       | yes; after Check again, focus stays on the button and the status region says when | pass   |
| Run unknown                | yes: All checkouts, the checkout, Try again               | yes                            | yes                                                                                       | yes                                                                               | pass   |
| Checkout, server unreached | yes: All checkouts, Try again                             | yes                            | yes                                                                                       | yes; Try again with the server back shows the runs                                | pass   |
| Checkouts (reader)         | yes: Sign out, the checkout                               | yes                            | yes                                                                                       | yes                                                                               | pass   |
| Checkouts, empty           | yes: Sign out, Repository, Make a link code               | yes: the steps hold no control | yes                                                                                       | yes                                                                               | pass   |

## Names and structure

Read from Chrome's accessibility tree (`Accessibility.getFullAXTree`), not the HTML.

| Screen                     | What I read from the accessibility tree                                                                                                                                                                                                                                  | Result |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| Every state                | Language `en`. Titles: "Sign in – Clubhouse", "Checkouts – Clubhouse", "Checkout <id> – Clubhouse", "Run <id> – Clubhouse". One level-1 heading each.                                                                                                                    | pass   |
| Checkouts, empty           | banner; main; button "Sign out"; heading 1 "Checkouts"; heading 2 "Link the first checkout"; a list (the four steps, still a list with the measure); heading 2 "Make a link code"; form; status; textbox "Repository", required                                          | pass   |
| Run at `full`              | navigation "Way back"; heading 1 "Run <id>"; region "How far this record can be trusted", holding the mark and its sentence; terms "Kind of work", "State", "Received" with their definitions; status; button "Check again"; headings 2 for the phases, each with a list | pass   |
| Checkout, server unreached | navigation "Way back"; heading 1; alert with the failure in words; button "Try again"; link "All checkouts"                                                                                                                                                              | pass   |

The measure changes only widths, so no name, role or order changed. Every heading, list and region reads as in the first check.

Measured on the running page:

- The sentence beside a mark: 16 px on a 24 px line, 474 px wide, its colour `rgb(227, 226, 230)`. axe's contrast rule passes it in both schemes.
- Pointer targets and the parts of controls are unchanged by this work.

## Findings

| ID     | Severity | WCAG         | Where                                           | Problem                                                                                                                                                                                                                                                                                                  | Resolution                                                                                                      |
| ------ | -------- | ------------ | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| A11Y-1 | Low      | 2.4.13 (AAA) | The text fields "Key" and "Repository", focused | Focus shows as the border going from 1 px to 2 px and to the accent colour. It is 10.92 to 1 against the page in the dark scheme and 6.17 to 1 in the light, so it meets 1.4.11 and 2.4.7. Against the unfocused border it is only 1.87 and 1.44 to 1, which the AAA criterion 2.4.13 would ask more of. | Recorded only. The field is Angular Material's own, which this change does not touch, and AA asks nothing more. |

## Verdict

pass: axe finds no WCAG 2.2 AA violation in any of the 16 states, in either scheme, and every screen works by keyboard alone. Nothing is lost at 320 px or 200%. The one finding is Low and outside this change.
