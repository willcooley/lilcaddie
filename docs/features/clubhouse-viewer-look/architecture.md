# Clubhouse in the viewer's look — architecture

## Approach

Clubhouse keeps its Angular components, its inline templates, Angular
Material and its one global stylesheet, and is restyled to the viewer from
the inside.

- **Colours.**
  - They come from lilcaddie's one theme. A small build script calls
    `themeStylesheet()` from `@lilcaddie/shared`, as the viewer's bundler
    does, and writes the result into `src/theme.css`.
  - That file is committed and listed first in the page's styles.
  - A test fails when the file no longer matches `THEME`.
  - The container build therefore needs no new package.
- **The stylesheet.** `styles.scss` is rewritten on those custom properties.
  - It carries the viewer's values: its fonts, type scale, radii, shadows,
    button, badge, card, table, dialog and field styles, and focus outline.
  - It points Material's system tokens (`--mat-sys-*`) at the theme's
    colours, so the menus, the dialog and the form fields take them without
    being replaced.
- **The scheme choice.** It is one small injectable that does what the
  viewer's frame does:
  - it reads `lilcaddie.theme`;
  - it follows the system's preference while nothing is kept;
  - it sets `data-theme` on `<html>`.
- **Icons.** They are lucide's own paths, copied into one Angular component
  under lucide's licence and drawn as inline SVG. The page's content security
  policy allows that, and it would refuse `data:` images.
- **Templates.** They gain icons, state badges, a class on identifiers and, in
  the header, the scheme control. The three buttons that open a form (Add,
  Make a project, Link a checkout) change from outlined to filled. Nothing is
  removed or reordered.

## Components

- `apps/clubhouse-web/scripts/write_theme.mjs` — writes the shared theme's
  stylesheet into `src/theme.css`. New.
- `apps/clubhouse-web/src/theme.css` — the theme's colour custom properties
  for light, dark and the system's preference. New, generated, committed.
- `apps/clubhouse-web/src/styles.scss` — the viewer's look on those
  properties, and Material pointed at them. Changed.
- `apps/clubhouse-web/src/app/colour_scheme.ts` — `ColourScheme`, the scheme
  choice: kept, followed or toggled. New.
- `apps/clubhouse-web/src/app/icon.ts` — `Icon`, `<clubhouse-icon name="…">`,
  one lucide icon as inline SVG, hidden from assistive technology. New.
- `apps/clubhouse-web/src/app/LICENSE-lucide.txt` — lucide's ISC licence for
  the copied paths. New.
- `apps/clubhouse-web/src/app/run_outcome.ts` — gains `toneOf(state)`, and
  gives a sentence's state and its rest apart. Changed: its existing functions
  keep their inputs and outputs.
- `apps/clubhouse-web/src/app/run_state.ts` — `RunState`,
  `<clubhouse-run-state [state] [mark]>`: the state's words in a badge with
  its tone and, where a mark is given, the rest of the sentence. New.
- `apps/clubhouse-web/src/app/app.ts` — the frame. Changed: icons and the
  scheme control.
- `apps/clubhouse-web/src/app/project_page.ts`, `projects_page.ts`,
  `repositories_page.ts`, `checkout_page.ts`, `run_rows.ts`, `latest_runs.ts`,
  `run_page.ts` — changed: icons, filled buttons, state badges, the
  `identifier` class.
- `apps/clubhouse-web/package.json`, `pnpm-lock.yaml` — changed:
  `@lilcaddie/shared` as a development dependency (`workspace:*`).
- `apps/clubhouse-web/angular.json` — changed: `src/theme.css` before
  `src/styles.scss`.
- `.prettierignore`, `apps/clubhouse-web/README.md` — changed: the generated
  file is left as the script writes it, and the README says where the colours
  come from.

## File placement

- `apps/clubhouse-web/scripts/write_theme.mjs`
  - Used by: the page's package only.
  - Kind: script.
  - Role: writes a generated stylesheet from the shared theme.
  - Copies: `packages/viewer/scripts/bundle_web.mjs`, which writes the same
    stylesheet into the viewer's bundle. It is in its package's `scripts/`
    folder and is an `.mjs` file in lower snake case.
- `apps/clubhouse-web/src/theme.css`
  - Used by: the page's build only.
  - Kind: generated output, committed.
  - Role: a global stylesheet.
  - Copies: `apps/clubhouse-web/src/styles.scss`, the page's other global
    stylesheet, beside it in `src/`.
- `apps/clubhouse-web/src/app/colour_scheme.ts`
  - Used by: the frame, in `src/app/`.
  - Kind: source.
  - Role: a small injectable service shared by components.
  - Copies: `apps/clubhouse-web/src/app/clubhouse_api.ts`, an injectable
    service in `src/app/` named in lower snake case.
- `apps/clubhouse-web/src/app/icon.ts`
  - Used by: the frame and the pages, all in `src/app/`.
  - Kind: source.
  - Role: a small presentational component.
  - Copies: `apps/clubhouse-web/src/app/trust_mark.ts`, a small component
    with an inline template in `src/app/`.
- `apps/clubhouse-web/src/app/run_state.ts`
  - Used by: the runs table, the latest runs and the run's page, all in
    `src/app/`.
  - Kind: source.
  - Role: a small presentational component.
  - Copies: `apps/clubhouse-web/src/app/trust_mark.ts`, which shows a record's
    mark the same way.
- `apps/clubhouse-web/src/app/LICENSE-lucide.txt`
  - Used by: `icon.ts` beside it.
  - Kind: document (licence).
  - Role: the licence of copied third-party code, kept beside that code.
  - Copies: `packages/viewer/src/web/ui/LICENSE-shadcn-ui.txt`, kept beside
    the shadcn ports it covers.

