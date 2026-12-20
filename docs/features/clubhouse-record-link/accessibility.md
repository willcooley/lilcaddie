# Clubhouse record link — accessibility check

## Scope

The Clubhouse page is the only user interface this change adds. It was checked as built in this worktree (`apps/clubhouse-web/dist`), served by this worktree's server jar (`apps/clubhouse-api/build/libs/clubhouse-api.jar`) against a scratch PostgreSQL 18.7. The server had throwaway keys and one checkout, linked through lilcaddie's own `linkCheckout`, which sent four runs: one at `full`, one at `results`, one aborted, and one refused because its content was changed on the way. A second, empty database stood behind the same address for the empty state, and a switch in front of the server answered 502 for the unreachable state. Each state was opened in headless Chrome at 1280 px wide:

| State                      | Address, and the steps that reach it                                                   |
| -------------------------- | -------------------------------------------------------------------------------------- |
| Sign in                    | `/`, signed out                                                                        |
| Sign in, key refused       | `/`, a wrong key entered and Enter pressed                                             |
| Checkouts (administrator)  | `/`, signed in with the administrator's key: one repository, one checkout              |
| Checkouts, link code made  | the same, a repository named and "Make a link code" pressed, twice                     |
| Checkout                   | `/checkouts/<id>`: the refused record and three runs                                   |
| Checkout, revoke asked     | the same, "Revoke" pressed                                                             |
| Checkout, revoked          | the same, "Yes, revoke this checkout" pressed                                          |
| Checkouts, revoked         | `/`, after revoking                                                                    |
| Run at `full`              | `/checkouts/<id>/runs/<run>`: goal, phases and checks, mark `verified`                 |
| Run, checked again         | the same, "Check again" pressed                                                        |
| Run at `results`           | `/checkouts/<id>/runs/<run>`: mark `signed`, no written text                           |
| Run, aborted               | `/checkouts/<id>/runs/<run>`                                                           |
| Run unknown                | `/checkouts/<id>/runs/r_notarun0000`: the server holds nothing there                   |
| Checkout, server unreached | `/checkouts/<id>` with the server answering 502, then "Try again" with the server back |
| Checkouts (reader)         | `/`, signed in with the reader's key: no link code form                                |
| Checkouts, empty           | `/`, administrator, no checkout linked yet: "Link the first checkout"                  |

Not opened: the sign-in page's warning that signing in needs HTTPS. The browser shows it only on a page opened over plain HTTP at an address other than this machine's, and the scratch server answered on this machine only; `sign_in_page.test.ts` covers that state. "Show more" on the checkout list was not shown, because one checkout and four runs fit on the first page; the page tests cover it.

## Automated checks

axe-core 4.14.1, the copy `apps/clubhouse-web` already depends on, was injected into each state over the DevTools protocol and run with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa`, once with the dark colour scheme and once with the light. The loop file sets no accessibility command, so lilcaddie's gate runs none.

| Tool            | Command                                                                                                                     | Screens                                              | Standard    | Exit code | Violations |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------- | --------- | ---------- |
| axe-core 4.14.1 | `axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})`, dark           | all 16 states under "Scope", plus a second link code | WCAG 2.2 AA | 0         | none       |
| axe-core 4.14.1 | the same, light                                                                                                             | the same                                             | WCAG 2.2 AA | 0         | none       |
| axe-core 4.14.1 | `axe.run(document, {runOnly: {type: 'rule', values: ['color-contrast']}})` with a value typed in each field, dark and light | sign in, checkouts                                   | WCAG 2.2 AA | 0         | none       |

axe left one check undecided: the colour contrast of the two text fields (`#mat-input-0`, `#mat-input-1`), "no value" when empty and "background could not be determined because it is overlapped" with a value, the field's outline being drawn over it. It was measured by hand from the computed colours (see "Findings", not a finding). Nothing scrolls sideways at 320 px wide or at 200% zoom (a 640 px viewport at twice the scale) in any state: the page's width equals the window's in each.

## Keyboard

Tab, Shift+Tab, Enter and Escape only, from the top of each page. Every control was reached by Tab and pressed with Enter in the course of the check, including signing in, making a link code, following each link, "Check again", "Try again", "Revoke" and "Yes, revoke this checkout", and "Sign out".

