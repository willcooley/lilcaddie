# Clubhouse buttons at their old height, and a hint shown whole — impact

## Files and modules touched

| File or module                                    | New, changed or removed                         | What depends on it                                                                                     |
| ------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `apps/clubhouse-web/src/styles.scss`              | changed: the one button rule gets a line height | Every screen of the Clubhouse page; `running_text.test.ts` loads it                                    |
| `apps/clubhouse-web/src/app/checkouts_page.ts`    | changed: one attribute on the Repository field  | The list of checkouts, as an administrator sees it; `pages.test.ts` and `running_text.test.ts` open it |
| `apps/clubhouse-web/src/app/running_text.test.ts` | changed: tests added                            | Nothing                                                                                                |

The server (`apps/clubhouse-api`) serves the built page and is not changed. No other package imports the page.

## Behaviour that changes

- At the default text size, "Check again" and "Revoke" go from 42 px to 40 px tall. So do the outlined "Try again" buttons of the three pages and "Show more", which the same rule covers.
- With the text at 200%, a button whose label takes one line stays 80 px, its least height. One whose label takes two lines is shorter than today, since each line of the label is 40 px, not 48 px: "Check again" at 320 wide goes from 130 px to about 114 px.
- Under the Repository field, the room for the hint follows the hint. With the text at 200% on a narrow screen the "Make a link code" button moves down to below the hint's last line.
- Nothing a reader does, and nothing stored or sent, changes.

## Risks

| Risk                                                                                   | Likelihood                                | Effect                                               | How it will be caught                                                                                             |
| -------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| The smaller line clips a label's letters at 200%                                       | low                                       | a label is cut at top or bottom                      | AC-4, measured in Chrome at verification: each label's box inside its button at five widths                       |
| `dynamic` moves "Make a link code" at the default text size                            | medium                                    | the form looks different from before by a few pixels | AC-7, measured in Chrome before and after, in one sitting                                                         |
| The Key field on the sign-in page loses its reserved line                              | low: the attribute goes on one field only | "Sign in" would move up                              | A test in `running_text.test.ts` that the sign-in field keeps fixed sizing; AC-3 and the pictures at verification |
| The tests check a declared value, and the laid-out height is wrong again, as last time | medium                                    | AC-1 or AC-2 fails at verification                   | The laid-out heights are measured in Chrome during the build, before the review, not left to verification         |
| jsdom does not resolve the token in a computed style                                   | medium                                    | a test cannot compare with `20px`                    | The test compares with what `getComputedStyle` gives, worked out from the stylesheet's declaration                |
| A longer problem message with the hint pushes the button further down at 200%          | low                                       | more scrolling on a narrow screen                    | AC-8 at verification; both are in the flow, so nothing is covered                                                 |

## Data and migrations

None. No schema, stored data or configuration changes; the change is one style declaration and one attribute.

## Rollback

Revert the commit: the two lines go back, and the page is as it was after the last run. Nothing stored depends on it. Two-way.
