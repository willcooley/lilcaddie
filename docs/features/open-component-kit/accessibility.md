# A component kit with no strings attached — accessibility check

## Scope

The dashboard as built from this change (commit `3b66de0` plus the uncommitted
review fixes), served by `lilcaddie view` from the worktree's own build on this
repository's real data, in Chromium at 1280 by 800 and at 320 by 700, in the
light theme and the dark theme. Every page the change touches, by address:

- `#/` (Now), `#/work` (This repository), `#/runs`, `#/workflows`,
  `#/workflows/feature`, `#/decisions`, `#/prompts`, `#/activity`, `#/usage`,
  `#/docs`, `#/agents`, `#/sandbox`, `#/teach`, `#/fleet`, `#/apps`, `#/inbox`,
  `#/report`.
- A run's page, `#/runs/r_mxb2bhel1a522a`, with each of its four tabs chosen
  (Decisions, Prompts, Ledger, Tool calls).
- The glossary dialog (the Glossary button in the header).
- The go-to dialog (the "Go to…" button, and Ctrl+K).
- Empty states: `#/agents` (no messages), `#/sandbox` (no sandbox runs) and
  the empty cards on `#/`.

Not opened, so not checked: the dialog that asks before an action, the
sandbox clean-up dialog and the document dialog. The viewer offers their
buttons only to a viewer a person started at a terminal, and this one was
started by an agent; that guard is deliberate, so they could not be reached.
No page in this data shows an error, so no error state was checked.

## Automated checks

