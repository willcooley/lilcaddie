# Clubhouse buttons at their old height, and a hint shown whole — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1 to AC-5 are the one button rule in `styles.scss`; AC-6 to AC-8 are the Repository field in `checkouts_page.ts` and the form's spacing in `styles.scss`; AC-9 follows from both. No conflicts. AC-8 was reworded during the investigation, keeping its id, since the field has no error of its own.
- spec.md against impact.md: every risk is covered by a criterion, a task below or a test. The risk that tests check a declared value while the laid-out height is wrong is covered by measuring in Chrome during the build. No conflicts.
- research.md against investigation.md: OPT-1, the recommended option, uses a token and an input that Material 22.3.2 has, both found in `node_modules`. It fits the convention of one named variable for a value with a meaning. No conflicts.
- Unknowns carried forward: whether `dynamic` moves the button at the default text size (T-2 is the task that holds AC-7 if it does), and what jsdom gives for the token in a computed style (settled when the tests are written).
- The documents use the same names: "the default text size", "text at 200%", "the hint", "the Repository field".
- plan-audit.md F-1, on T-2: measured in Chrome during the build, in one sitting, the distance from the Repository field's box to the top of "Make a link code" at the default text size is 35 px before the change and 35 px after it, at each of the five widths. So `.short-form` needed no new rule, and T-2 is ticked on that measurement. F-2 and F-3 are carried to verification and the final audit.

## Approach

Two units that share no file, so they can be built at the same time. U-1 is the stylesheet: the buttons' line height first, then the form's spacing, which is only needed if U-2's change moves the button at the default text size. U-2 is the one attribute on the Repository field. T-2 is measured after U-2 is in place, so in practice U-1's last task is done last; it depends on no code of U-2, only on seeing the page with it.

## Work units

### U-1 The page's styles

Files: `apps/clubhouse-web/src/styles.scss`
Depends on: none

- [x] T-1 [AC-1] [AC-2] [AC-3] [AC-4] [AC-5] Give every button's label Material's label line height, the system token `label-large-line-height`, under one named variable, leaving its `auto` height, least height and padding as they are in the existing `button[matButton]` rule (`apps/clubhouse-web/src/styles.scss`)
- [x] T-2 [AC-7] Hold the distance from the Repository field to the button below it, at the default text size, to what it was before, in the `.short-form` rule if the field's new sizing changes it (`apps/clubhouse-web/src/styles.scss`)

### U-2 The Repository field's hint

Files: `apps/clubhouse-web/src/app/checkouts_page.ts`
Depends on: none

- [x] T-3 [AC-6] [AC-8] [AC-9] Set the form field's own `subscriptSizing="dynamic"` on the Repository field, so the room under it follows the hint's lines (`apps/clubhouse-web/src/app/checkouts_page.ts`)
