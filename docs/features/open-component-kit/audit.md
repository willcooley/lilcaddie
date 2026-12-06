# A component kit with no strings attached — audit

## Traceability

Tasks are from `plan.md` (the coverage table of `plan-audit.md`, and T-49 to
T-51 added after the review). Tests are named as in `tests.md`. Where
`tests.md` says a criterion is decided by hand in a browser (its "End to end"
section), that recorded check stands as the test, as `plan-audit.md` F-3
agreed. "Verified by" points to the criterion's row in `verification.md`,
"Functional checks".

| Criterion | Tasks                                                       | Tests                                                                                                                                                                                                                                                                                              | Verified by                                                                                                                                                                                                                                                          | Met? |
| --------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| AC-1      | T-2, T-10, T-12, T-13, T-15, T-16, T-17, T-20 to T-24, T-28 | `open_kit.test.ts`: "contains no code from the former kit…", "keeps the primitive libraries inside the kit's folder", "loads no Tailwind plugin…"; `kit.test.tsx` "the button", "the badge", "the table"                                                                                           | verification.md, AC-1: 0 matches in both built pages                                                                                                                                                                                                                 | yes  |
| AC-2      | T-2, T-14, T-29                                             | `open_kit.test.ts` "takes every icon from the open kit's icon set"                                                                                                                                                                                                                                 | verification.md, AC-2: every kit icon is Lucide; the rest are lilcaddie's own drawings                                                                                                                                                                               | yes  |
| AC-3      | T-5, T-47                                                   | `open_kit.test.ts` "is in no tracked file outside the features' own records"                                                                                                                                                                                                                       | verification.md, AC-3: `git grep` exit 1                                                                                                                                                                                                                             | yes  |
| AC-4      | T-1, T-3                                                    | `open_kit.test.ts` "lists no package published by the former kit's vendor"                                                                                                                                                                                                                         | verification.md, AC-4                                                                                                                                                                                                                                                | yes  |
| AC-5      | T-44                                                        | `open_kit.test.ts` "names the open kit as the source of the controls"                                                                                                                                                                                                                              | verification.md, AC-5: README line 431                                                                                                                                                                                                                               | yes  |
| AC-6      | T-45                                                        | `open_kit.test.ts` "states the licence of the open kit"                                                                                                                                                                                                                                            | verification.md, AC-6: README line 439                                                                                                                                                                                                                               | yes  |
| AC-7      | T-46                                                        | `open_kit.test.ts` "states the licence of the icon set"                                                                                                                                                                                                                                            | verification.md, AC-7: README line 441                                                                                                                                                                                                                               | yes  |
| AC-8      | T-4, T-6                                                    | `open_kit.test.ts` "holds the open kit's licence text beside the copied source", "copies the open kit's licence beside the built page"                                                                                                                                                             | verification.md, AC-8                                                                                                                                                                                                                                                | yes  |
| AC-9      | T-7, T-8, T-16, T-30, T-48                                  | `open_kit.test.ts` "gives the open kit's colour names values from lilcaddie's own palette", "defines no colour as a literal…", "defines none of the former kit's colour names", "uses none of the former kit's colour names in a page"; `kit.test.tsx` destructive, success, warning, panel colour | verification.md, AC-9: 18 screenshots in both themes                                                                                                                                                                                                                 | yes  |
| AC-10     | T-9                                                         | `open_kit.test.ts` "sets the page's text in the typeface the dashboard uses today"                                                                                                                                                                                                                 | verification.md, AC-10: Inter on all 18 pages                                                                                                                                                                                                                        | yes  |
| AC-11     | T-7, T-30                                                   | `open_kit.test.ts` "follows light and dark from one switch on the page"; end to end, every page in dark                                                                                                                                                                                            | verification.md, AC-11: `data-theme="dark"` on every page from the system setting                                                                                                                                                                                    | yes  |
| AC-12     | T-7, T-30                                                   | The same; end to end, every page in light                                                                                                                                                                                                                                                          | verification.md, AC-12                                                                                                                                                                                                                                               | yes  |
| AC-13     | T-25, T-38                                                  | `kit.test.tsx` "scrolls inside itself, so a wide table never widens the page"; end to end, every page at 375                                                                                                                                                                                       | verification.md, AC-13: width 375 on all 18 pages                                                                                                                                                                                                                    | yes  |
| AC-14     | T-25, T-38                                                  | The same; end to end, every page at 1280                                                                                                                                                                                                                                                           | verification.md, AC-14: width 1280 on all 18 pages                                                                                                                                                                                                                   | yes  |
| AC-15     | T-42                                                        | End to end: axe-core on every page (accessibility phase)                                                                                                                                                                                                                                           | verification.md, AC-15: 0 violations in 36 scans; accessibility.md, "Automated checks"                                                                                                                                                                               | yes  |
| AC-16     | T-15, T-27, T-39, T-49, T-51                                | `kit.test.tsx` "is a control the keyboard can reach…", "holds a button the keyboard can press…", "lets the keyboard reach…" (two); end to end, the keyboard pass                                                                                                                                   | verification.md, AC-16; accessibility.md, "Keyboard"                                                                                                                                                                                                                 | yes  |
| AC-17     | T-11, T-15                                                  | `kit.test.tsx` "shows a visible focus mark when it has keyboard focus"; `open_kit.test.ts` "keeps a visible focus mark on every control, in the accent colour"                                                                                                                                     | verification.md, AC-17: `runs-sortfocus-1280-light.png`                                                                                                                                                                                                              | yes  |
| AC-18     | T-18, T-34                                                  | End to end, the keyboard pass                                                                                                                                                                                                                                                                      | verification.md, AC-18; accessibility.md, "Keyboard", both dialogs                                                                                                                                                                                                   | yes  |
| AC-19     | T-18, T-34                                                  | End to end, the keyboard pass                                                                                                                                                                                                                                                                      | verification.md, AC-19: Ctrl+K then Escape closes the go-to dialog                                                                                                                                                                                                   | yes  |
| AC-20     | T-18, T-34                                                  | End to end, the keyboard pass                                                                                                                                                                                                                                                                      | verification.md, AC-20: **fail**. Closing the go-to dialog leaves focus on the page body (accessibility.md A11Y-1)                                                                                                                                                   | no   |
| AC-21     | T-31, T-35, T-36, T-39                                      | `kit.test.tsx` "the form controls" (two); end to end, every page compared with the dashboard before the change                                                                                                                                                                                     | verification.md, AC-21: same controls on all 18 pages, old against new                                                                                                                                                                                               | yes  |
| AC-22     | T-26, T-33, T-37, T-49, T-51                                | `kit.test.tsx` "shows the text it is given", "is the browser's own table…", "keeps each row's header…", "shows its title", "is a link, and is not called a button", "says whether its row is the chosen one", "says which way the table is sorted…"; end to end, every page compared               | verification.md, AC-22: same text on all 18 pages                                                                                                                                                                                                                    | yes  |
| AC-23     | T-19, T-32                                                  | `open_kit.test.ts` "gives every control that shows only an icon a name"                                                                                                                                                                                                                            | verification.md, AC-23                                                                                                                                                                                                                                               | yes  |
| AC-24     | T-40                                                        | `kit.test.tsx` "shows the same empty message it showed before the change"                                                                                                                                                                                                                          | verification.md, AC-24: the same words old and new                                                                                                                                                                                                                   | yes  |
| AC-25     | T-41                                                        | `open_kit.test.ts` "announces each loading mark the pages had before the change"                                                                                                                                                                                                                   | verification.md, AC-25: **fail**. The page loading mark (`Loading` in `app.tsx`) and "Reading the record…" are in no status region, so a screen reader is not told of them. The test holds the status regions there were; it does not hold this criterion as written | no   |
| AC-26     | T-43                                                        | End to end: `pnpm verify`                                                                                                                                                                                                                                                                          | verification.md, AC-26: exit 0                                                                                                                                                                                                                                       | yes  |

