# A component kit with no strings attached — investigation

## How it works today

The dashboard is one React page under `packages/viewer/src/web/`, entered at
`main.tsx` and bundled by `packages/viewer/scripts/bundle_web.mjs`: esbuild
bundles `main.tsx`, and the Tailwind command line compiles `app.css` into
`.tailwind/app.css`, which esbuild bundles with `fonts.css`. The palette is
not in the stylesheet: `bundle_web.mjs` writes `themeStylesheet()` from
`@lilcaddie/shared/theme` into the CSS as a banner, which defines `--paper`,
`--panel`, `--ink`, `--soft`, `--rule`, `--track`, `--accent`, `--proceed`,
`--caution`, `--danger` and `--unlit` for light and dark.

**The kit.** `src/web/ui/` holds 15 source files and one licence file. Every
source file opens with a comment saying it was ported from the former kit
and naming the upstream file. `ui/index.ts` re-exports all of them. The
files, and what each is built on:

- `button.tsx` — `Button` (a `react-aria-components` `Button`, or `Link` when
  given `href`), `ButtonUtility`, `CloseButton`. Sizes `xs|sm|md|lg`, seven
  colours, leading and trailing icons, a loading state.
- `badge.tsx` — `Badge`, `BadgeWithDot`, `BadgeWithIcon`: plain `span`s, no
  primitives. Three types, three sizes, five colours.
- `modal.tsx` — `ModalOverlay`, `Modal`, `Dialog`, and a re-export of
  `DialogTrigger`, all thin wrappers over `react-aria-components`.
- `tabs.tsx` — `Tabs`, `TabList`, `Tab`, `TabPanel` over
  `react-aria-components`, five visual types, manual keyboard activation.
- `table.tsx` — `TableCard`, `TableCardHeader`, `Table`, `TableHeader`,
  `TableHead`, `TableRow`, `TableCell`, and a re-export of `TableBody`, over
  `react-aria-components`' `Table` (a grid with row and cell focus).
- `input.tsx` — `Input`, `Label`, `HintText` over `TextField`, `Input`,
  `Label`, `Text` and `Group`.
- `select.tsx` — `NativeSelect`: the browser's own `select`, no primitives.
- `tooltip.tsx` — `Tooltip`, `TooltipTrigger` over `react-aria-components`.
- `empty_state.tsx`, `featured_icon.tsx`, `loading.tsx`, `nav.tsx` — exported
  but used by no page (see below).
- `cx.ts` — `cx` (a `tailwind-merge` instance extended with the `display-*`
  text sizes) and `sortCx`.
- `icon.ts` — `IconComponent`, `IconSource`, `renderIcon`.

**What the pages use.** 25 files under `src/web/` import from
`./ui/index.js`. Counting the files outside `ui/` that name each export: `cx`
18, `Button` 14, `Badge` 7, `Table`/`TableHeader`/`TableHead`/`TableRow`/
`TableCell` 5 each, `ModalOverlay`/`Modal`/`Dialog` 5 each, `TableCard` 3,
`Tabs`/`TabList`/`Tab`/`TabPanel` 2 each, `TableCardHeader` 2, `NativeSelect`
2, `CloseButton` 2, `Input` 1, `BadgeWithDot` 1, and the types `BadgeColor`
and `IconComponent` 1 each. Everything else the kit exports (`ButtonUtility`,
`BadgeWithIcon`, `Tooltip`, `EmptyState*`, `FeaturedIcon`,
`LoadingIndicator`, `ProgressBar`, `Sidebar`, `NavItem`, `NavSection`,
`MobileNavHeader`, `Label`, `HintText`, the `*_SIZES` tuples) is named by no
file outside `ui/`. `Tooltip` is used inside `ui/` by `button.tsx`,
`input.tsx` and `table.tsx`.

**Primitives used directly.** Four pages import `react-aria-components`
themselves rather than through the kit: `acting.tsx`, `glossary.tsx` and
`sandbox_page.tsx` take `Dialog`, `Heading`, `Modal`, `ModalOverlay`;
`palette.tsx` takes `Dialog`, `Modal`, `ModalOverlay`. Dialogs are opened by
state (`isOpen` on the overlay), not by a trigger component. `Tabs` is used in
`history.tsx` and `pages.tsx` with `type="button-gray"`-style lists and
`TabPanel`s keyed by id. Tables are used in `agents_page.tsx`, `history.tsx`,
`pages.tsx`, `teach_page.tsx` and `timeline.tsx`, always as static rows with
`aria-label`, `isRowHeader` on one column, `label` and `align` on heads; no
page passes `allowsSorting`, selection, or a `tooltip` on a head.