## Data flow

1. **The build.** `write_theme.mjs` is run by a person after the shared theme
   changes. The test `theme_css.test.ts` names the command when it fails. The
   script reads nothing from outside the repository, and its output is a
   fixed set of eleven colours times two schemes.
2. The Angular build bundles `theme.css` and then `styles.scss` into one
   stylesheet at the page's root. The server serves it from `/*.css`, under
   `style-src 'self'`. No font file is fetched: the font stacks name fonts
   the system has, as the viewer's do (AC-28).
3. **Starting the page.** `ColourScheme` is created with the frame.
   - **Reading the kept choice.** It reads `localStorage['lilcaddie.theme']`.
     That value arrives from outside the code: the browser keeps it, and
     another page on the same origin could write it.
     - It is checked in one place, `ColourScheme`'s read: only the exact
       strings `light` and `dark` count, and anything else counts as no
       choice (AC-22).
     - A read that throws counts as no choice.
     - The value is at most a few characters and is never used as anything
       but one of those two words.
   - **What is set.** With a choice, it sets `data-theme` on `<html>`; with
     none, it leaves `data-theme` off. `theme.css`'s `prefers-color-scheme`
     rule then shows the system's scheme (AC-17).
4. **The system's preference changes.** With no choice kept, the browser
   re-evaluates the media rule and the page changes by itself (AC-18).
   `ColourScheme` listens to `matchMedia('(prefers-color-scheme: dark)')`
   only to keep its own `shown` signal right, which names the control.
5. **The scheme control.** A person presses it.
   - `toggle()` sets `data-theme` to the scheme not shown (AC-19).
   - It then writes the choice to storage. A write that throws is caught at
     that one call, and the page keeps its new scheme (AC-21). No one else's
     record is touched: the choice belongs to this browser alone, and no
     request is made.
6. **Opening a page later.** Step 3 applies the kept choice (AC-20).
7. **A run's state.** A state arrives from the server in a run's answer and
   is already parsed by `ClubhouseApi`'s zod schema into one of six values.
   `toneOf` maps it to a tone, and `clubhouse-run-state` puts the tone in the
   badge's `data-tone` attribute. The stylesheet colours by that attribute: an
   attribute, not a style, so the policy allows it.

There is no stored record that two callers change, and no request this
feature adds.

## Decisions

- **D-1** Use OPT-1: no third-party package.
  - The viewer's look is written in SCSS from the viewer's own class values.
  - Angular Material is kept and pointed at the theme's colours.
  - The icons are copied lucide paths.
  - Why: the look matches exactly without a second styling system. The menus
    and dialog keep the roles, focus and placement inside `<main>` that the
    tests hold.
  - Reversible: yes. It is one stylesheet and one icon component.
- **D-2** Take the colours from `@lilcaddie/shared` through a generated,
  committed `src/theme.css`, with `@lilcaddie/shared` as a development
  dependency of the page.
  - Why: the colours stay in one place (AGENTS.md rule 8), and a test catches
    drift. The container build, which copies neither `packages/shared` nor
    its build, needs no change.
  - Reversible: yes, but adding a dependency is the owner's to agree. It is a
    workspace package, used only at build and test time, so it is recorded
    `one-way` and the owner is asked.
- **D-3** Write the tone of a run's state as a map in `run_outcome.ts`, held
  equal to `RUN_STATUS_TONE` by a test, not imported at run time.
  - Why: a runtime import would bring `@lilcaddie/shared` into the page's
    bundle and the container build. The six states are fixed by the server's
    schema.
  - Reversible: yes.
- **D-4** Keep the header across the top, restyled, rather than the viewer's
  sidebar.
  - Why: AC-23 keeps the frame's content and order. Clubhouse has three areas
    where the viewer has many, so the viewer's sidebar row styles fit as a
    row across the top. The 36 em fold that the tests pin stays.
  - Reversible: yes.
- **D-5** Keep the choice under the viewer's key, `lilcaddie.theme`, with the
  same two values.
  - Why: the same name for the same thing. On one address the two pages then
    share a person's choice.
  - Reversible: yes.
- **D-6** Set the scheme in Angular when the frame starts, not with a script
  in `index.html`.
  - Why: no inline script needs the nonce, and the frame starts before any
    page shows. Verification looks for a flash, and a nonced script is the
    way out if one is seen.
  - Reversible: yes.
- **D-7** The icons: lucide's `folder-kanban` for Projects, `git-branch` for
  Repositories, `rows-3` for Runs, `menu` for Pages, `circle-user` for the
  account, `plus` for adding, `ellipsis` for a row's menu, and `sun` and
  `moon` for the scheme.
  - Why: the viewer's own icons where it has the idea (`git-branch`,
    `rows-3`, `sun`, `moon`). Lucide's usual icon for the others, which the
    viewer has no counterpart for.
  - Reversible: yes.

## Alternatives rejected

- **OPT-2, Tailwind CSS 4 in the Angular build:** rejected.
  - It would add `@tailwindcss/postcss` and a second styling system beside
    Material's tokens on the same elements.
  - It would spread utility classes through every template, making it costly
    to leave.
- **OPT-3, `@ng-icons/lucide`:** rejected. It would be a third-party
  dependency, with 612 stars, for nine icons.
- **OPT-4, `lucide-angular`:** rejected. Its peer range stops at Angular 21,
  and Clubhouse is on 22.
- **OPT-5, spartan/ui in place of Material:** rejected.
  - It needs Tailwind, `tw-animate-css` and `luxon`.
  - Replacing the menu and the dialog would redo the focus handling and the
    menu placement inside `<main>` that the redesign built and tested.
- **OPT-6, `lucide-static`:** rejected. It would be a package to update for
  nine icons whose paths can be copied once under the same licence.
