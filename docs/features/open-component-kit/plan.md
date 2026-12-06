# A component kit with no strings attached — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code.
  AC-1, AC-2 and AC-4 land in `src/web/ui/`, the page files and
  `package.json`; AC-3 and AC-5 to AC-8 in the README, the licence file and
  `bundle_web.mjs`; AC-9 to AC-12 in `theme.css` and `app.css`; AC-13 to
  AC-25 in the kit and the pages. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a
  task below. The change to tables (a grid becomes a plain table) is a
  behaviour the impact analysis names; AC-16 holds because no table has a
  control only arrow keys could reach. No conflicts.
- research.md against investigation.md: the recommended option, OPT-2, fits
  the conventions found: the kit stays copied source in `src/web/ui/`, ported
  to the repository's rules, behind `ui/index.ts`. The owner agreed on
  2026-12-05 to `@base-ui/react` 1.9.0, `lucide-react` 1.83.0 and
  `class-variance-authority` 0.7.1. No conflicts.
- Names: the documents use "the former kit", "the open kit" and "the
  dashboard" alike. No conflicts.
- Unknowns carried forward: (1) AC-15's "automated accessibility check the
  project already runs" is `axe-core`, installed but called by no script; it
  is run by hand in the accessibility phase. (2) Whether the former kit's
  colour names count as the former kit: this plan treats them as part of it
  and replaces them, because the open kit's source uses its own names and
  two of them (`primary`, `secondary`) mean something else in the former
  kit's vocabulary, so the two cannot live side by side. (3) Whether the
  open kit's source compiles under this repository's rules: it is ported by
  hand, as the investigation found the present kit was.
- R-3: answered in the tests phase by four tests of `SortHead` and `RowPick`; the code does not change.
- R-4: answered in the tests phase by two tests of the scrolling areas; the code does not change.
- R-5: dealt with beside T-51: the heading keeps its hidden text and loses `title`.
- R-6: left; `architecture.md` cannot be changed in these phases, and the audit says that the runs table sorts and the agents tables pick a row.
- R-7: left, as the review recommends: the lists give their types their values.
- R-8: left to the verify phase, where both dialogs are opened by hand.

## Approach

The dependencies and the theme come first, because the kit cannot compile
without its packages and cannot be seen without its colour names. The kit is
written next, behind the same door (`ui/index.ts`). The pages move last and
in one unit, because each page changes for all three reasons at once (kit
props, icons, colour names) and no page is shared with another unit. The
README is independent and can be written at any time. U-1 and U-2 can be
built at the same time, and U-5 beside any of them; U-3 needs U-1 and U-2;
U-4 needs U-3.

## Work units

### U-1 Dependencies, licence and bundle

Files: `packages/viewer/package.json`, `pnpm-lock.yaml`, `packages/viewer/scripts/bundle_web.mjs`, `packages/viewer/src/web/ui/LICENSE-shadcn-ui.txt`, `packages/viewer/src/web/ui/LICENSE-untitled-ui.txt`
Depends on: none

- [x] T-1 [AC-4] Remove `@untitledui/icons`, `react-aria-components` and `tailwindcss-react-aria-components` from `devDependencies` (`packages/viewer/package.json`)
- [x] T-2 [AC-1] [AC-2] Add `@base-ui/react` 1.9.0, `lucide-react` 1.83.0 and `class-variance-authority` 0.7.1 to `devDependencies`, each at that exact version (`packages/viewer/package.json`)
- [x] T-3 [AC-4] Run `pnpm install` so the lockfile records the change (`pnpm-lock.yaml`)
- [x] T-4 [AC-8] Add the open kit's MIT licence text, as its repository publishes it (`packages/viewer/src/web/ui/LICENSE-shadcn-ui.txt`)
- [x] T-5 [AC-3] Delete the former kit's licence file (`packages/viewer/src/web/ui/LICENSE-untitled-ui.txt`)
- [x] T-6 [AC-8] Copy `LICENSE-shadcn-ui.txt` beside the built page in place of the former kit's licence (`packages/viewer/scripts/bundle_web.mjs`)

### U-2 Theme

Files: `packages/viewer/src/web/theme.css`, `packages/viewer/src/web/app.css`
Depends on: none