| Tool                                  | Command                                                                                                                             | Screens                                                              | Standard    | Exit code                        | Violations |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------- | -------------------------------- | ---------- |
| axe-core (the viewer's own copy)      | `axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})` in the page, per screen | all 17 pages, the run page and its 4 tabs, both dialogs; light theme | WCAG 2.2 AA | n/a (in-page call; no exit code) | none       |
| axe-core (the viewer's own copy)      | the same                                                                                                                            | all 17 pages, the run page and its 4 tabs, both dialogs; dark theme  | WCAG 2.2 AA | n/a (in-page call; no exit code) | none       |
| The loop file's accessibility command | none set (the gate's command is empty)                                                                                              | none                                                                 | n/a         | not run                          | n/a        |

axe-core was injected into each page through a local proxy that serves the
copy already in the viewer's dependencies; nothing was installed. axe-core is
called from the page, so there is no exit code; the count of violations is the
result. One earlier run, made right after switching the theme in a tab the
pane was not showing, reported `color-contrast` on every page because it read
the colours mid-switch (dark text on the light background). Each page scanned
again after the switch had finished gave none, in both themes; that run is
recorded under Findings as a false positive.

## Keyboard

| Screen                                              | Reached everything | Order follows the screen | Focus always visible | No trap                                                                                                                                                                | Result |
| --------------------------------------------------- | ------------------ | ------------------------ | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Every page (header, sidebar, section tabs, content) | yes                | yes                      | yes                  | yes; no `tabindex` above 0 on any page; the page's scrolling area and long commands are reachable (`tabindex="0"`)                                                     | pass   |
| `#/runs` (the runs table)                           | yes                | yes                      | yes                  | yes; Enter on a column heading sorts by it and `aria-sort` changes (Workflow none → ascending); Enter on a row's button opens the run                                  | pass   |
| Run page tabs                                       | yes                | yes                      | yes                  | yes; Tab reaches the chosen tab, arrows move between tabs without changing the panel, Space or Enter chooses (D-8), Tab then moves into the panel                      | pass   |
| Glossary dialog                                     | yes                | yes                      | yes                  | focus moves to its Close button on open; Tab and Shift+Tab cycle Close → the list → "Every term" inside it; Escape closes it and focus returns to Glossary             | pass   |
| Go-to dialog                                        | yes                | yes                      | yes                  | focus moves into the search box on open; Tab and Shift+Tab stay inside (13 controls); Escape closes it, but focus goes to the page body, not back to "Go to…" (A11Y-1) | fail   |

Focus marks were read from the computed style after a real Tab: a 2 pixel
outline in the accent colour on plain controls, and a 3 pixel ring in the
accent colour at half strength on the kit's buttons and link buttons.

## Names and structure

| Screen              | What I read from the accessibility tree                                                                                                                                                                                                                                                                                                     | Result |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Every page          | One level-1 heading; one `main`; navigation landmarks for the sidebar and the section tabs; `lang="en"`; no button or link without a name (checked by script on each page)                                                                                                                                                                  | pass   |
| `#/runs`            | The table has column headers; five sortable headings each carry `aria-sort` (Started "descending", the rest "none") and hold a button named for the column; each row's button is named with the run's goal                                                                                                                                  | pass   |
| Run page            | A `tablist` of four `tab`s, the chosen one `aria-selected="true"`, its `tabpanel` labelled by it; the ledger table is named                                                                                                                                                                                                                 | pass   |
| `#/usage`, run page | Each data table has a name                                                                                                                                                                                                                                                                                                                  | pass   |
| `#/` and `#/docs`   | `#/` has one table and `#/docs` five without a name. The one on `#/` is the token chart's "as a table" version, inside a fold whose summary names it ("…, as a table"), and the chart's own label points to it; the five on `#/docs` are the guide's tables, written in Markdown. Each has column headers, so a screen reader can read them | pass   |
| Glossary dialog     | `dialog` named "What the words mean" by its title, described by its subtitle; the close button is named "Close"                                                                                                                                                                                                                             | pass   |
| Go-to dialog        | `dialog` named "Go to a workflow, a run or a topic of the guide"; the search box has the same name                                                                                                                                                                                                                                          | pass   |
| Icons               | Every icon beside a word is `aria-hidden`; every button that shows only an icon has an `aria-label` (also held by a test)                                                                                                                                                                                                                   | pass   |

## Findings

| ID     | Severity | WCAG   | Where                                                         | Problem                                                                                                                                                                                                                                                                                                                                                                                    | Resolution                                                                                                                                                                                                             |
| ------ | -------- | ------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A11Y-1 | Medium   | 2.4.3  | Go-to dialog, `packages/viewer/src/web/palette.tsx`           | Closing the dialog with Escape leaves focus on the page body, not on "Go to…" (or on what had focus when Ctrl+K opened it). The search box takes focus through `autoFocus` before Base UI notes what had focus, so Base UI hands focus back to the search box, which is gone. Before the change react-aria noted it first and focus returned. This breaks AC-20, and the change caused it. | Open. Not fixed in this phase. The fix belongs to `implement`: give `DialogContent` `initialFocus` pointing at the search box in place of `autoFocus`. The verify phase holds AC-20 and must send the run back for it. |
| A11Y-2 | Medium   | 1.4.10 | Empty cards on `#/` at 320 pixels wide (`Empty` in `kit.tsx`) | The message under an empty card's title is wider than the card (up to 448 pixels in 288) and is cut off on the right. The layout classes are the same as before this change, which changed only the text colour.                                                                                                                                                                           | Already there before this change. Recorded, not fixed here; it needs its own run.                                                                                                                                      |
| A11Y-3 | n/a      | 1.4.3  | Every page, one axe-core run in the light theme               | `color-contrast` reported on every page: light-theme text measured against the dark background. That run was made while the theme was still switching, in a tab the pane was not showing. Scanned again after the switch had finished, every page had no violation in either theme.                                                                                                        | False positive.                                                                                                                                                                                                        |

## Verdict

pass: axe-core finds no WCAG 2.2 AA violation on any screen in either theme,
and no Critical or High finding is open. Two Medium findings are open: A11Y-1,
a focus regression that breaks AC-20 and must go back to `implement` from the
verify phase, and A11Y-2, which was already there before this change.
