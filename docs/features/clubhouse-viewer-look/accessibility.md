# Clubhouse in the viewer's look — accessibility check

## Scope

Every screen the restyle changed, which is every screen Clubhouse has, on the server built from this worktree serving the page built from it after the last change, against a scratch PostgreSQL. Two servers ran side by side: one with company sign-in through a stand-in OpenID Connect provider (an administrator, a member named in one project, a member named in none), and one with a reader key. The data was made through the page's own calls and by real lilcaddie checkouts sending signed records.

53 states, each reached by its address or by keyboard from the one before:

- Sign in: with company sign-in; after the server failed; with a key; after a refused key.
- The frame, on every page: the navigation bar with its icons and the new scheme control; at 320 wide folded and unfolded; the Account menu open.
- Projects: empty; help open; the Make a project form; with projects; after a 500; as a member; as a member of none; as the reader key.
- A project's page: with its sections; help open; Add a repository; Add a person; a refused address; a row's Actions menu open; the Remove dialog; after a removal; an empty project; an unknown project; as a member.
- Repositories: empty; the Link a checkout form; with checkouts; the link code shown; as a member; as a member of none; as the reader key.
- A checkout's page: with runs; Revoke asked; revoked; an unknown checkout; as a member; as the reader key.
- Runs: empty; with runs; the server unreachable; as a member; as a member of none; as the reader key.
- A run's page: passed; checked again; waiting for a person; failed; an unknown run; as a member; as the reader key.

They were measured in the dark and the light scheme, at 1280 and 320 pixels wide and with the browser's text at 200%, except where noted under Automated checks. The link code is replaced by x's before anything is recorded.

## Automated checks

axe-core, the copy `apps/clubhouse-web` already depends on, was put into each state over the DevTools protocol in headless Chrome 160. The loop file sets no accessibility command, so the gate runs none.

