# Fuller proof on the page of a run — accessibility check

## Scope

The page of a run, `/checkouts/{checkout}/runs/{run}`, served by the built server on this machine and opened in installed Chrome, signed in as an administrator. Five states of it, each a record sent to that server:

- **with acts**: three waivers, a break-glass, a change let through and an approval, sent at the level `full`
- **without the words**: the same run, sent at the level `results`
- **no act**: a run still going whose required check failed
- **not known**: a held record that can no longer be read, made so in the scratch database
- **many acts**: 251 acts with long texts

The change adds no control, dialog or menu. The bars of phases elsewhere look as before, and only what they say of a phase can differ, so they were not checked again here.

## Automated checks

| Tool                          | Command                                                                                                                         | Screens                         | Standard    | Exit code | Violations                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ----------- | --------- | ----------------------------- |
| axe-core of `packages/viewer` | `axe.run` in the page, by a script outside the repository, with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` | all five states, light and dark | WCAG 2.2 AA | 0         | none, and none left undecided |

## Keyboard

| Screen          | Reached everything | Order follows the screen | Focus always visible                       | No trap                               | Result |
| --------------- | ------------------ | ------------------------ | ------------------------------------------ | ------------------------------------- | ------ |
| All five states | yes, 15 stops each | yes                      | yes, a mark at every stop and none covered | Tab goes round the page and out of it | pass   |

## Names and structure

| Screen            | What I read from the accessibility tree                                                                                                                                                                                                                                                                                    | Result |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| With acts         | One level-1 heading "Run r_story". "Approvals and exceptions" is a level-2 heading over a list of that name; each act is an item with its own level-3 heading, such as "Waiver for the check grep:no-todo". How it stands, when, by whom and in which phase follow as text; who settled a waiver is a list named "Settled" | pass   |
| Without the words | The same, and the sentence that notes, reasons and files are not shown                                                                                                                                                                                                                                                     | pass   |
| No act, not known | The heading and the sentence; no empty list                                                                                                                                                                                                                                                                                | pass   |
| Many acts         | How many there are and how many are shown is said before the list                                                                                                                                                                                                                                                          | pass   |

Checked by measuring, in light and dark:

- Contrast of text: 5.52 to 1 at the lowest.
- Colour alone: a waiver's standing and a check's result are words. "advice not met" has a mark of another shape than "failed".
- 320 and 768 pixels wide, and 200% zoom: no sideways scrolling and nothing outside the window.
- Pointer targets: none under 24 by 24 pixels. Nothing needs dragging, and nothing appears on hover.

Not checked: a real screen reader.

## Findings

| ID  | Severity | WCAG | Where | Problem | Resolution |
| --- | -------- | ---- | ----- | ------- | ---------- |

No findings.

## Verdict

pass: the tool finds no violation in any state, and the keyboard, structure, contrast and zoom checks found no failure.
