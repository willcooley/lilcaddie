# Ticket hand-off — accessibility check

## Scope

The dialog "Hand T-12 to an agent", opened with the button "Hand to an agent" on the page of a ticket, `/tickets/{key}`, served by the built server on this machine and opened in installed Chrome, signed in as an administrator.

- **open**: the dialog as it opens
- **copied**: after the command was copied

The dialog has no empty state and no error of its own. It opens as before from the board and the ticket's panel. The change is its command and one paragraph; nothing else on a page is changed.

## Automated checks

| Tool                          | Command                                                                                                                         | Screens                         | Standard    | Exit code | Violations                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ----------- | --------- | ------------------------------------------------------------------ |
| axe-core of `packages/viewer` | `axe.run` in the page, by a script outside the repository, with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` | the dialog open, light and dark | WCAG 2.2 AA | 0         | none; `aria-hidden-focus` left undecided for 3 elements, see below |

axe leaves `aria-hidden-focus` to a person: whether the focus can reach something hidden from a screen reader while the dialog is open. Tab was pressed twice round the dialog and never left it.

## Keyboard

| Screen     | Reached everything                          | Order follows the screen  | Focus always visible      | No trap                                                      | Result |
| ---------- | ------------------------------------------- | ------------------------- | ------------------------- | ------------------------------------------------------------ | ------ |
| The dialog | yes: the command, Copy, Close and the cross | yes; the cross comes last | yes, a mark at every stop | Escape closes it and the focus returns to "Hand to an agent" | pass   |

## Names and structure

| Screen     | What I read from the accessibility tree                                                                                                                                                                     | Result |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| The dialog | A dialog named "Hand T-12 to an agent", described by its first sentences, which end "Run this in that checkout:"; a level-2 heading of that name; the command as code; the buttons "Copy" and "Close" twice | pass   |
| Copied     | "The command was copied." in a live status                                                                                                                                                                  | pass   |

Checked by measuring, in light and dark:

- Contrast of text in the dialog: 6.25 to 1 at the lowest.
- 320 and 768 pixels wide: the dialog fits and does not scroll sideways. At 320 the command scrolls inside its own bar, as code does, and Copy stays in view.
- 200% zoom: the dialog scrolls up and down inside itself, and not sideways.
- Pointer targets: 24 pixels high at the least. Nothing needs dragging, and nothing appears on hover.

Not checked: a real screen reader.

## Findings

| ID  | Severity | WCAG | Where | Problem | Resolution |
| --- | -------- | ---- | ----- | ------- | ---------- |

No findings.

## Verdict

pass: the tool finds no violation, and the keyboard, structure, contrast and zoom checks found no failure.
