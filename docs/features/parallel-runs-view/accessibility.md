# Runs beside each other, and one page for them all — accessibility check

## Scope

The one screen this change touches: the viewer's first page ("Now"),
section "Going now, in every checkout". Opened in a real browser from
`lilcaddie view` run in this worktree, against this machine's real
records: five live runs in five checkouts of one application, four of
them waiting on a person.

- With content, dark theme, 1,025 pixels wide.
- With content, light theme, 320 pixels wide.
- A row followed with the keyboard to the run's page under its own
  checkout, and back.

Not opened: the section with no live run anywhere, and with a checkout
that could not be read. This machine's records have neither state, and
making them needs a second viewer on throwaway repositories; they are
held by unit tests of the words shown, not by this check.

## Automated checks

| Tool            | Command                                                                                               | Screens                             | Standard                           | Exit code | Violations                                                                             |
| --------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------- | --------- | -------------------------------------------------------------------------------------- |
| axe-core 4.14.1 | `axe.run(document)` with the rules tagged wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice | Now, with rows, dark, 1,025 px wide | WCAG 2.2 AA and axe best practices | —         | 0. 39 rules passed. Before the fix: 1, `label-content-name-mismatch`, serious (A11Y-3) |
| axe-core 4.14.1 | the same                                                                                              | Now, with rows, light, 320 px wide  | WCAG 2.2 AA and axe best practices | —         | 0. 39 rules passed                                                                     |

The owner chose axe-core; it is now a development dependency of
`packages/viewer`. It was run inside the real page, with five live runs
listed, from a build of this worktree made after the last change. The
page allows scripts from its own address only, so axe was served beside
the page by a pass-through on another local port that changes nothing
else. There is no exit code: axe ran as a call in the page, not as a
command, and the loop file still sets no command.

One check was left for a person in the dark run (`color-contrast` on a
"·" between two words, too short for axe to judge); it is decoration,
marked `aria-hidden`, and the contrast of the words beside it is
measured below.

## Keyboard

| Screen                       | Reached everything                          | Order follows the screen             | Focus always visible                                        | No trap                                                     | Result |
| ---------------------------- | ------------------------------------------- | ------------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------- | ------ |
| Now, "Going now" (with rows) | yes: each row is one link, Tab reaches each | yes: top row to bottom row, as drawn | yes: a solid outline of about 2 pixels around the whole row | Enter opens the run's page under its checkout; Back returns | pass   |

## Names and structure

| Screen                       | What I read from the accessibility tree                                                                                                                                                                                                                                                                                                                                                                        | Result |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Now, "Going now" (with rows) | The page has its language (`en`) and a title. One level-1 heading; the section is a region named "Going now, in every checkout" with a level-2 heading of the same words and the count; inside it a list named "Runs going now, in every checkout" with one item per run; each item is a link whose name is the row's own words: standing, goal, workflow and phase, where to act, application, branch, folder | pass   |

Checked beside those:

- Contrast of every text in a row against its background. Dark theme:
  from 5.24 to 1 (the folder) to 14.53 to 1 (the goal). Light theme: from
  4.52 to 1 (the folder) to 15.83 to 1. All at or above 4.5 to 1.
- "Waiting on you" is said in words and with an icon, not by colour
  alone.
- At 320 pixels wide nothing is cut off and the page does not scroll
  sideways; a long folder path wraps.
- Each row is far larger than 24 by 24 pixels. Nothing moves, flashes,
  appears on hover or has a time limit.

## Findings

| ID     | Severity | WCAG  | Where                                      | Problem                                                                                                                                                                                          | Resolution                                                                                                                                                                                                                                                                                           |
| ------ | -------- | ----- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A11Y-1 | Low      | —     | The check itself                           | Axe was run by hand in the page, not by a command the gate can run again; the empty state and the "could not be read" notice were not opened.                                                    | Open: a command for the gate is a change of its own                                                                                                                                                                                                                                                  |
| A11Y-2 | Medium   | 3.2.4 | Now, the level-1 heading above the section | The heading said "Nothing needs you, and 1 run is working." while the section below it listed four runs that waited on a person. The heading spoke of this checkout only and did not say so.     | Fixed (review R-7): where a run waits elsewhere the heading says "in this checkout" and how many wait in the others. Read in the real page: "Nothing needs you in this checkout, and 1 run is working. 1 run waits on you in another checkout.", with one run waiting elsewhere in the list below it |
| A11Y-3 | High     | 2.5.3 | Now, the "Go to…" button in the side bar   | Axe, serious: the button showed "Go to… Ctrl K" but was named "Go to a workflow, a run or a topic of the guide". The button is older than this change, and is on the screen this change touches. | Fixed (review R-8): the button has no `aria-label`, so its name is what it shows; the longer words are its `title`. Axe run again: no violation. The name itself was not read with a screen reader                                                                                                   |

## Verdict

pass: no Critical or High finding is open. Axe finds no violation on the
screen in either theme or width, and the keyboard pass, the
accessibility tree and the contrast pass. A11Y-1 stays open as Low.
