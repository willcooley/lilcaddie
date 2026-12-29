# Live run status in Clubhouse — accessibility check

## Scope

The built server and page, on `localhost`, with a scratch database, in headless Chrome 160 on 2026-12-29, after the last change to the code. Made-up tickets and runs: one under way, one waiting for a person, one completed, one paused, one not heard from for five hours, one of twelve phases with a title of 199 characters.

| Name             | Screen and state                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| board            | `/board` with cards, one of them "Not heard from since"                                         |
| board-empty      | `/board` with no ticket                                                                         |
| board-behind     | `/board` where the server could not be reached: the status says since when it is not up to date |
| board-menu       | `/board` with the menu "Move" of a card open                                                    |
| board-dialog     | `/board` with the dialog of "Hand to an agent" open                                             |
| needs-you        | `/needs-you` with two tickets                                                                   |
| needs-you-empty  | `/needs-you` with none                                                                          |
| needs-you-behind | `/needs-you` where the server could not be reached                                              |
| ticket-quiet     | `/tickets/<key>` whose run is not heard from                                                    |
| ticket-behind    | `/tickets/<key>` where the server could not be reached                                          |
| ticket-editing   | `/tickets/<key>` being edited, with text not yet saved                                          |
| run-quiet        | the page of a run that is not heard from                                                        |

Not opened: the other pages of Clubhouse, which this change does not touch. No screen reader was run; what one is told was read from Chrome's accessibility tree.

## Automated checks

axe-core 4.14.1, the copy `packages/viewer` has, put into each page and run with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa`.

| Tool            | Command                                                 | Screens                                                | Standard    | Exit code                               | Violations |
| --------------- | ------------------------------------------------------- | ------------------------------------------------------ | ----------- | --------------------------------------- | ---------- |
| axe-core 4.14.1 | `axe.run(document, {runOnly: …})` by a script in Chrome | the 12 above, each in the light and in the dark scheme | WCAG 2.2 AA | none: run in the page, not as a program | none       |

On board-menu and board-dialog axe asks for one thing to be looked at by hand, `aria-hidden-focus`: the hidden stops at both ends of an open menu or dialog that send the focus back into it. Looked at below: they do.

An earlier run on the same day, before the last change, found `label-content-name-mismatch` on the Board: A11Y-1.

## Keyboard

Tab was pressed from the top of each screen until the focus came round.

| Screen                                                     | Reached everything | Order follows the screen | Focus always visible                | No trap                                                                                                                                              | Result           |
| ---------------------------------------------------------- | ------------------ | ------------------------ | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| board, board-behind (39 stops)                             | yes                | yes                      | yes, weakly on "New ticket": A11Y-2 | yes                                                                                                                                                  | pass, but A11Y-2 |
| needs-you (17), needs-you-behind (15)                      | yes                | yes                      | yes                                 | yes                                                                                                                                                  | pass             |
| ticket-quiet (23), ticket-behind (24), ticket-editing (25) | yes                | yes                      | yes                                 | yes                                                                                                                                                  | pass             |
| run-quiet (16)                                             | yes                | yes                      | yes                                 | yes                                                                                                                                                  | pass             |
| board-dialog                                               | yes                | yes                      | yes                                 | Opened with Enter, the focus goes into it and stays there over 8 presses of Tab. Escape closes it and the focus goes back to "Hand to an agent: T-4" | pass             |
| board-menu                                                 | yes                | yes                      | yes                                 | Opened with Enter, the arrow keys move in it. Escape closes it and the focus goes back to "Move T-2"                                                 | pass             |

By the keyboard alone a ticket was accepted on Needs you with "Accept as done: T-5"; the server then held it as done, and the focus was on "Needs you", the heading of the page.

When a page brings itself up to date the focus stays: a card that had it changed column by itself and still had it, and a field being typed in kept it and its text.

No control was found under the fixed header or the bar at the foot of the page when it had the focus.

## Names and structure

| Screen                                 | What I read from the accessibility tree                                                                                                                                                                         | Result |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| board, board-empty, board-behind       | One level-1 heading "Board", then the four columns at level 2. The buttons are named "Hand to an agent: T-4", "Accept as done: T-5" and "Move T-4". The bar of phases is a list whose items read "plan: passed" | pass   |
| board-menu, board-dialog               | A menu with menu items; the button says that it opens a menu and whether it is open. The dialog is named by its heading "Hand T-4 to an agent"                                                                  | pass   |
| needs-you, its empty and behind states | One level-1 heading "Needs you", each ticket at level 2                                                                                                                                                         | pass   |
| ticket-quiet, -behind, -editing        | One level-1 heading with the key and the title; the runs are a table with seven column headers; each field has its label                                                                                        | pass   |
| run-quiet                              | One level-1 heading "Run r_quiet", "Phases" at level 2, each phase at level 3                                                                                                                                   | pass   |

On all of them the title of the page names it, the language is `en`, and no button, link, field or picture is without a name. "This page could not be brought up to date…" comes in a status region that is there before it has a text, so that it is announced; its text says what the picture beside it means.

Measured beside this:

- **Contrast.** Every text on the 12 screens, in both schemes: the lowest is 5.52 to 1. "Not heard from since" and the state of a phase are words, not colour alone.
- **320 pixels wide, 768 pixels wide, and 200%** (640 by 400 pixels at twice the size): no screen scrolls sideways, and nothing leaves it.
- **Size of what is pressed.** Lower than 24 pixels are the key of a ticket on a card (22.6 by 20), the title of a card (176 by 22), the title of a ticket on Needs you (21 high) and links to a run (19 high). axe counts the room round each and finds it enough. They were so before this change.
- **Movement and time.** Nothing flashes, and nothing moves on for more than five seconds. No time limit is new.

## Findings

| ID     | Severity | WCAG   | Where                                                                                                                           | Problem                                                                                                                                                                                                                                                                                                                    | Resolution                                                                                                                    |
| ------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| A11Y-1 | Medium   | 2.5.3  | "Hand to an agent" and "Accept as done" on a card of the Board, "Accept as done" on Needs you                                   | They were named "Hand T-4 to an agent" and "Accept T-5 as done", so the words shown were not in the name, and whoever speaks what they see could not press them                                                                                                                                                            | Fixed before this check by T-64, and seen here to be gone                                                                     |
| A11Y-2 | Medium   | 1.4.11 | The filled button, as "New ticket" on the Board (`packages/ui/src/button.tsx`), so every page of Clubhouse and of the dashboard | With the focus it is marked by a ring at half strength: 2.27 to 1 in the light scheme and 2.6 to 1 in the dark one, where 3 to 1 is asked. Other buttons have the same ring, and besides it an edge of one pixel at 6.25 to 1, which is enough; on the filled button that edge has the button's own colour and is not seen | Left: it was there before, this change does not touch it, and it reaches both products. Told to the owner, as work of its own |

## Verdict

pass: no Critical or High finding is open and axe-core finds no violation; A11Y-2 is Medium, older than this change, and open.
