# Architecture map — accessibility check

## Scope

The real dashboard, `lilcaddie view` of this branch, showing this repository's own map in Chrome. The states a person has to approve, or that need a failure, were made by changing the answer of `/api/architecture` on its way to the page; the page itself was never changed.

- The map of the application, of a package, of a module and of a file: `#/architecture` and the addresses under it.
- A feature; a part with nothing in it; a part that no longer exists.
- Everything at once: proposals that wait, an explanation, features, a walkthrough with and without a step chosen, advice, rules broken, met and not checked, with every list opened.
- The source not indexed; the first part being read; a part that cannot be read, with and without a part shown before.
- The guide and "How it works", where this change set the size of some text.

## Automated checks

| Tool                                            | Command                                                                                                                                                                                    | Screens                                                              | Standard    | Exit code | Violations                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ----------- | --------- | --------------------------------------------------------------------------- |
| axe-core 4.14.1, the copy `packages/viewer` has | `node check.mjs`, a script outside the repository that drives headless Chrome and calls `axe.run` with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` and `best-practice` | 14 states, each dark and light, at 1280 and 320 pixels wide: 56 runs | WCAG 2.2 AA | 1         | `target-size` in 26 runs: A11Y-2. By best practice alone: A11Y-3 and A11Y-6 |
| axe-core 4.14.1                                 | the same, without best practice                                                                                                                                                            | the first part being read, dark and light, at 1280                   | WCAG 2.2 AA | 0         | none                                                                        |

Axe left undecided: the name of the zoom buttons' box (A11Y-4), and the contrast of the slashes between names, which are hidden from screen readers, and of tabs scrolled half out of sight. The loop file sets no command, so the gate runs none.

## Keyboard

| Screen                                        | Reached everything                                                                                         | Order follows the screen | Focus always visible       | No trap                                            | Result |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------ | -------------------------- | -------------------------------------------------- | ------ |
| The map, 1280 wide, everything shown          | yes, 57 stops                                                                                              | yes                      | yes                        | Tab leaves at the end, Shift+Tab goes back         | pass   |
| The map at 320 and 390 wide, and at 200% zoom | yes                                                                                                        | yes                      | no: the first card, A11Y-1 | no trap                                            | fail   |
| A card, a step, a list                        | Enter opens the card and focus goes to the title of the new part; Space chooses a step; Enter opens a list | yes                      | yes                        | Back returns to the part before, its title focused | pass   |
| A part that cannot be read                    | "Try again" by Enter; focus then goes to the title of the part                                             | yes                      | yes                        | no trap                                            | pass   |

## Names and structure

| Screen                  | What I read from the accessibility tree                                                                                                                                                                                                                                                                                                                                                                          | Result                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| The map                 | One level-1 heading, the part's name; levels 2 and 3 below it with none skipped; the language is set. The diagram is named "Application: its parts, and what imports from what". A card says its name, kind, files and broken rules; a line says "73 files of lilcaddie import from @lilcaddie/core". Every button, link and list has a name, steps say whether they are pressed and lists whether they are open | pass                     |
| A step chosen           | The card is marked as the current step, and "lilcaddie is highlighted on the diagram." is announced                                                                                                                                                                                                                                                                                                              | pass                     |
| Being read, and refused | The first is a status and the second an alert, so both are announced. Refused before any part was shown, the page has no heading and no main part: A11Y-3                                                                                                                                                                                                                                                        | pass, with a low finding |

Checked besides: text against its background by axe; the lines, the focus ring and the edge of a broken card at 5.1 to 6.7 to 1 in both themes. A broken rule is said in words and not by colour alone. The page never scrolls sideways at 320 pixels or at 200% zoom; the row of tabs scrolls within itself. What dragging shows, Tab and the list of every part show too. Nothing flashes, and only the sign of loading moves.

## Findings

| ID     | Severity | WCAG          | Where                                                                 | Problem                                                                                                                                                                                                                                        | Resolution                                               |
| ------ | -------- | ------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| A11Y-1 | High     | 2.4.11, 2.4.7 | The first card of the diagram, `architecture_diagram.tsx`, `PartCard` | Focus moves the card to the middle of the diagram, and the page does not follow. Where the middle is below what is shown, as at 320 by 700 with the proposals above or at 200% zoom, the card with the focus cannot be seen until the next Tab | Open: scroll the card into view once it has moved        |
| A11Y-2 | Medium   | 2.5.8         | The link "React Flow" in the corner of the diagram                    | It is 52 by 12 pixels, less than 24 by 24, and too close to the zoom buttons                                                                                                                                                                   | Open: make the link 24 pixels high, clear of the buttons |
| A11Y-3 | Low      | 2.4.1         | The page where the first part cannot be read                          | No level-1 heading and no main part; axe reports it as best practice                                                                                                                                                                           | Open: give the page its title there                      |
| A11Y-4 | Low      | 4.1.2         | The box around the zoom buttons                                       | It has a label and no role, so the label may not be read. Each button has its own name                                                                                                                                                         | Open: give the box a role                                |
| A11Y-5 | Low      | 1.1.1         | The drawing of the product's sign, on every page                      | It is an image without a name and not hidden, beside the name in words. It was there before this change                                                                                                                                        | For a change of its own                                  |
| A11Y-6 | Low      | none          | The guide                                                             | Two banners with no names to tell them apart, by best practice alone. They were there before this change                                                                                                                                       | For a change of its own                                  |

## Verdict

fail: at 200% zoom and on a phone the first card can hold the focus out of sight, and one link is too small.
