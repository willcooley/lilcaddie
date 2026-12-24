# Clubhouse in the viewer's look — investigation

## How it works today

**The viewer's look.** The viewer (`packages/viewer/src/web`) is React with
Tailwind 4.3.5, Base UI 1.9.0 and lucide-react 1.83.0
(`packages/viewer/package.json:35-55`).

- **Colours.** They come from lilcaddie's one theme, `THEME` in
  `packages/shared/src/theme.ts:18-45`: eleven named colours (paper, panel,
  ink, soft, rule, track, accent, proceed, caution, danger, unlit) for light
  and dark. `themeStylesheet()` (`theme.ts:82-88`) writes them as CSS custom
  properties:
  - the light ones on `:root`;
  - the dark ones under `prefers-color-scheme: dark` unless
    `data-theme='light'`;
  - the dark ones again under `:root[data-theme='dark']`.
- **How the colours reach the page.** The viewer's build puts that text at
  the top of its stylesheet as a banner
  (`packages/viewer/scripts/bundle_web.mjs:82-84`); nothing is injected at
  run time.
- **Choosing a scheme.** `app.tsx:134-143` reads a choice kept in
  `localStorage` under `lilcaddie.theme`, and with none follows the system's
  preference, also as it changes (`app.tsx:249`, `:315-325`). It sets
  `data-theme` on `<html>` (`app.tsx:326-337`).
- **The switch.** It is a button at the foot of the sidebar showing a sun or
  a moon, named "Use the light theme" / "Use the dark theme"
  (`app.tsx:703-715`).
- **Further tokens.** `theme.css` adds:
  - `--on-accent`, `--solid` and `--overlay` (`:1-8`);
  - the font stacks (`:11-20`);
  - a text scale from xs 12 px to display-md 36 px, in steps of the
    0.25 rem spacing unit (`:22-38`);
  - radii from 3 px to 20 px (`:42-49`);
  - six shadows, each mixed from the ink colour (`:53-70`);
  - colour aliases in the shadcn names (`:72-108`), such as primary for
    accent, border for rule and card for panel.
- **Base styles.** `app.css:24-82` sets:
  - the root size to 16 px, or 15 px from 1024 px wide;
  - the body to `text-sm` (0.875 rem) in the body font, with
    `letter-spacing: -0.006em`;
  - every `:focus-visible` to a 2 px accent outline, offset 2 px;
  - every animation and transition to almost nothing under
    `prefers-reduced-motion: reduce`.
- **Fonts.**
  - The body stack names Inter first, then Segoe UI Variable Text, Segoe UI,
    the Apple fonts and `system-ui` (`theme.css:11-13`). **No Inter file is
    bundled**: `fonts.css` declares only Overpass, Overpass Mono and
    Architects Daughter, and the web app uses none of them.
  - The monospace stack begins with Cascadia Code (`theme.css:17-19`).
- **Components.** They are shadcn/ui ports on Base UI in `ui/`: badge,
  button, card, dialog, input, label, native_select, table and tabs.
  - Button: `rounded-lg`, 32 px high, `text-sm font-medium`. The variants
    are default (accent filled), outline (rule border on panel), secondary,
    ghost, destructive (danger at 10% on the background, danger text) and
    link (`ui/button.tsx:35-61`).
  - Badge: a 20 px pill (`rounded-4xl`) with a tinted border and background
    per tone (`ui/badge.tsx:23-33`). A run's state is a `ToneBadge` with a
    dot and the state's word, toned by `RUN_STATUS_TONE`
    (`kit.tsx:243-268`, `pages.tsx:544-548`).
  - Card: `rounded-xl`, panel, a 1 px ring in rule, the `xs` shadow
    (`ui/card.tsx:28`).
  - Table: muted, small column headings, rows split by a rule line
    (`ui/table.tsx:31-131`).
  - Dialog: centred, `rounded-xl`, panel, `shadow-xl`, a backdrop of
    `--overlay` at 70% (`ui/dialog.tsx:49-54`).
  - Inputs: 32 px high, `rounded-lg`, with a ring on focus
    (`ui/input.tsx:22`).
  - There is **no menu component**.
- **The frame.**
  - At 1024 px and wider, a 240 px sidebar holds the logo and product name,
    the area navigation and the theme switch at its foot (`app.tsx:543-716`).
    Each area is a row with an icon. The current one has `aria-current` and
    is drawn as a raised panel with a ring and an accent icon
    (`app.tsx:153-196`).
  - A 48 px top bar holds a breadcrumb (`app.tsx:722-771`).
  - Below 1024 px the sidebar goes and a tab bar of icons with labels sits at
    the bottom (`app.tsx:835-858`).
  - Empty states are centred, with a title and a line of soft text
    (`kit.tsx:791-815`). Notices are rounded tinted boxes per tone
    (`kit.tsx:409-451`). Loading is a soft line with a spinner
    (`app.tsx:881-893`).
