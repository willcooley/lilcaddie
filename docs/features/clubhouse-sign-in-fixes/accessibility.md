# Clubhouse sign-in fixes — accessibility check

## Scope

The server with company sign-in, built from this worktree after the last change (page rebuilt with `npx ng build`, served from `apps/clubhouse-web/dist`), on an empty scratch database, signed in through a stand-in identity provider as the administrator. Every screen and state this change touches, each reached by keyboard alone:

- The sign-in page when the server cannot be asked how to sign in, then after Try again succeeds (AC-11).
- The projects page: empty; after Enter in an empty name field and with a name of 154 characters (AC-1); after a project is made (AC-10); when the list cannot be loaded, then after Try again succeeds (AC-11).
- A project's page: empty; with a repository name of 201 characters and an address with no @ (AC-2, AC-3); after the same person is added again in another letter case (AC-4); with the Remove dialog open (AC-5 to AC-9); after Escape; after Remove is confirmed; full.

Not reached in a browser: a project that fails to load while the dialog is open. A real server cannot be made to fail at that moment by keyboard; the page's tests hold it (`project_page.test.ts`, four tests).

## Automated checks

| Tool                                                                 | Command                                                                         | Screens                                                                                             | Standard                                                             | Exit code | Violations       |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------- | ---------------- |
| axe-core 4.11, in headless Chrome over DevTools, both colour schemes | `node check7.mjs` (scratch harness; axe from `apps/clubhouse-web/node_modules`) | 14 states: the sign-in page (2), the projects page (5), a project's page (7, the dialog among them) | WCAG 2.2 AA (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) | 0         | none, in 28 runs |

Measured in the same run: text contrast at least 6.16 to 1 in the light scheme and 7.72 to 1 in the dark, on every state; nothing scrolls sideways at 320 pixels, and nothing is clipped with Chrome's text at 200%; every control at least 24 by 24 pixels.

axe left two kinds of check to a person ("incomplete"): the contrast of an empty field, which holds no text to measure, and `aria-hidden-focus` while the dialog is open, on the page behind it and the dialog's focus-trap anchors. The keyboard pass below shows the focus never reaches the hidden page.

## Keyboard

| Screen                                    | Reached everything                | Order follows the screen             | Focus always visible                    | No trap                                                                                                                                                     | Result |
| ----------------------------------------- | --------------------------------- | ------------------------------------ | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Sign-in page, cannot load, then Try again | yes, 1 of 1                       | yes                                  | yes, a ring 3 px at 10.92 to 1          | Try again by Enter: focus on the heading "Sign in"                                                                                                          | pass   |
| Projects page, each state                 | yes, 5 of 5, 7 of 7 with projects | yes, and Shift+Tab gives the reverse | yes, at least 2 px at 10.92 to 1        | Enter in a refused field keeps the focus in the field; Try again by Space puts it on the heading "Projects"                                                 | pass   |
| A project's page, each state              | yes, 8 to 11 of 8 to 11           | yes                                  | yes                                     | Enter in a refused field keeps the focus there; after a removal the focus is on the heading "Repositories"                                                  | pass   |
| The Remove dialog                         | yes: Cancel, Remove               | yes                                  | yes: Cancel takes the focus as it opens | Five Tabs and five Shift+Tabs stay inside, Cancel and Remove in turn; Escape closes it and gives the focus back to "Remove acme/old", which is still listed | pass   |

## Names and structure

| Screen            | What I read from the accessibility tree                                                                                                                                                                                                                                                                                                                                                                 | Result |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Sign-in page      | One level-1 heading "Sign in"; the problem is an alert; Try again is a button named as shown                                                                                                                                                                                                                                                                                                            | pass   |
| Projects page     | One level-1 heading "Projects"; the field is named "Name" and required; a refused name is an alert, "A name has 1 to 100 characters."; "Shop front was made." is new in a status region; the table has column headers                                                                                                                                                                                   | pass   |
| A project's page  | One level-1 heading; fields named "Repository" and "Email address", each described by its hint; refusals are alerts in the field's own words ("A repository's name has 1 to 200 characters.", "An email address is text, one @, text, with no space, and at most 254 characters.", "This project names this person already. Nothing was changed."); additions and the removal are new in status regions | pass   |
| The Remove dialog | Role `alertdialog`, named by its title "Remove acme/old?", described by "acme/old will be removed from this project."; the page behind it has `aria-hidden="true"`; buttons "Cancel" and "Remove"                                                                                                                                                                                                       | pass   |

## Findings

| ID     | Severity | WCAG         | Where                                                                   | Problem                                                                                                                                                                                                                                                       | Resolution                                                                                                                                                                                                   |
| ------ | -------- | ------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A11Y-1 | Medium   | 3.3.1, 4.1.2 | The Name, Repository and Email address fields, with their refusal shown | The refusal is announced as an alert when it appears, but the field is not marked invalid and is not described by it: a reader who comes back to the field hears only the hint. With the forms now `novalidate`, the browser no longer marks the field either | Left open: it stops nobody from finishing, and the refusal is read when it appears. To be put right where the page is next changed (tie the line to its field by `aria-describedby`, and set `aria-invalid`) |
| A11Y-2 | Low      | none         | The Remove dialog at 320 pixels and at 200% text                        | The layout measure reports the dialog over the page's heading and fields                                                                                                                                                                                      | false positive: a modal dialog lies over the page by design; the screenshots show it whole and readable                                                                                                      |

## Verdict

pass: axe found no violation on any of the 14 states in either scheme, the keyboard and the accessibility tree hold every screen, and the one real finding, A11Y-1, is Medium.
