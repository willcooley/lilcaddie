# Clubhouse with enlarged text, and a test that cannot hang — accessibility check

## Scope

Second visit. A11Y-2 sent the run back. The owner added AC-17 and AC-18, and one rule in `apps/clubhouse-web/src/styles.scss` now lets every Material button, filled and text as well as outlined, grow with its label. The page was rebuilt and the scratch server restarted, so that it served the new stylesheet. Then every state under "Scope" was checked again: axe in both schemes, the keyboard pass and the accessibility tree, at 320 and 1280 wide with 100% and 200% text. The checks of the first visit are kept below where this change could not alter them: where the cards begin, the table wider than its box, and page zoom.

What the second visit measured in Chrome, as tops and bottoms in px from the top of the page:

| Text size | Width | Button             | Its box      | Its height | Label                   | Label inside? |
| --------- | ----- | ------------------ | ------------ | ---------- | ----------------------- | ------------- |
| 200%      | 320   | "Sign in"          | 968 to 1048  | 80         | 984 to 1032             | yes           |
| 200%      | 320   | "Sign out"         | 72 to 152    | 80         | 88 to 136               | yes           |
| 200%      | 320   | "Make a link code" | 2474 to 2602 | 128        | 2490 to 2586, two lines | yes           |
| 200%      | 1280  | "Sign in"          | 584 to 664   | 80         | 600 to 648              | yes           |
| 200%      | 1280  | "Sign out"         | 24 to 104    | 80         | 40 to 88                | yes           |
| 200%      | 1280  | "Make a link code" | 1154 to 1234 | 80         | 1170 to 1218            | yes           |
| 100%      | 320   | "Sign in"          | 359 to 399   | 40         | 367 to 391              | yes           |
| 100%      | 320   | "Sign out"         | 12 to 52     | 40         | 20 to 44                | yes           |
| 100%      | 320   | "Make a link code" | 813 to 853   | 40         | 821 to 845              | yes           |

axe found no violation in the 17 states, in either scheme. The keyboard reached every control in each, and every control that is not a text field showed the page's ring; the text fields show Material's own focused outline, as before.

First visit:

This change alters the page's stylesheet and two templates:

- the outlined button ("Check again", "Revoke") grows with its label;
- headings and the site's name break only between words;
- the header wraps;
- each table sits in a named, focusable box that scrolls sideways on its own;
- the tables become cards below `40em`.

The server's test support has no screen.

The page ran as built in this worktree (`apps/clubhouse-web/dist`, which holds `width<40em` and `.table-area`). This worktree's server jar served it on `http://localhost:8095`, against a scratch PostgreSQL 18.7 with throwaway keys. It had one checkout of the repository `customer-order-history-and-invoices`, linked through lilcaddie's own `linkCheckout`, which sent three runs: two at `full` (one of them aborted) and one at `results`. Chrome's own text size was set through the DevTools protocol (`Page.setFontSizes`), the way a reader sets it in Chrome's settings: 16 px is the default and 32 px is 200%.

| State                                | Address, and the steps that reach it                                                                   | Text size  | Widths    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ | ---------- | --------- |
| Sign in                              | `/`, signed out                                                                                        | 100%       | 320       |
| Checkouts (administrator)            | `/`, signed in with the administrator's key: one repository in its table box                           | 100%, 200% | 320, 1280 |
| Checkout                             | `/checkouts/<id>`: the runs table in its box                                                           | 100%, 200% | 320, 1280 |
| Run at `full`                        | `/checkouts/<id>/runs/<run>`: the "Check again" button                                                 | 100%, 200% | 320, 1280 |
| Run, checked again                   | the same, "Check again" reached by Tab and pressed with Enter                                          | 100%, 200% | 320, 1280 |
| Checkout, where the cards begin      | `/checkouts/<id>` at 1024, 1279 and 1280 with 200% text, and at 639 and 640 with 100% text             | both       | as named  |
| Checkout, a table wider than its box | `/checkouts/<id>` at 640 wide; in this tab only, the first run's link given a made-up 122-character id | 100%       | 640       |
| Checkout, page zoom 200%             | `/checkouts/<id>`, a 640-wide window at twice the scale                                                | 100%       | 640 × 2   |

Not opened again: sign-in with a refused key, the link code made or refused, the server unreached, revoking, and the reader's and empty lists. This change alters none of their elements. The previous run's accessibility check (`docs/features/clubhouse-audit-gaps/accessibility.md`) opened each of them, and the stylesheet rules this change adds reach them only through the button, heading and header rules checked here.