- **Icons.** All are lucide, at their default stroke and 16 px in buttons
  and the navigation:
  - `GitBranchIcon` for repositories and work, `Rows3Icon` for runs,
    `HouseIcon` for the first page;
  - `SunIcon` and `MoonIcon` for the scheme, `XIcon` to close,
    `ChevronDownIcon` for a select, `LoaderCircleIcon` for a spinner
    (`app.tsx:62-114`).

  The viewer has no icon for adding, for a menu of more actions, or for an
  account.

**Clubhouse today.** `apps/clubhouse-web` is Angular 22.3 with Angular
Material.

- **Templates and styles.** Every template is inline in its component, and no
  component has styles of its own. All styling is the one global
  `src/styles.scss` (472 lines).
- **The theme.** It calls `mat.theme` with the azure palette and `system-ui`
  type (`styles.scss:25-35`) and paints with Material's `--mat-sys-*` tokens.
  The only colour of its own is `--clubhouse-good`.
- **Scheme.** Dark or light comes only from `color-scheme: light dark` and
  `light-dark()`. There is no switch, and nothing is kept.
- **The frame** (`app.ts:79-133`):
  - a header with "Clubhouse";
  - a "Pages" button that unfolds the navigation below 36 em;
  - `nav aria-label="Main"` with Projects, Repositories and Runs, the current
    one marked `aria-current="page"` (`app.ts:102-104`) and drawn as primary
    with an underline (`styles.scss:87-90`);
  - an "Account" button whose `MatMenu` holds "Signed in as …" and Sign out.
- **Menus and the dialog.**
  - Menus render inside `<main>` through `MenuShownIn` (`menu_shown_in.ts`).
  - The remove dialog is a `MatDialog` opened as an alert dialog with focus
    on Cancel (`remove_dialog.ts`, `project_page.ts:294`).
- **Buttons** are Material's text, outlined and filled buttons, made at least
  40 px high (`styles.scss:161-173`). Tables are plain `<table>` elements
  that become cards below 40 em (`styles.scss:285-320`).
- **States.**
  - A run's outcome is plain text from `run_outcome.ts`, with no colour.
  - A record's mark is a coloured word (`trust_mark.ts`,
    `styles.scss:322-340`).
  - Attention is error-coloured text (`styles.scss:375-378`).
  - Errors are `p.problem role=alert` with a Try again button.
  - Loading is `<p role="status">`.
  - Empty states are plain paragraphs.
- **No icons** are used anywhere: MatIcon is not imported.
- **Focus** is a 3 px primary outline, offset 2 px, on links, buttons, `h1`
  and `.table-area` (`styles.scss:195-201`). A focused menu item has only
  Material's tint, which the redesign's accessibility check measured at
  1.38 to 1 (A11Y-1).

**How the server serves it** (`apps/clubhouse-api`):

- **Addresses.** `PageRoutes.kt:53-80` serves `index.html` with a nonce put
  in, files at the root that end in `.js` or `.css`, and anything under
  `/media/`. `AccessRules.kt:59-69` lets only those addresses through.
- **The content security policy** (`AccessRules.kt:42-56`):
  - `style-src 'self' 'nonce-…'`, so no `style` attribute and no un-nonced
    `<style>`;
  - `img-src 'self'`, so no `data:` image;
  - `font-src 'self'`;
  - Trusted Types for scripts.
