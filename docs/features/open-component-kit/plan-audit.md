# A component kit with no strings attached — plan audit

## Spec coverage

| Criterion | Tasks                                                       | Covered? |
| --------- | ----------------------------------------------------------- | -------- |
| AC-1      | T-2, T-10, T-12, T-13, T-15, T-16, T-17, T-20 to T-24, T-28 | yes      |
| AC-2      | T-2, T-14, T-29                                             | yes      |
| AC-3      | T-5, T-47                                                   | yes      |
| AC-4      | T-1, T-3                                                    | yes      |
| AC-5      | T-44                                                        | yes      |
| AC-6      | T-45                                                        | yes      |
| AC-7      | T-46                                                        | yes      |
| AC-8      | T-4, T-6                                                    | yes      |
| AC-9      | T-7, T-8, T-16, T-30, T-48                                  | yes      |
| AC-10     | T-9                                                         | yes      |
| AC-11     | T-7, T-30                                                   | yes      |
| AC-12     | T-7, T-30                                                   | yes      |
| AC-13     | T-25, T-38                                                  | yes      |
| AC-14     | T-25, T-38                                                  | yes      |
| AC-15     | T-42                                                        | yes      |
| AC-16     | T-15, T-27, T-39                                            | yes      |
| AC-17     | T-11, T-15                                                  | yes      |
| AC-18     | T-18, T-34                                                  | yes      |
| AC-19     | T-18, T-34                                                  | yes      |
| AC-20     | T-18, T-34                                                  | yes      |
| AC-21     | T-31, T-35, T-36, T-39                                      | yes      |
| AC-22     | T-26, T-33, T-37                                            | yes      |
| AC-23     | T-19, T-32                                                  | yes      |
| AC-24     | T-40                                                        | yes      |
| AC-25     | T-41                                                        | yes      |
| AC-26     | T-43                                                        | yes      |

Risks in the impact analysis: a lost control or piece of information is
covered by T-31 to T-39 and the verify phase; a wrongly mapped colour by T-7,
T-8 and T-30; a class that no longer exists by T-30; the dialog's focus by
T-18 and T-34; the three new dependencies by T-2 (exact versions) and by the
architecture's rule that only `ui/` imports them; the surviving name by T-5
and T-47; the page's size by the verify phase; the seven-day rule by T-3.

## Architecture conformance

All tasks conform. Each file a task creates (`LICENSE-shadcn-ui.txt`,
`card.tsx`, `dialog.tsx`, `label.tsx`, `native_select.tsx`) has a line under
"File placement" at the same path naming an existing file it copies. D-1 to
D-9 each have tasks: D-1 in T-2; D-2 in T-13 (keeps `cx`) and the absence of
any task adding those packages; D-3 in T-7 and T-30; D-4 and D-5 in T-7 and
T-8; D-6 in T-25 and T-26; D-7 in T-15 to T-27; D-8 in T-27; D-9 in T-13.
No task writes again what the investigation lists as existing: `cx`,
`icons.tsx`, `kit.tsx`'s layout pieces and `themeStylesheet()` are kept and
called. The data flow names where outside data is checked (`client.ts`,
`src/api.ts`) and where a caller is judged (`src/act.ts`), and that no step
adds a loop over data of uncontrolled size.

## Findings

| ID  | Severity | Where                                     | Problem                                                                                                                                                                                               | Recommendation                                                                                                                                       |
| --- | -------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-1 | Minor    | plan.md T-30, T-42, T-43                  | The files are given as `packages/viewer/src/web/*.tsx`, a pattern, where other tasks name each file. The unit's `Files:` line does name each one.                                                     | Read the pattern as the files in U-4's `Files:` line; tick the task when all of them are done.                                                       |
| F-2 | Minor    | plan.md U-4 `Files:`                      | `icons.tsx`, `diagram.tsx`, `visuals.tsx`, `drawings_e.css` and `index.html` are listed because they may hold one of the former kit's colour names; the investigation did not confirm that each does. | If the mapping finds nothing to change in one of them, leave it untouched and say so in the audit.                                                   |
| F-3 | Minor    | spec.md AC-15, AC-21, AC-22; plan.md T-42 | Three criteria are decided by a person's look at every page and by `axe-core` run by hand, because the repository has no browser test runner and adding one is not in this work.                      | Do the page-by-page comparison in the verify phase and the `axe-core` run in the accessibility phase, and record both as evidence with their output. |
| F-4 | Minor    | architecture.md D-6; plan.md T-25         | The table stops being a grid, which changes what arrow keys do inside a table. The spec's AC-16 and AC-21 still hold, but the owner has not been told in so many words.                               | Tell the owner in the final report.                                                                                                                  |

## Verdict

pass: there is no Critical or Important finding; the four Minor ones are
notes for the building and checking phases.