## Deviations

From the plan and the architecture:

- **The tables (architecture D-6).** D-6 says no table in the dashboard sorts,
  selects or holds a control in a row. The runs table sorts, the runs table's
  rows open a run, and the two agents tables pick a row. The work kept all
  three: `SortHead` puts a button in each sortable heading with `aria-sort`,
  and `RowPick` puts a button in each row, with `aria-pressed` where a row is
  picked. The tables are no longer a grid, so the arrow keys no longer move
  between cells (`plan-audit.md` F-4). D-6 and the "Components" list of
  `architecture.md` no longer describe what was built. Review finding R-6.
- **Buttons that go to an address.** The architecture gives `Button` a
  `render` prop for this. Drawn that way, a link was announced as a button
  (review R-1), so a part was added, `ButtonLink` in `ui/button.tsx` (T-49,
  T-51), which the architecture does not list.
- **Parts left out.** `CardAction`, `CardContent`, `DialogHeader` and
  `DialogFooter` were ported and then deleted, since nothing used them
  (review R-2, T-50). `architecture.md` speaks of "`Card` and its parts" and
  "`Dialog` and its parts" without naming them, so it still holds.
- **Three new Tab stops.** The page's scrolling area, a command too long for
  its line, and the glossary's list each take `tabindex="0"`, so a keyboard
  can scroll them (review R-4). The plan does not mention them.