- **Run just now.** `pnpm --filter @lilcaddie/clubhouse-web test` passed 10
  files and 414 tests (evidence #181).

## Relevant code

- `packages/shared/src/theme.ts` — `THEME`, `RUN_STATUS_TONE`, `cssVariables`,
  `themeStylesheet`: the one source of the colours and of a run state's
  tone, which Clubhouse should take rather than copy.
- `packages/viewer/src/web/theme.css` and `app.css` — the tokens and base
  styles Clubhouse must match; read, not changed.
- `packages/viewer/src/web/ui/*.tsx`, `kit.tsx`, `app.tsx` — the classes each
  element is drawn with, and the frame, read to reproduce them.
- `packages/viewer/scripts/bundle_web.mjs:82-84` — how the viewer puts the
  theme into its stylesheet at build time: the pattern for Clubhouse's build.
- `apps/clubhouse-web/src/styles.scss` — rewritten by this work.
- `apps/clubhouse-web/src/app/app.ts` — the frame: navigation, account menu,
  and where a scheme switch goes.
- `apps/clubhouse-web/src/app/*_page.ts`, `run_rows.ts`, `latest_runs.ts`,
  `show_more.ts`, `page_help.ts`, `trust_mark.ts`, `remove_dialog.ts` — their
  templates gain icons and the classes of badges, cards and notices.
- `apps/clubhouse-web/src/app/run_outcome.ts` — the words of a run's outcome,
  where a tone would be chosen.
- `apps/clubhouse-web/src/app/menu_shown_in.ts` — menus inside `<main>`;
  kept.
- `apps/clubhouse-web/src/index.html` — `color-scheme` meta. A script that
  sets the scheme before the first paint would need the page's nonce
  (`ngCspNonce`).
- `apps/clubhouse-web/angular.json` — the styles entry. It has no assets,
  and production sets `optimization.fonts: false`.
- `apps/clubhouse-web/package.json` — has no dependency on
  `@lilcaddie/shared`, lucide or Tailwind.
- `apps/clubhouse-web/src/app/running_text.test.ts` — checks computed styles
  of the real stylesheet. The exact values it expects:
  - the font `16px / 24px system-ui`;
  - buttons at least 40 px high with 8 px of padding;
  - the running-text measure;
  - the two media conditions, `(width < 40em)` and `(width < 36em)`.
- `apps/clubhouse-web/src/app/app.test.ts`, `pages.test.ts`,
  `project_page.test.ts`, `projects_page.test.ts` — run axe with
  `color-contrast` turned off, and query by role and text. Classes they
  rely on: `unfolded`, `header nav a[aria-current]`, `dl.facts dt`,
  `table .mark-says`.
- `apps/clubhouse-api/.../access/AccessRules.kt`, `install/PageRoutes.kt` —
  the policy and addresses any font or icon file must fit. The server is not
  to change.

## Constraints

- **How files are arranged.**
  - (a) Clubhouse's page groups files by what the product shows: one file per
    page or part, all in `src/app/` (`src/app/run_page.ts`,
    `src/app/project_page.ts`). The viewer groups by role: `ui/` for
    elements, pages beside them (`packages/viewer/src/web/ui/button.tsx`,
    `packages/viewer/src/web/run_page.tsx`).
  - (b) Tests sit beside the code (`src/app/app.test.ts`,
    `packages/viewer/src/web/ui/kit.test.ts`).
  - (c) Names are lower snake case with `.ts`, and tests are `.test.ts`
    (`src/app/latest_runs.ts`, `src/app/show_more.test.ts`).
  - (d) What several pages share sits in `src/app/` beside them
    (`src/app/heading_focus.ts`, `src/app/role_words.ts`). Across packages it
    sits in `packages/shared` (`packages/shared/src/theme.ts`).
  - (e) Apps may import packages, and packages never import apps (AGENTS.md).
    The viewer imports `@lilcaddie/shared`. Clubhouse imports no workspace
    package at run time today.
- **One source of truth** (AGENTS.md rule 8, ENGINEERING.md R1). The colours
  and the tone of a run's state are written once, in `packages/shared`, and
  Clubhouse must take them from there, not copy the hex values.
- **Dependencies.** Adding a dependency to Clubhouse is the owner's call
  (AGENTS.md "Ask the user first"). That covers lucide, Tailwind and
  `@lilcaddie/shared` alike.
- **The server's policy.** It is not to change, so styles go in the built
  stylesheet, never in `style` attributes. Icons can be SVG in the
  templates, but not `data:` images. Any file goes at the root or under
  `/media/`.
- **Tests.** No existing test may be weakened or deleted (AGENTS.md rule 1).
  Where this work changes what a test pins (`running_text.test.ts`'s font
  and button sizes), the expected value changes to the new criterion in the
  tests phase. The rule it checks stays.
- **Formatting.** Prettier owns formatting. Lint fails on any inline disable
  comment.

## Unknowns

- **Whether Angular Material can be styled to the viewer's look**, using
  `mat.theme` overrides and the `*-overrides` mixins, or whether its
  components are better swapped for plain elements with the CDK. Material's
  menu and dialog must stay or be replaced without losing what the tests
  hold: roles, focus and the menu inside `<main>`.
- **Whether the viewer's sidebar frame fits Clubhouse** at 320 px with text
  at 200%, given that the bottom tab bar the viewer uses below 1024 px adds a
  fixed bar. This will be found by building it and looking.
- **Which icons to use for Add, a row's menu and the account.** The viewer
  has none for these ideas, so they will be lucide icons the viewer does not
  use yet.
- **Whether the scheme should be set before Angular starts**, by a nonced
  script in `index.html`, to avoid a flash of the wrong scheme. This is not
  measured yet.