## Automated checks

axe-core 4.14.1 was put into each state over the DevTools protocol, the copy `apps/clubhouse-web` already depends on. It ran with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa`, once in the dark colour scheme and once in the light. The loop file sets no accessibility command, so lilcaddie's gate runs none.

| Tool            | Command                                                                                                           | Screens                                                                                                 | Standard    | Exit code | Violations |
| --------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------- | --------- | ---------- |
| axe-core 4.14.1 | `axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})`, dark | sign in; checkouts, checkout, run, run checked again, each at 320 and 1280 with 100% and 200% text (17) | WCAG 2.2 AA | 0         | none       |
| axe-core 4.14.1 | the same, light                                                                                                   | the same                                                                                                | WCAG 2.2 AA | 0         | none       |

axe left some contrast checks undecided:

- The empty text fields (`#mat-input-0`, `#mat-input-1`), "Element has no value", as in the previous run's check. This change does not touch the fields.
- At 320 wide with 200% text, the label of "Check again" "partially overlaps other elements". The screenshot (`run-text200-320`) shows why. The label wraps to two lines inside the button, which grew to hold it, and the focus ring, 3 px at a 2 px offset, was still drawn around the button, because focus stays on it after it is pressed. The label is inside the button and its contrast is the button's own. Verification measures the label's box against the button's.
- At 320 wide with 200% text on the checkouts page, the link code form's hint and the filled "Make a link code" button: "background could not be determined because it is overlapped by another element". The overlap is real, and is finding A11Y-2. Material's filled button keeps its fixed 40 px height, so its label outgrows it. This change gave the outlined button room to grow, but not the filled one. Measured in Chrome, as tops and bottoms in px from the top of the page:

  | Text size | Width | Button             | Its height | Label                   | Its height | Label inside? | Hint (checkouts) |
  | --------- | ----- | ------------------ | ---------- | ----------------------- | ---------- | ------------- | ---------------- |
  | 200%      | 320   | "Sign in"          | 40         | 964 to 1012             | 48         | no            | none             |
  | 200%      | 320   | "Make a link code" | 40         | 2422 to 2518, two lines | 96         | no            | 2386 to 2482     |
  | 200%      | 1280  | "Sign in"          | 40         | 580 to 628              | 48         | no            | none             |
  | 200%      | 1280  | "Make a link code" | 40         | 1150 to 1198            | 48         | no            | 1090 to 1122     |
  | 100%      | 320   | either             | 40         | 24                      | 24         | yes           |                  |

  At 320 the label "Make a link code" starts 28 px above its button and overlaps the hint by 60 px: the hint's last line and the label's first are drawn over each other (`checkouts-text200-320`).

Nothing scrolls sideways in any state. The page's scroll width equals the window's width:

| Width | 100% text    | 200% text    |
| ----- | ------------ | ------------ |
| 320   | 320 of 320   | 320 of 320   |
| 1280  | 1280 of 1280 | 1280 of 1280 |

With page zoom at 200% (a 640 px window at twice the scale) it is 640 of 640.

Where the cards begin follows Chrome's text size, as the `em` query intends:

| Text size | Width | Laid out as |
| --------- | ----- | ----------- |
| 100%      | 639   | cards       |
| 100%      | 640   | a table     |
| 100%      | 1024  | a table     |
| 200%      | 1024  | cards       |
| 200%      | 1279  | cards       |
| 200%      | 1280  | a table     |

## Keyboard

Tab and Shift+Tab, Enter, and the right arrow inside the table's box, with Chrome's keys sent over the DevTools protocol. The focus ring is the page's own (`3px solid`, `rgb(171, 199, 255)`, offset 2px), read from each element's computed style when it held focus.

| Screen                                    | Reached everything                                                                    | Order follows the screen | Focus always visible                                                                   | No trap                                   | Result |
| ----------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------- | ----------------------------------------- | ------ |
| Sign in, 320, 100%                        | yes: the key field, Sign in                                                           | yes                      | yes; the field shows Material's own focused outline, unchanged by this run             | yes                                       | pass   |
| Checkouts, 320 and 1280, 100% and 200%    | yes: Sign out, the table's box, the checkout's link, the repository field, the button | yes: header, table, form | yes: the box has the page's ring, as do the link and the buttons                       | yes                                       | pass   |
| Checkout, 320 and 1280, 100% and 200%     | yes: Sign out, All checkouts, the "Runs" box, the three runs' links, Revoke           | yes                      | yes                                                                                    | yes                                       | pass   |
| Run, 320 and 1280, 100% and 200%          | yes: Sign out, All checkouts, the checkout's link, Check again                        | yes                      | yes; after Enter on Check again, focus stays on it and the status says "Checked again" | yes                                       | pass   |
| Checkout, a table wider than its box, 640 | yes                                                                                   | yes                      | yes: the box's ring is drawn around the whole box (`checkout-wide-640-focus`)          | yes: Tab leaves the box for the next link | pass   |