**Icons.** 18 files import `@untitledui/icons`: 12 pages and 6 kit files.
Pages take `Activity`, `AlertCircle`, `AlertTriangle`, `ArrowDown`,
`ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowUpRight`, `BookOpen01`, `Check`,
`CheckCircle`, `ChevronRight`, `Container`, `Copy01`, `Dataflow03`, `File06`,
`GitBranch01`, `Home03`, `InfoCircle`, `Moon01`, `Rows01`, `SearchLg`, `Sun`,
`XClose`. The kit takes `X`, `ChevronDown`, `SearchLg`, `Eye`, `EyeOff`,
`HelpCircle`, `InfoCircle`, `Menu02`, `Share04`, `ArrowDown`,
`ChevronSelectorVertical`. Icons are passed as components and given
`className`, `aria-hidden` and sometimes `data-icon`, `size` or
`strokeWidth`. `src/web/icons.tsx` holds lilcaddie's own drawings (`Logo`,
`StateIcon`) and imports nothing from the former kit.

**Theme.** `src/web/theme.css` is one `@theme` block. It sets fonts, text
sizes (`text-md`, `text-display-*`), radii, shadows (`shadow-xs`,
`shadow-xs-skeuomorphic` …), then lilcaddie's palette as colours
(`bg-paper`, `text-ink` …), then the former kit's colour names
(`--color-text-primary`, `--color-bg-brand-solid`, `--color-utility-*` …),
each given a value mixed from the palette, then per-property aliases
(`--background-color-primary`, `--text-color-tertiary`, `--ring-color-brand`
…) so that `bg-primary`, `text-tertiary`, `ring-brand` resolve. `.tsx` files
under `src/web/` use those names about 900 times; the commonest are
`text-tertiary` (172), `text-primary` (114), `text-secondary` (84),
`bg-primary` (55), `ring-secondary` (49), `border-secondary` (43).

`src/web/app.css` imports Tailwind with `source(none)`, `theme.css`, React
Flow's stylesheet and `drawings_e.css`; loads the plugins
`tailwindcss-react-aria-components` (variants such as `selected:`,
`group-invalid:`, `in-placement-top:`) and `tailwindcss-animate`
(`animate-in`, `fade-in`, `zoom-in-95` …); defines the `dark` variant on
`[data-theme='dark']`, and the utilities `scrollbar-hide` and
`transition-inherit-all`.

**Licence and documents.** `ui/LICENSE-untitled-ui.txt` is the MIT text;
`bundle_web.mjs` (lines 134–137) copies it to `web/` beside the built page,
as it copies each `LICENSE-*` under `src/web/fonts/`.
`packages/viewer/README.md` names the former kit at lines 107–108 and
431–445. `packages/viewer/package.json` lists `@untitledui/icons`,
`react-aria-components`, `tailwind-merge`, `tailwindcss-animate` and
`tailwindcss-react-aria-components` under `devDependencies`, each at an exact
version; `pnpm-lock.yaml` records them. `git grep -il untitled` finds the
name only in those places and in the `.tsx`/`.ts` files above: not in
`site/`, `docs/GUIDE.md`, `README.md` or `src/docs/`.

**Tests.** There is no `.test.tsx` under `src/web/`: nothing renders a
component in a test. The tests beside the page (`route.test.ts`,
`plain.test.ts`, `story.test.ts` …) cover the `.ts` logic. `axe-core` is a
`devDependency` of the viewer but no source, script or test under
`packages/viewer`, `apps` or `packages/testing` imports it; the only mention
in code is a string in `packages/harness/src/flows.test.ts`.

## Relevant code

- `packages/viewer/src/web/ui/*.tsx`, `ui/cx.ts`, `ui/icon.ts`,
  `ui/index.ts` — the kit to replace; `index.ts` is the one door the pages
  use.
- `packages/viewer/src/web/ui/LICENSE-untitled-ui.txt` — to remove, with a
  licence for the new source in its place.
- `packages/viewer/scripts/bundle_web.mjs` — copies that licence into the
  built page.
- `packages/viewer/src/web/theme.css` — where the former kit's colour names
  are defined from the palette.
- `packages/viewer/src/web/app.css` — the two Tailwind plugins and variants
  the kit's classes rely on.
- `packages/viewer/src/web/kit.tsx` — lilcaddie's own layout pieces
  (`Section`, `Row`, `RowList` …), built on `Badge`, `BadgeWithDot`, `cx`
  and seven icons; it is what most pages are made of and can be reused as
  it is.
- `packages/viewer/src/web/icons.tsx` — lilcaddie's own icons; reusable, not
  part of the former kit.
- Pages importing icons from the former kit: `activity_groups.tsx`,
  `agents_page.tsx`, `app.tsx`, `docs_page.tsx`, `documents.tsx`,
  `glossary.tsx`, `history.tsx`, `kit.tsx`, `pages.tsx`, `palette.tsx`,
  `run_page.tsx`, `sandbox_page.tsx`.