- **Focus on closing a dialog (architecture "Data flow", step 6).** It says
  Base UI returns focus to the control that had it. For the go-to dialog it
  does not: the search box's `autoFocus` takes focus before Base UI notes what
  had it, so focus ends on the page body (accessibility A11Y-1; AC-20 not
  met).
- **Files `plan-audit.md` F-2 asked about.** `diagram.tsx` and `visuals.tsx`
  changed (colour names); `icons.tsx` and `drawings_e.css` did not, and
  neither did the page's `index.html`.
- **Criteria decided by hand.** AC-11 to AC-22 and AC-26 rest wholly or
  partly on checks made in a browser and recorded, not on automated tests,
  because the repository has no browser test runner (`tests.md`, "End to
  end"; `plan-audit.md` F-3).
- **A gate that does not read a verdict.** The verify phase recorded AC-20 and
  AC-25 as "fail", and its skill says the run then returns to `implement`;
  its gates passed and the run moved here instead. The skill and the loop
  disagree; this audit does not decide which is right.

Every review finding (`review.md`, second visit: approve):

- R-1 (Important): closed. `ButtonLink`, used in the four places; two tests.
- R-2 (Important): closed. The four unused parts are deleted.
- R-3 (Important): closed. Four tests hold `aria-sort`, the heading's button
  and `aria-pressed`.
- R-4 (Important): closed. Two tests hold `tabindex="0"`.
- R-5 (Minor): closed. `title` removed; the hidden text stays.
- R-6 (Minor): recorded here, as the review asked (the first deviation above).
- R-7 (Minor): left as it is, as the review recommended.
- R-8 (Minor): not resolved. The review asked for the Ask and sandbox
  clean-up dialogs to be opened by hand in the verify phase. They could not
  be: the viewer offers their buttons only to a viewer a person started at a
  terminal, and this one was started by an agent.

Security (`security.md`): SEC-1 (Low), Gitleaks' `generic-api-key` rule on
minified build output, is a false positive; the owner chose to add
`.gitleaksignore` with its two fingerprints.

Accessibility (`accessibility.md`): A11Y-1 (Medium), the go-to dialog's focus
on closing, is open and is why AC-20 is not met. A11Y-2 (Medium), an empty
card's message clipped at 320 pixels, was there before this change and is
open. A11Y-3 was a false positive.

Verification (`verification.md`): visual findings V-1 (R4, the same as
A11Y-2) and V-2 (R10, running text at 13.125 pixels) are Important and were
both there before this change; the visual review does not pass.

## Verdict

fail: AC-20 is not met because closing the go-to dialog does not return
focus, a regression this change made, and AC-25 is not met as written
because the pages' loading marks are not announced, as before the change.
