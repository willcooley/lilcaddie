# Clubhouse run documents — accessibility check

## Scope

A built server on this machine with a database of its own, a throwaway repository linked to it, and its runs sent by the built command line. Checked in the installed Chrome, signed in as the administrator.

- **A run's page**, `/checkouts/<checkout>/runs/<run>`, section "Documents": with five documents and two left out; with every document left out; while they load; and where they could not be read, with "Try again". Where none was received, by its picture and by the page's own axe test.
- **A document's page**, `/checkouts/<checkout>/runs/<run>/documents?file=<file>`: with a text, and where the server holds no such document.

The two pages have no dialog and no menu of their own.

## Automated checks

axe-core 4.14.1, which this repository already has, run in the page with `axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']}})`. The first two rows had its tag `best-practice` too.

| Tool                 | Command                                       | Screens                                                                                              | Standard    | Exit code | Violations                |
| -------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------- | --------- | ------------------------- |
| axe-core 4.14.1      | `axe.run`, as above                           | a run with documents; light and dark at 1280                                                         | WCAG 2.2 AA | 0         | none, none left undecided |
| axe-core 4.14.1      | `axe.run`, as above                           | a document, and one that is not there; light and dark at 1280                                        | WCAG 2.2 AA | 0         | none, none left undecided |
| axe-core 4.14.1      | `axe.run`, as above                           | a run with every document left out, with the documents loading, and with them not read; 1280 and 320 | WCAG 2.2 AA | 0         | none, none left undecided |
| vitest with axe-core | `pnpm --filter @lilcaddie/clubhouse-web test` | the section and the document's page, in jsdom, which measures no colour                              | WCAG 2.2 AA | 0         | none                      |

## Keyboard

| Screen                       | Reached everything                                                  | Order follows the screen | Focus always visible                         | No trap                            | Result |
| ---------------------------- | ------------------------------------------------------------------- | ------------------------ | -------------------------------------------- | ---------------------------------- | ------ |
| A run with documents         | yes: Runs, Checkout, each document in the list's order, Check again | yes                      | yes, a ring of 2 pixels in the accent colour | Tab leaves the page after the last | pass   |
| The same, documents not read | yes: Enter on Try again brought the list                            | yes                      | yes                                          | yes                                | pass   |
| A document                   | yes: Runs, then the run                                             | yes                      | yes                                          | Tab leaves the page after the last | pass   |

Enter on a document opened its page with the focus on its heading, and Enter on "Run …" there led back.

## Names and structure

| Screen                       | What I read from the accessibility tree                                                                                                                                                                                                         | Result |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| A run with documents         | One level-1 heading, the run. "Documents" at level 2 between "Approvals and exceptions" and "Phases", a list named "Documents" with a link for each file, named by the file. "Left out" at level 3, with a list of that name and no link in it. | pass   |
| A document                   | One level-1 heading, the file's name. A navigation "Way back" with "Runs" and "Run r\_…". The text in one block quote, its `<script>` and `<b>` read out as written. The window's title is "Document of run r\_… – Clubhouse".                  | pass   |
| A document that is not there | The same heading and way back, and an alert that says "The server holds no such document of this run."                                                                                                                                          | pass   |

Beyond both: the lowest contrast of a text is 5.56 to 1 in light and 6.62 in dark. Nothing scrolls sideways at 320 or 768 pixels, nor at 200%, and long names break. A link in the list is 20 pixels high, each with a row of 42 to itself, so that a circle of 24 about it meets no other. What is left out is told by its words and its place, not by colour. Nothing moves but the sign for loading, which was there before this change.

## Findings

| ID  | Severity | WCAG | Where | Problem | Resolution |
| --- | -------- | ---- | ----- | ------- | ---------- |

No findings.

## Verdict

pass: no violation and no failure was found.