- [x] T-7 [AC-9] [AC-11] [AC-12] Replace the former kit's colour names with the open kit's (`background`, `foreground`, `card`, `popover`, `primary`, `secondary`, `muted`, `destructive`, `border`, `input`, `ring` and their `-foreground` partners), each defined from the palette variables `themeStylesheet()` writes (`packages/viewer/src/web/theme.css`)
- [x] T-8 [AC-9] Add lilcaddie's own names for the shades the open kit has no name for: a stronger and a fainter text, and a strong shade of each of accent, proceed, caution and danger for text on a tint (`packages/viewer/src/web/theme.css`)
- [x] T-9 [AC-10] Keep the font, text-size, radius and shadow definitions as they are, removing only the shadow the former kit's buttons used (`packages/viewer/src/web/theme.css`)
- [x] T-10 [AC-1] Remove the `tailwindcss-react-aria-components` plugin line (`packages/viewer/src/web/app.css`)
- [x] T-11 [AC-17] Keep the page-wide `:focus-visible` outline in the accent colour (`packages/viewer/src/web/app.css`)

### U-3 The kit

Files: `packages/viewer/src/web/ui/index.ts`, `packages/viewer/src/web/ui/cx.ts`, `packages/viewer/src/web/ui/icon.ts`, `packages/viewer/src/web/ui/button.tsx`, `packages/viewer/src/web/ui/badge.tsx`, `packages/viewer/src/web/ui/card.tsx`, `packages/viewer/src/web/ui/dialog.tsx`, `packages/viewer/src/web/ui/input.tsx`, `packages/viewer/src/web/ui/label.tsx`, `packages/viewer/src/web/ui/native_select.tsx`, `packages/viewer/src/web/ui/table.tsx`, `packages/viewer/src/web/ui/tabs.tsx`, `packages/viewer/src/web/ui/modal.tsx`, `packages/viewer/src/web/ui/select.tsx`, `packages/viewer/src/web/ui/tooltip.tsx`, `packages/viewer/src/web/ui/empty_state.tsx`, `packages/viewer/src/web/ui/featured_icon.tsx`, `packages/viewer/src/web/ui/loading.tsx`, `packages/viewer/src/web/ui/nav.tsx`
Depends on: U-1, U-2