| Screen                        | Reached everything                                        | Order follows the screen                      | Focus always visible                                                      | No trap                                                                                                                                                                                                                  | Result |
| ----------------------------- | --------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| Sign in                       | yes: Key, Sign in                                         | yes                                           | yes: the field's border thickens and changes colour; the button is ringed | yes; after a wrong key, focus stays in the field and the refusal is announced                                                                                                                                            | pass   |
| Checkouts (administrator)     | yes: Sign out, the checkout, Repository, Make a link code | yes: header, table, form                      | yes: links and buttons ringed                                             | yes                                                                                                                                                                                                                      | pass   |
| Checkouts (reader, empty)     | yes                                                       | yes                                           | yes                                                                       | yes                                                                                                                                                                                                                      | pass   |
| Checkout                      | yes: Sign out, All checkouts, three runs, Revoke          | yes: header, way back, refusals, runs, revoke | yes                                                                       | yes; after following a link, focus is on the new page's heading                                                                                                                                                          | pass   |
| Checkout, revoke asked        | yes: Yes, revoke this checkout; No, keep it linked        | yes: the question follows the Revoke button   | yes                                                                       | yes; "Revoke" says it is expanded, the question is not a dialog, and Escape leaves it open (the code returns focus to Revoke on "No", which was not pressed here); after revoking, focus moves to the sentence saying so | pass   |
| Run                           | yes: Sign out, All checkouts, Checkout, Check again       | yes                                           | yes                                                                       | yes; after "Check again" focus stays on the button and the status region says when                                                                                                                                       | pass   |
| Run unknown, server unreached | yes: the links back, Try again                            | yes                                           | yes                                                                       | yes                                                                                                                                                                                                                      | pass   |

No control was hidden under the header, which is not fixed.

## Names and structure

From Chrome's accessibility tree (`Accessibility.getFullAXTree`) of each state, not the HTML.

| Screen           | What I read from the accessibility tree                                                                                                                                                                                                                                                                                       | Result |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Every page       | Language `en`; a title per page ("Sign in – Clubhouse", "Checkouts – Clubhouse", "Checkout <id> – Clubhouse", "Run <id> – Clubhouse"); one banner, one main, one level-1 heading                                                                                                                                              | pass   |
| Sign in          | Heading 1 "Sign in"; a form; textbox "Key", required, its label tied to it, `autocomplete="current-password"` and pasting allowed; button "Sign in"; the refusal is an alert                                                                                                                                                  | pass   |
| Checkouts        | Heading 1 "Checkouts"; heading 2 per repository; a table with column headers "Checkout", "What it last sent", "Last record"; each checkout a link named by its id; heading 2 "Make a link code"; textbox "Repository", required; the code shown in a status region                                                            | pass   |
| Checkouts, empty | Heading 2 "Link the first checkout" and a list of the steps                                                                                                                                                                                                                                                                   | pass   |
| Checkout         | Navigation "Way back"; heading 1 "Checkout <id>"; heading 2 "Refused records" over a list; heading 2 "Runs" over a table with column headers "Run", "State", "Received", "Mark"; heading 2 "Stop taking records from this checkout"; button "Revoke" with its expanded state; group "Confirm revoking" with two named buttons | pass   |
| Run              | Navigation "Way back" with two links; heading 1 "Run <id>"; region "How far this record can be trusted" holding the mark, in words as well as colour, and a status region; the run's facts as terms and definitions; a heading 2 per phase over a list of its checks, each check's outcome in words                           | pass   |
| Errors           | The problem in an alert; button "Try again"                                                                                                                                                                                                                                                                                   | pass   |

## Findings

| ID  | Severity | WCAG | Where | Problem | Resolution |
| --- | -------- | ---- | ----- | ------- | ---------- |

No findings.

Checked by hand, and not findings:

- Contrast axe could not decide (1.4.3, 1.4.11), measured from the computed colours. In the dark scheme, typed text 14.41:1, the field's label 14.38:1, the field's border 5.84:1, and its focused border 10.92:1. In the light scheme, those are 16.41:1, 8.88:1, 4.27:1 and 6.17:1.
- Focus rings (2.4.7, 2.4.11): every focused control, in each scheme, was looked at in a picture. Buttons and links have a ring of the accent colour. The text fields show focus by a 2 px border in the accent colour, which `getComputedStyle` reports where the script's outline test did not look.
- Target size (2.5.8): axe's `target-size` rule passed on every state. The run links in the checkout's table are 21 px tall, but they have space around them.
- Colour alone (1.4.1): each mark and each check's outcome is written as a word ("verified", "signed", "passed") beside its colour.
- Time limits (2.2.1): the page has none. A link code is good for 15 minutes in the checkout, where it is used, not on this page. An administrator can make another at any time, and the page says when the code expires.
- Nothing flashes, moves or plays. Signing in asks only for a key, which a password manager can fill or which can be pasted (3.3.8).
- Not accessibility: on a page whose first request fails (unknown run, server unreached), the header shows no "Sign out" until a request succeeds. Each page's other controls are in the same order as elsewhere.

## Verdict

pass: axe-core 4.14.1 found no WCAG 2.2 AA violation in any of the 16 states in either colour scheme, and the keyboard, accessibility-tree, contrast, zoom and 320 px checks found nothing that keeps anyone from using the page.