In the box of a table wider than itself, five presses of the right arrow moved it from 0 to 200 px across (scroll width 1158, box 608), and the page did not move (`scrollX` 0). So a keyboard user reaches every column.

Where the table fits or is laid out as cards, the box is still a stop for Tab and does nothing there (A11Y-1).

## Names and structure

| Screen    | What I read from the accessibility tree                                                                                                                                                                                                                                                                                     | Result |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Checkout  | banner; main; one level-1 heading "Checkout R-0WAmjFQ0T4-a_nnhCJBA"; navigation "Way back"; level-2 "Runs"; region "Runs", focusable, holding the table with column headers "Run", "State", "Received", "Mark"; level-2 "Stop taking records from this checkout"; button "Revoke". The region's name is the heading's word. | pass   |
| Checkouts | one level-1 heading "Checkouts"; region "Checkouts of customer-order-history-and-invoices", focusable, holding the table with its column headers; the link code form as before                                                                                                                                              | pass   |
| Run       | one level-1 heading "Run …"; button "Check again", its name the words shown on it; the status region announcing the mark and "Checked again"                                                                                                                                                                                | pass   |
| Every one | title set, `lang="en"`, headings in order with no level skipped                                                                                                                                                                                                                                                             | pass   |

## Findings

| ID     | Severity | WCAG  | Where                                                                                                                       | Problem                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Resolution                                                                                                                                                                                                      |
| ------ | -------- | ----- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A11Y-1 | Low      | 2.4.3 | The table's box on the checkout page ("Runs") and on the list of checkouts, wherever its table fits or is laid out as cards | The box takes focus whether or not it scrolls, so it is one more Tab stop that does nothing in those states. It is named and shows the ring, so a user knows where they are. Review R-2 noted the same.                                                                                                                                                                                                                                                               | Open, Low: in nobody's way much. A later change can make the box focusable only while its table is wider than it, which needs script.                                                                           |
| A11Y-2 | Resolved | 1.4.4 | The filled buttons, "Sign in" (sign-in page) and "Make a link code" (list of checkouts), at 200% text                       | Each keeps Material's fixed 40 px height while its label needs 48 px on one line, or 96 px on two. At 320 wide the label of "Make a link code" overlaps the field's hint by 60 px, so both are hard to read there. At 1280, and on "Sign in", the label stands 4 px out of the button above and below. The previous run's verification and this run's spec named only the outlined "Check again" button, so no criterion of this run covers these.                    | Open: the owner decides whether this run takes it, by a criterion added to the spec and the filled button given the same rule as the outlined one, or whether it is left for a run of its own.                  |
| A11Y-3 | Low      | none  | The level-1 heading "Checkouts", at 200% text and 320 wide                                                                  | At 56 px the one word is wider than its 256 px line, so it breaks inside the word, as "Checkout" and "s". AC-4 and AC-5 allow this, since the word does not fit on a line, and it is no failure of WCAG 2.2: the word can still be read. It was the unknown the plan carried forward.                                                                                                                                                                                 | Noted. A smaller heading at narrow widths would keep it whole; that is a change of type size this run does not make.                                                                                            |
| A11Y-4 | Low      | none  | The site's name in the header, at 200% text and 320 wide                                                                    | The header has no padding of its own; it centres its items in at least 4rem, 128 px at 200%. Now that "Sign out" grows to 80 px, the name (56 px), the gap (16 px) and the button need 152 px, so nothing is left above the name: its text box starts at -1 px, at the top edge of the page. The name is whole and readable, but axe cannot find its background there ("partially obscured"). On the first visit, with the button at 40 px, there were 8 px above it. | Open, Low: a spacing matter, not a failure of WCAG 2.2. Padding above and below the header, in place of centring in a fixed least height, would keep room above the name; verification carries it to the audit. |

## Verdict

pass: A11Y-2 is resolved, and every button's label is inside its button at 200% text, measured in Chrome. axe finds no violation in 17 states, in either scheme. The open findings, A11Y-1, A11Y-3 and A11Y-4, are Low.