- Pages importing `react-aria-components` directly: `acting.tsx`,
  `glossary.tsx`, `palette.tsx`, `sandbox_page.tsx`.
- Pages using tables: `agents_page.tsx`, `history.tsx`, `pages.tsx`,
  `teach_page.tsx`, `timeline.tsx`. Pages using tabs: `history.tsx`,
  `pages.tsx`.
- The other files importing `./ui/index.js` (for `cx`, `Button`, `Badge`):
  `apps_page.tsx`, `fleet_page.tsx`, `limit_widgets.tsx`,
  `markdown_view.tsx`, `overview.tsx`, `run_graph.tsx`, `track.tsx`,
  `usage_widgets.tsx`, `work_page.tsx`, `workflow_page.tsx`.
- `packages/viewer/package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` —
  the dependencies; the workspace file sets `minimumReleaseAge: 10080` and an
  `onlyBuiltDependencies` list.
- `packages/viewer/README.md` — the section "The components and the theme"
  and the layout table.
- `packages/viewer/src/web/route.test.ts`, `plain.test.ts` — how this area is
  tested today: logic only.
- `@lilcaddie/shared/theme` (`THEME`, `themeStylesheet`) — the one source of
  the palette; unchanged by this work and to be reused.

## Constraints

- **(a) Grouping.** Source is grouped by the part of the product:
  `packages/viewer/src/web/` holds the whole page, `packages/viewer/src/docs/`
  the guide's content. Inside the page, files are one per page or concern
  (`run_page.tsx`, `sandbox_page.tsx`), with the kit apart in `ui/`.
- **(b) Tests.** A test sits beside the code it tests with `.test.ts`:
  `src/web/route.ts` and `src/web/route.test.ts`; `src/act.ts` and
  `src/act.test.ts`.
- **(c) Names.** Lower snake case with the extension for the kind:
  `run_graph_scene.ts`, `empty_state.tsx`. Imports name the `.js` file
  (`./ui/index.js`).
- **(d) Shared code.** Code used by more than one page lives in
  `src/web/kit.tsx` and `src/web/ui/`; code used by more than one package in
  `packages/shared` (`@lilcaddie/shared/theme`).
- **(e) Imports.** `viewer` imports `core` and `shared`; packages never
  import apps (`AGENTS.md`). Inside the page, pages import `ui/` and
  `kit.tsx`; `ui/` imports nothing from the pages.
- `AGENTS.md`: named exports only, `interface` for shapes, `readonly` props,
  no `any`, no `!`, unions from `as const` tuples, no inline lint-disable
  comment, `pnpm verify` exits 0 before "done". Adding or upgrading a
  dependency needs the owner's yes, package by package; an install that fails
  is reported, not worked around.
- The owner's standing rules for the dashboard (session memory, 2026-11-29):
  colours only through theme tokens, never a hex value or a stock Tailwind
  palette in a page; every page works from phone width up; controls come from
  one recognised kit, not hand-written ones.
- The kit's source is copied in, not installed, and is rewritten to this
  repository's rules (function declarations, read-only props, no default
  exports) so that lint passes.
- `app.css` uses `@import 'tailwindcss' source(none)` with one `@source`, so
  only classes written in `src/web/**/*.{ts,tsx}` are generated.
- `pnpm-workspace.yaml` refuses a package version published less than
  10,080 minutes (7 days) ago.
- The built page is served by the viewer's server from `packages/viewer/web/`
  and is covered by `packages/viewer/src/server.test.ts`, which was not read
  for what it asserts about files in `web/`.

## Unknowns

- Whether any of the 15 kit files came from the former kit's paid tier rather
  than its open repository. Each names an upstream path; comparing each to
  the open repository would settle it. Replacing them all makes it moot.
- What "the automated accessibility check the project already runs" (AC-15)
  is in practice: `axe-core` is installed for the viewer but nothing in the
  repository calls it. Earlier feature runs' `accessibility.md` files would
  show how it was run by hand; they were not read.
- Whether `server.test.ts` or any other test names `LICENSE-untitled-ui.txt`
  or counts the files in `web/`. A search for the file name in tests found
  nothing, but the tests were not run in this phase, because this checkout
  has no `node_modules` yet.
- Whether the open kit's source, as published today, compiles under this
  repository's TypeScript and lint rules without changes. It was not fetched
  in this phase.
- Which primitive library the open kit's components would sit on here, and
  the exact packages and versions that needs. That is a choice for the
  design, and each package needs the owner's yes.
- Whether the former kit's colour names in `theme.css` (about 900 uses in
  pages) count as "the former kit" for AC-1 and AC-3. They are names, not
  code, and do not contain the kit's name; the spec does not say.