| Tool     | Command                                                                                                                                             | Screens                                                                                              | Standard    | Exit code | Violations |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------- | --------- | ---------- |
| axe-core | `axe.run` with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`, driven by `node check.mjs`, company sign-in, dark and light schemes | 45 states; a few, such as the folded and unfolded bar, only at the widths where they exist or differ | WCAG 2.2 AA | 0         | none       |
| axe-core | the same, sign-in with a key, dark and light schemes                                                                                                | 8 states                                                                                             | WCAG 2.2 AA | 0         | none       |

axe left these undecided:

- color-contrast on empty text fields ("Element has no value") and on fields and menu items under an open overlay ("background color could not be determined because it is overlapped"). Measured by hand below.
- aria-hidden-focus while the Remove dialog is open: A11Y-3.

## Keyboard

Every screen was walked with Tab and Shift+Tab at 1280 and at 320 in the dark scheme; menus, the dialog and the disclosures were opened and closed with Enter, the arrow keys, Home, End and Escape. In the light scheme, eleven pages were walked with Tab at 1280 and a menu item was focused. The outline is 2 px thick everywhere. Its weakest contrast is 6.16 to 1 in the dark scheme and 6.25 to 1 on the pages of the light one. No control was without it. There is no fixed header or footer.

| Screen                                | Reached everything | Order follows the screen                                              | Focus always visible                                                                                         | No trap                                                                                                                                             | Result            |
| ------------------------------------- | ------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Navigation bar, Pages button (320)    | yes                | yes; with the bar unfolded, Tab goes from Runs up to Account (A11Y-2) | yes                                                                                                          | yes; Enter folds and unfolds it and the focus stays on Pages; following a link moves the focus to the new page's heading                            | pass, with A11Y-2 |
| Scheme control                        | yes                | yes, last in the header                                               | yes                                                                                                          | yes                                                                                                                                                 | pass              |
| Account menu                          | yes                | yes                                                                   | yes: the item has a 2 px outline, 6.16 to 1 on the menu                                                      | yes; Escape closes it and returns the focus to Account; Tab closes it and moves on to the scheme control                                            | pass              |
| Projects                              | yes                | yes                                                                   | yes                                                                                                          | yes; Make a project moves the focus into its field; Try again moves it to the heading                                                               | pass              |
| A project's page and its Actions menu | yes                | yes                                                                   | yes, menu item included: 6.16 to 1 dark, 6.73 to 1 light                                                     | yes; Add moves the focus into its field; after a refusal it stays in the field                                                                      | pass              |
| Remove dialog                         | yes                | yes                                                                   | yes                                                                                                          | yes; it opens on Cancel; Tab and Shift+Tab stay inside; Cancel returns the focus to the Actions button; Remove moves it to the Repositories heading | pass              |
| Repositories and Link a checkout      | yes                | yes                                                                   | yes                                                                                                          | yes; the button keeps the focus and unfolds the form below it                                                                                       | pass              |
| A checkout's page and Revoke          | yes                | yes                                                                   | yes                                                                                                          | yes; "No, keep it linked" returns the focus to Revoke; "Yes, revoke this checkout" moves it to the note that says so                                | pass              |
| Runs                                  | yes                | yes                                                                   | yes; at 320 the area of the table is taller than the window, so its middle is out of view when it is reached | yes                                                                                                                                                 | pass              |
| A run's page                          | yes                | yes                                                                   | yes                                                                                                          | yes; Check again keeps the focus and says what it found                                                                                             | pass              |
| Sign in                               | yes                | yes                                                                   | yes                                                                                                          | yes; a refused key leaves the focus in the field; Try again moves it to the heading                                                                 | pass              |

## Names and structure

Read from the running page and from Chrome's accessibility tree. For 18 states the tree was also read from the page as it was before this change, on the same server and data: the roles and names are the same and in the same order, and the scheme control is the one thing added.

| Screen                | What I read                                                                                                                                                                                                    | Result            |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Every signed-in page  | A banner, a navigation landmark "Main" and a main; one level-1 heading and no level skipped; a title that names the page; the language `en`; `aria-current="page"` on the link of the page's area.             | pass              |
| Scheme control        | A button named for what it does: "Use the light scheme" on a dark page, "Use the dark scheme" on a light one.                                                                                                  | pass              |
| Icons                 | Every one is hidden from the tree. The control beside it keeps the name it had, which holds its visible words.                                                                                                 | pass              |
| Pages button (320)    | A button "Pages" that says whether it is expanded.                                                                                                                                                             | pass              |
| Account and row menus | The triggers say they open a menu and whether it is open; "Actions" is named for its row, "Actions for acme/old". The menu itself has no name (A11Y-1); its items are named as shown.                          | pass, with A11Y-1 |
| Projects              | Each project's name is a link; what needs attention and each run's state are text in the sentence, badge or not.                                                                                               | pass              |
| A project's page      | Landmark "Way back"; each section has a level-2 heading; the dialog is an alertdialog named "Remove acme/old?" and described by its sentence; "acme/old was removed from this project." is read from a status. | pass              |
| Repositories          | The checkouts of each repository are a table with column headers; the link code comes in a status.                                                                                                             | pass              |
| A checkout's page     | Landmark "Way back"; the runs are a table with column headers; Revoke says whether it is expanded.                                                                                                             | pass              |
| Runs                  | One table with column headers; the empty page says what belongs there.                                                                                                                                         | pass              |
| A run's page          | Landmark "Way back"; the state comes first; "Checked again …" is read from a status.                                                                                                                           | pass              |
| Refusals              | A refused address and a refused key are each read as an alert.                                                                                                                                                 | pass              |
| Sign in               | A banner and a main; one level-1 heading "Sign in".                                                                                                                                                            | pass              |

What neither of the passes above shows:

- Contrast of text: the lowest is 5.99 to 1 in the dark scheme and 5.13 to 1 in the light, over every text on every state. The lowest name of a control is 6.64 and 5.52. The outline of a text field is 6.74 and 5.81.
- The edge of an outlined button is 1.19 to 1.36 to 1 where it was measured: A11Y-4.
- Nothing is told by colour alone: each state and mark is a word in its badge, the current page's item is underlined as well as coloured, and links are underlined.
- At 320 wide, and at 200% text at 320, no page scrolls sideways and no text is cut off. What overlaps is an open menu over the page below it, which is meant to.
- Pointer targets: every button is at least 24 by 24. Some links are lower: A11Y-5.
- Nothing is dragged, nothing appears on hover alone, nothing flashes, and there is no time limit. Under reduced motion no animation runs longer than a hundredth of a second.

## Findings

| ID     | Severity | WCAG   | Where                                                              | Problem                                                                                                                                            | Resolution                                                                                                                                                                                                                                                              |
| ------ | -------- | ------ | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A11Y-1 | Low      | 4.1.2  | The Account menu and each row's Actions menu                       | The menu has no accessible name; its trigger and items have.                                                                                       | Open. It was so before this change, and the redesign's check recorded it.                                                                                                                                                                                               |
| A11Y-2 | Low      | 2.4.3  | The unfolded navigation bar at 320 wide                            | Tab goes from Runs, the last link of the bar, up to Account in the row above.                                                                      | Open. It was so before this change; the order is that of the header and keeps its meaning.                                                                                                                                                                              |
| A11Y-3 | Low      | 4.1.2  | The Remove dialog: the page behind it and the focus trap's anchors | axe leaves aria-hidden-focus undecided: what is hidden from the tree holds controls that can take the focus.                                       | False positive: the walk shows that Tab and Shift+Tab never leave the dialog.                                                                                                                                                                                           |
| A11Y-4 | Low      | 1.4.11 | Outlined buttons: Actions, Cancel, Revoke, Check again, Try again  | Their edge has 1.19 to 1.36 to 1 against what is around it, under 3 to 1. It is the edge the viewer gives the same button.                         | False positive: 1.4.11 asks 3 to 1 of what is needed to find the control, and here its words do that, at 5.52 to 1 or more. A person with low vision sees the words without the frame.                                                                                  |
| A11Y-5 | Low      | 2.5.8  | The links to runs in the latest runs; the links under "Way back"   | They are 15 to 20 pixels high. Two runs' links are 8.9 px apart at 1280, which leaves their centres 23.9 px apart, a tenth of a pixel short of 24. | False positive: a run's link stands in a sentence ("r_… acme/shop: Completed, marked signed."), which 2.5.8 excepts, and the links under "Way back" have the room it asks for around them. axe's own rule for this passes. More room would be kinder on a touch screen. |

No Critical, High or Medium finding. Of the redesign's two Medium ones, the outline of a menu item (its A11Y-1) is put right by this change. The other, where Tab from the Account menu left the focus on the page's body (its A11Y-2), was not seen here: Tab moves on to the scheme control.

Not checked:

- The keyboard walk in the light scheme at 320 wide, and with Shift+Tab: the light walk was with Tab, at 1280.
- Moving between the items of a menu: each menu holds one.
- A second page of runs: there were too few.
- What a screen reader says aloud: the tree was read, no screen reader was run.
- The fields that were refused do not say so themselves (`aria-invalid`). That finding is older, and the specification leaves it out.

## Verdict

pass: axe found no violation in any of the 53 states in either scheme, everything can be done with the keyboard with the focus always marked, and the findings that are open are Low.