- [x] T-12 [AC-1] Delete the former kit's files that no page uses: `empty_state.tsx`, `featured_icon.tsx`, `loading.tsx`, `nav.tsx`, `tooltip.tsx` (`packages/viewer/src/web/ui/empty_state.tsx`, `packages/viewer/src/web/ui/featured_icon.tsx`, `packages/viewer/src/web/ui/loading.tsx`, `packages/viewer/src/web/ui/nav.tsx`, `packages/viewer/src/web/ui/tooltip.tsx`)
- [x] T-13 [AC-1] Rewrite `cx.ts` as the class-merging helper alone, keeping `cx` on `tailwind-merge` with the `display-*` text sizes it already knows (`packages/viewer/src/web/ui/cx.ts`)
- [x] T-14 [AC-2] Rewrite `icon.ts` to say an icon is a component taking `className`, as `lucide-react` icons are (`packages/viewer/src/web/ui/icon.ts`)
- [x] T-15 [AC-1] [AC-16] [AC-17] Rewrite `Button` from the open kit's `button` on `@base-ui/react/button`, with its variants and sizes, a visible focus ring, and a link form through `render` (`packages/viewer/src/web/ui/button.tsx`)
- [x] T-16 [AC-1] [AC-9] Rewrite `Badge` from the open kit's `badge`, adding `success` and `warning` variants in lilcaddie's proceed and caution colours (`packages/viewer/src/web/ui/badge.tsx`)
- [x] T-17 [AC-1] Add `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardAction` and `CardContent` from the open kit's `card`, for the frame the tables sit in (`packages/viewer/src/web/ui/card.tsx`)
- [x] T-18 [AC-18] [AC-19] [AC-20] Add `Dialog`, `DialogContent`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription` and `DialogClose` from the open kit's `dialog` on `@base-ui/react/dialog`, which traps focus, closes on Escape and returns focus (`packages/viewer/src/web/ui/dialog.tsx`)
- [x] T-19 [AC-23] Give the dialog's own close button the name "Close" for a screen reader (`packages/viewer/src/web/ui/dialog.tsx`)
- [x] T-20 [AC-1] Delete `modal.tsx`, which `dialog.tsx` replaces (`packages/viewer/src/web/ui/modal.tsx`)
- [x] T-21 [AC-1] Rewrite `Input` from the open kit's `input` (`packages/viewer/src/web/ui/input.tsx`)
- [x] T-22 [AC-1] Add `Label` from the open kit's `label` (`packages/viewer/src/web/ui/label.tsx`)
- [x] T-23 [AC-1] Add `NativeSelect` and `NativeSelectOption` from the open kit's `native-select` (`packages/viewer/src/web/ui/native_select.tsx`)
- [x] T-24 [AC-1] Delete `select.tsx`, which `native_select.tsx` replaces (`packages/viewer/src/web/ui/select.tsx`)
- [x] T-25 [AC-13] [AC-14] Rewrite `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead` and `TableCell` from the open kit's `table`, keeping its scrolling container so a wide table scrolls inside itself (`packages/viewer/src/web/ui/table.tsx`)
- [x] T-26 [AC-22] Add `TableRowHead`, a body cell that is a row's header, so each row keeps the header it has today (`packages/viewer/src/web/ui/table.tsx`)
- [x] T-27 [AC-16] Rewrite `Tabs`, `TabsList`, `TabsTrigger` and `TabsContent` from the open kit's `tabs` on `@base-ui/react/tabs`, switching on Enter or Space as today (`packages/viewer/src/web/ui/tabs.tsx`)
- [x] T-28 [AC-1] Export the new kit, and nothing of the former kit, from the one door (`packages/viewer/src/web/ui/index.ts`)
- [x] T-49 [R-1] Add `ButtonLink`, an `a` drawn in the button's classes with no `role` (`packages/viewer/src/web/ui/button.tsx`)
- [x] T-50 [R-2] Delete `CardAction`, `CardContent`, `DialogHeader` and `DialogFooter`, which nothing uses (`packages/viewer/src/web/ui/card.tsx`, `packages/viewer/src/web/ui/dialog.tsx`)

### U-4 The pages

Files: `packages/viewer/src/web/kit.tsx`, `packages/viewer/src/web/acting.tsx`, `packages/viewer/src/web/activity_groups.tsx`, `packages/viewer/src/web/agents_page.tsx`, `packages/viewer/src/web/app.tsx`, `packages/viewer/src/web/apps_page.tsx`, `packages/viewer/src/web/diagram.tsx`, `packages/viewer/src/web/docs_page.tsx`, `packages/viewer/src/web/documents.tsx`, `packages/viewer/src/web/fleet_page.tsx`, `packages/viewer/src/web/glossary.tsx`, `packages/viewer/src/web/history.tsx`, `packages/viewer/src/web/icons.tsx`, `packages/viewer/src/web/limit_widgets.tsx`, `packages/viewer/src/web/markdown_view.tsx`, `packages/viewer/src/web/overview.tsx`, `packages/viewer/src/web/pages.tsx`, `packages/viewer/src/web/palette.tsx`, `packages/viewer/src/web/run_graph.tsx`, `packages/viewer/src/web/run_page.tsx`, `packages/viewer/src/web/sandbox_page.tsx`, `packages/viewer/src/web/teach_page.tsx`, `packages/viewer/src/web/timeline.tsx`, `packages/viewer/src/web/track.tsx`, `packages/viewer/src/web/usage_widgets.tsx`, `packages/viewer/src/web/visuals.tsx`, `packages/viewer/src/web/work_page.tsx`, `packages/viewer/src/web/workflow_page.tsx`, `packages/viewer/src/web/drawings_e.css`, `packages/viewer/src/web/index.html`
Depends on: U-3

- [x] T-29 [AC-2] Import every icon from `lucide-react` in the 12 page files that import the former kit's icons, choosing for each the icon of the same meaning (`packages/viewer/src/web/kit.tsx`, `packages/viewer/src/web/activity_groups.tsx`, `packages/viewer/src/web/agents_page.tsx`, `packages/viewer/src/web/app.tsx`, `packages/viewer/src/web/docs_page.tsx`, `packages/viewer/src/web/documents.tsx`, `packages/viewer/src/web/glossary.tsx`, `packages/viewer/src/web/history.tsx`, `packages/viewer/src/web/pages.tsx`, `packages/viewer/src/web/palette.tsx`, `packages/viewer/src/web/run_page.tsx`, `packages/viewer/src/web/sandbox_page.tsx`)
- [x] T-30 [AC-9] [AC-11] [AC-12] Replace every colour name of the former kit in every page file with the open kit's name or lilcaddie's own for the same colour, by one written mapping applied to all of them (`packages/viewer/src/web/*.tsx`, `packages/viewer/src/web/drawings_e.css`, `packages/viewer/src/web/index.html`)
- [x] T-31 [AC-21] Move each of the 28 buttons to the new `Button`'s props, keeping its label, its action and its disabled and loading states (`packages/viewer/src/web/acting.tsx`, `packages/viewer/src/web/activity_groups.tsx`, `packages/viewer/src/web/agents_page.tsx`, `packages/viewer/src/web/apps_page.tsx`, `packages/viewer/src/web/documents.tsx`, `packages/viewer/src/web/glossary.tsx`, `packages/viewer/src/web/history.tsx`, `packages/viewer/src/web/overview.tsx`, `packages/viewer/src/web/pages.tsx`, `packages/viewer/src/web/run_graph.tsx`, `packages/viewer/src/web/run_page.tsx`, `packages/viewer/src/web/sandbox_page.tsx`, `packages/viewer/src/web/teach_page.tsx`, `packages/viewer/src/web/work_page.tsx`)
- [x] T-32 [AC-23] Give every button that shows only an icon an `aria-label` (`packages/viewer/src/web/agents_page.tsx`, `packages/viewer/src/web/documents.tsx`, `packages/viewer/src/web/glossary.tsx`)
- [x] T-33 [AC-22] Move each badge to the new `Badge`'s variants, keeping its text and the meaning of its colour (`packages/viewer/src/web/kit.tsx`, `packages/viewer/src/web/apps_page.tsx`, `packages/viewer/src/web/docs_page.tsx`, `packages/viewer/src/web/fleet_page.tsx`, `packages/viewer/src/web/work_page.tsx`)
- [x] T-34 [AC-18] [AC-19] [AC-20] Move the five dialogs from `react-aria-components` to the kit's `Dialog`, each still opened and closed by the state it has today (`packages/viewer/src/web/acting.tsx`, `packages/viewer/src/web/documents.tsx`, `packages/viewer/src/web/glossary.tsx`, `packages/viewer/src/web/palette.tsx`, `packages/viewer/src/web/sandbox_page.tsx`)
- [x] T-35 [AC-21] Move the two text fields of the confirmation dialog to `Label` with `Input`, keeping each label and hint (`packages/viewer/src/web/acting.tsx`)
- [x] T-36 [AC-21] Move the three selects to `NativeSelect` with `NativeSelectOption`, keeping each label and its options (`packages/viewer/src/web/pages.tsx`, `packages/viewer/src/web/sandbox_page.tsx`)
- [x] T-37 [AC-22] Move every table to the new table parts inside a `Card`, keeping every column, its heading, its alignment and its row header (`packages/viewer/src/web/agents_page.tsx`, `packages/viewer/src/web/history.tsx`, `packages/viewer/src/web/pages.tsx`, `packages/viewer/src/web/teach_page.tsx`, `packages/viewer/src/web/timeline.tsx`)
- [x] T-38 [AC-13] [AC-14] Keep each table's minimum width inside its scrolling container, so the page itself never scrolls sideways (`packages/viewer/src/web/history.tsx`, `packages/viewer/src/web/pages.tsx`)
- [x] T-39 [AC-16] [AC-21] Move the two sets of tabs to `Tabs`, `TabsList`, `TabsTrigger` and `TabsContent`, keeping each tab, its count and its panel (`packages/viewer/src/web/history.tsx`, `packages/viewer/src/web/pages.tsx`)
- [x] T-40 [AC-24] Leave every empty message's wording as it is while its container moves to the new colour names (`packages/viewer/src/web/kit.tsx`)
- [x] T-41 [AC-25] Leave every loading mark's `role="status"` and its words as they are (`packages/viewer/src/web/kit.tsx`)
- [x] T-42 [AC-15] Fix whatever `axe-core` reports on any page after the move (`packages/viewer/src/web/*.tsx`)
- [x] T-43 [AC-26] Run `pnpm format`, then `pnpm verify`, until it exits 0 (`packages/viewer/src/web/*.tsx`)
- [x] T-51 [R-1] Draw the four buttons that go to an address with `ButtonLink` (`packages/viewer/src/web/apps_page.tsx`, `packages/viewer/src/web/glossary.tsx`, `packages/viewer/src/web/work_page.tsx`)

### U-5 The package's document

Files: `packages/viewer/README.md`
Depends on: none

- [x] T-44 [AC-5] Name shadcn/ui as the source of the controls in the layout table and in "The components and the theme", with how to add another component (`packages/viewer/README.md`)
- [x] T-45 [AC-6] State that shadcn/ui is under the MIT licence, kept beside the copied source (`packages/viewer/README.md`)
- [x] T-46 [AC-7] State that the icons are Lucide's, under the ISC licence (`packages/viewer/README.md`)
- [x] T-47 [AC-3] Remove every mention of the former kit (`packages/viewer/README.md`)
- [x] T-48 [AC-9] Describe the colour names a page may use after the change (`packages/viewer/README.md`)
