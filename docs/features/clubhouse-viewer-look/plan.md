# Clubhouse in the viewer's look — plan

## Review of inputs

- **spec.md against investigation.md:** every criterion has a place in the
  code.
  - Colours, type, radii and focus (AC-1 to AC-8, AC-10 to AC-14, AC-25,
    AC-26, AC-29) are in `styles.scss`.
  - The run's badge (AC-9) is in `run_outcome.ts` and the three templates
    that show a state.
  - Icons (AC-15, AC-16) are in the templates.
  - The scheme (AC-17 to AC-22) is in the frame, whose header the sign-in page shows too.
  - Content and behaviour (AC-23, AC-24) are held by the existing tests.
  - The narrow layout (AC-27) is in the two media rules the tests pin.
  - Fonts and icons from the server only (AC-28): no font file is loaded,
    because the viewer bundles no Inter either, and the icons are inline SVG.

  No conflicts.

- **spec.md against impact.md:**
  - Every risk is covered by a criterion or by a task below.
  - The container-build risk is avoided rather than handled: the colours are
    written into a committed file, so the image needs nothing new.
  - The 16 px visual-review rule is the spec's own assumption.

  No conflicts.

- **research.md against investigation.md:** OPT-1 (SCSS by hand, Material
  kept and restyled, inline SVG icons) fits the conventions found:
  - global SCSS;
  - inline templates;
  - the strict policy, which rules out `data:` icons and style attributes.

  The colours come from `packages/shared` without a runtime import: a script
  writes them into the page's styles, and a test holds that file to `THEME`.
  That needs `@lilcaddie/shared` as a development dependency of the page, a
  workspace package. The architecture records it, and the owner is told.
  No conflicts.

- **The documents use the same words:**
  - scheme (not theme) for dark or light;
  - the scheme control;
  - a run's state, and its tone;
  - paper, panel, ink, soft, rule, accent, proceed, caution and danger.

  No conflicts.

- **plan-audit.md, answered:**
  - F-1: the three buttons AC-7 names become filled (T-35).
  - F-2: ids and addresses get a class of their own, and `checkout_page.ts` belongs to U-7.
  - F-3: one scheme control, in the header, signed in or not; the task on the sign-in page is gone.
  - F-4: one component shows a state, and the sentence stays written once.
  - F-5: the generated file is listed in `.prettierignore`.
  - F-6: the README is corrected.
  - F-7: a button that removes is AC-10's, so danger, and not AC-7's.
- **review.md, answered:**
  - R-1, R-2, R-3, R-4, R-5, R-6, R-7 and R-13: tasks T-45 to T-57. A test holds each one but the README's (R-5, R-6).
  - R-8: the stand-in for the system's preference is written once, in `src/testing/system_preference.ts`, and `app.test.ts` takes it away after each test.
  - R-9, R-10, R-11 and R-12: tests only, listed in `tests.md`. The page already did all but what R-1, R-2, R-3 and R-13 name.
  - R-14, R-15 and R-17: small enough to put right with the rest, in T-58 to T-60.
  - R-16: the count in `tests.md` is corrected. The lines in `architecture.md` and `impact.md` say what was planned; the audit lists them as deviations.
- **review.md, second visit, answered:**
  - R-18: T-61, held by a test of the address's font and one of the reason's words.
  - R-19, R-21 and R-24: tests only, listed in `tests.md`.
  - R-20: put right in `tests.md`.
  - R-22 and R-23: nothing to build. The audit lists both as deviations.
  - R-25 and R-26: left as they are, for the reasons the review gives.
- security.md and a first look in the browser, after the third review:
  - SEC-1 and SEC-2: tests only, put right where the tests are written.
  - SEC-3: named in `.gitleaksignore` when the security phase comes again.
  - The dialog's title stands 4 px to the right of its text: T-62, held by a test.
- **Unknowns carried forward:**
  - Whether Material's menu, dialog and fields reach the viewer's look
    through their overrides. The build will show it, and AC-5, AC-6, AC-14
    and AC-25 test it.
  - Which icons stand for Projects, Add, a row's menu and the account. This
    is chosen in the architecture.
  - A flash of the wrong scheme. This is looked for in verification.

  None blocks a criterion.

## Approach

**Units that can be built at the same time.** Five units depend on nothing:

- **U-1:** the colours written from the shared theme.
- **U-2:** the scheme choice.
- **U-3:** the icon element.
- **U-4:** the tone of a run's state.
- **U-5:** the stylesheet.

U-5 reads the class and custom-property names the other units' templates use.
Those names are fixed in the architecture, not taken from the other units'
code, so U-5 does not wait for them.

**Units that wait.**

- **U-6**, the frame, needs U-2 and U-3.
- **U-7**, the pages, needs U-3 and U-4.

**The order.** The order runs from what everything shares (colours, scheme,
icons) to what uses it. The templates change last, and only by adding
classes, icons and the scheme control. The same text, controls and order is
what AC-23 and AC-24 hold.

## Work units

### U-1 Colours from the shared theme

Files: `apps/clubhouse-web/package.json`, `pnpm-lock.yaml`, `apps/clubhouse-web/scripts/write_theme.mjs`, `apps/clubhouse-web/src/theme.css`, `apps/clubhouse-web/angular.json`, `apps/clubhouse-web/README.md`, `.prettierignore`, `docs/ENGINEERING.md`
Depends on: none

- [x] T-1 [AC-1] [AC-2] Add `@lilcaddie/shared` as a development dependency of the page (`apps/clubhouse-web/package.json`, `pnpm-lock.yaml`)
- [x] T-2 [AC-1] [AC-2] [AC-17] Write `write_theme.mjs`, which writes `themeStylesheet()` from `@lilcaddie/shared` into `src/theme.css` (`apps/clubhouse-web/scripts/write_theme.mjs`)
- [x] T-3 [AC-1] [AC-2] Generate and commit `src/theme.css` with the script (`apps/clubhouse-web/src/theme.css`)
- [x] T-4 [AC-1] [AC-2] [AC-28] Put `src/theme.css` before `src/styles.scss` in the build's styles (`apps/clubhouse-web/angular.json`)
- [x] T-5 [AC-1] [AC-2] List `src/theme.css` as a generated file the formatter leaves alone (`.prettierignore`)
- [x] T-6 [AC-1] [AC-2] Say in the README where the colours come from, how the file is written again, and what `styles.scss` holds now (`apps/clubhouse-web/README.md`)
- [x] T-45 [R-4] Put lucide's licence among what the build leaves, at `/LICENSE-lucide.txt` (`apps/clubhouse-web/angular.json`)
- [x] T-46 [R-5] Say in the README that the header holds the scheme control, on the sign-in page too (`apps/clubhouse-web/README.md`)
- [x] T-47 [R-6] Keep one rule in the README for how a run's state is shown (`apps/clubhouse-web/README.md`)
- [x] T-48 [R-7] Say in the README what the document's own script does, where it says there is none (`apps/clubhouse-web/README.md`)
- [x] T-59 [R-15] List `src/theme.css` among the generated files (`docs/ENGINEERING.md`)

### U-2 The scheme choice

Files: `apps/clubhouse-web/src/app/colour_scheme.ts`, `apps/clubhouse-web/src/index.html`
Depends on: none

- [x] T-7 [AC-17] Follow the operating system's preference when nothing is kept, by leaving `data-theme` off `<html>` (`apps/clubhouse-web/src/app/colour_scheme.ts`)
- [x] T-8 [AC-18] Report the scheme shown again when the system's preference changes, with no choice kept (`apps/clubhouse-web/src/app/colour_scheme.ts`)
- [x] T-9 [AC-19] Add `toggle()`, which sets `data-theme` to the scheme not shown (`apps/clubhouse-web/src/app/colour_scheme.ts`)
- [x] T-10 [AC-20] Keep the choice in `localStorage` under the viewer's key, `lilcaddie.theme`, and apply it on start (`apps/clubhouse-web/src/app/colour_scheme.ts`)
- [x] T-11 [AC-21] Change the open page's scheme when storage throws on writing or reading (`apps/clubhouse-web/src/app/colour_scheme.ts`)
- [x] T-12 [AC-22] Treat a kept value other than `light` or `dark` as no choice (`apps/clubhouse-web/src/app/colour_scheme.ts`)
- [x] T-49 [R-7] Set the kept scheme from a script in the document's head, with the policy's nonce, before the page is first painted (`apps/clubhouse-web/src/index.html`)

### U-3 The icon element

Files: `apps/clubhouse-web/src/app/icon.ts`, `apps/clubhouse-web/src/app/LICENSE-lucide.txt`
Depends on: none

- [x] T-13 [AC-15] Add the `clubhouse-icon` component drawing the named lucide icon as inline SVG at 16 px with lucide's stroke (`apps/clubhouse-web/src/app/icon.ts`)
- [x] T-14 [AC-16] Mark every icon `aria-hidden="true"` with no focus, so the control's own name stays its name (`apps/clubhouse-web/src/app/icon.ts`)
- [x] T-15 [AC-28] Keep lucide's ISC licence beside the copied paths (`apps/clubhouse-web/src/app/LICENSE-lucide.txt`)

### U-4 The tone of a run's state

Files: `apps/clubhouse-web/src/app/run_outcome.ts`, `apps/clubhouse-web/src/app/run_state.ts`
Depends on: none

- [x] T-16 [AC-9] Add `toneOf(state)`, which gives proceed, caution or danger as `RUN_STATUS_TONE` does (`apps/clubhouse-web/src/app/run_outcome.ts`)
- [x] T-17 [AC-9] [AC-23] Give the words of a state and the rest of its sentence apart, so that together they read as `outcomeOf` reads today (`apps/clubhouse-web/src/app/run_outcome.ts`)
- [x] T-18 [AC-9] [AC-23] Add the `clubhouse-run-state` component: the state's words in a badge with its tone and, where a mark is given, the rest of the sentence after it (`apps/clubhouse-web/src/app/run_state.ts`)
- [x] T-58 [R-14] Take the type `Tone` from one `as const` tuple, and say of `TONES` where the shared theme is missing (`apps/clubhouse-web/src/app/run_outcome.ts`)

### U-5 The stylesheet

Files: `apps/clubhouse-web/src/styles.scss`
Depends on: none

- [x] T-19 [AC-1] [AC-2] [AC-3] Paint the body in paper and ink, replacing Material's azure system colours with the theme's (`apps/clubhouse-web/src/styles.scss`)
- [x] T-20 [AC-4] Draw secondary text (times, counts, hints, column headings, notes) in soft (`apps/clubhouse-web/src/styles.scss`)
- [x] T-21 [AC-5] [AC-6] [AC-14] Draw cards, tables, menus and the dialog on panel, with a 1 px rule edge and the viewer's radius (`apps/clubhouse-web/src/styles.scss`)
- [x] T-22 [AC-7] [AC-14] Make filled buttons accent with on-accent text and outlined buttons panel with a rule edge, at the viewer's radius (`apps/clubhouse-web/src/styles.scss`)
- [x] T-23 [AC-8] Mark the current navigation item as the viewer marks its own: panel, ring and accent icon (`apps/clubhouse-web/src/styles.scss`)
- [x] T-24 [AC-9] Style the state badge per tone as the viewer's badge (`apps/clubhouse-web/src/styles.scss`)
- [x] T-25 [AC-10] Paint `.danger` buttons in danger (`apps/clubhouse-web/src/styles.scss`)
- [x] T-26 [AC-11] [AC-13] Set the body font, the type scale and the heading sizes to the viewer's (`apps/clubhouse-web/src/styles.scss`)
- [x] T-27 [AC-12] Set `code` and the class `identifier` in the viewer's monospace font (`apps/clubhouse-web/src/styles.scss`)
- [x] T-28 [AC-25] Give every focusable element, menu items included, a 2 px accent outline (`apps/clubhouse-web/src/styles.scss`)
- [x] T-29 [AC-26] Use only colour pairs whose contrast meets 4.5 to 1 in both schemes (`apps/clubhouse-web/src/styles.scss`)
- [x] T-30 [AC-27] Keep the `(width < 36em)` fold and the `(width < 40em)` tables-as-cards rules working (`apps/clubhouse-web/src/styles.scss`)
- [x] T-31 [AC-29] Remove menu and dialog animation under `prefers-reduced-motion: reduce` (`apps/clubhouse-web/src/styles.scss`)
- [x] T-50 [R-3] Add the viewer's step for a dialog's title to the type scale, and set the title in it (`apps/clubhouse-web/src/styles.scss`)
- [x] T-51 [R-13] Give the navigation's links and the scheme control the viewer's 6 px corner (`apps/clubhouse-web/src/styles.scss`)
- [x] T-60 [R-17] Say truly in the comment on the header what fits a window 320 px wide (`apps/clubhouse-web/src/styles.scss`)

### U-6 The frame

Files: `apps/clubhouse-web/src/app/app.ts`
Depends on: U-2, U-3

- [x] T-32 [AC-15] [AC-16] Put the viewer's icon beside each navigation link, on the Pages button and on the Account button (`apps/clubhouse-web/src/app/app.ts`)
- [x] T-33 [AC-19] Add the scheme control at the end of the header, shown whether or not somebody is signed in, named "Use the light scheme" or "Use the dark scheme", calling `toggle()` (`apps/clubhouse-web/src/app/app.ts`)
- [x] T-34 [AC-23] [AC-24] Keep the header's other text, links, menu and order as they are (`apps/clubhouse-web/src/app/app.ts`)

### U-7 The pages

Files: `apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/repositories_page.ts`, `apps/clubhouse-web/src/app/checkout_page.ts`, `apps/clubhouse-web/src/app/run_rows.ts`, `apps/clubhouse-web/src/app/latest_runs.ts`, `apps/clubhouse-web/src/app/run_page.ts`, `apps/clubhouse-web/src/app/remove_dialog.ts`
Depends on: U-3, U-4

- [x] T-35 [AC-7] Make the Add, Make a project and Link a checkout buttons filled (`apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/repositories_page.ts`)
- [x] T-36 [AC-15] [AC-16] Put the add icon on those three buttons (`apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/repositories_page.ts`)
- [x] T-37 [AC-15] [AC-16] Put the more icon in each row's menu button, keeping its name (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-38 [AC-12] Mark every checkout id, run id and repository address with the class `identifier` (`apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/repositories_page.ts`, `apps/clubhouse-web/src/app/checkout_page.ts`, `apps/clubhouse-web/src/app/run_rows.ts`, `apps/clubhouse-web/src/app/latest_runs.ts`, `apps/clubhouse-web/src/app/run_page.ts`)
- [x] T-39 [AC-9] Show a run's state with `clubhouse-run-state` in the runs table (`apps/clubhouse-web/src/app/run_rows.ts`)
- [x] T-40 [AC-9] Show a run's state with `clubhouse-run-state` in the latest runs (`apps/clubhouse-web/src/app/latest_runs.ts`)
- [x] T-41 [AC-9] Show a run's state with `clubhouse-run-state` on the run's page (`apps/clubhouse-web/src/app/run_page.ts`)
- [x] T-42 [AC-23] [AC-24] Keep every page's text, controls and order as they are (`apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/repositories_page.ts`, `apps/clubhouse-web/src/app/checkout_page.ts`, `apps/clubhouse-web/src/app/run_rows.ts`, `apps/clubhouse-web/src/app/latest_runs.ts`, `apps/clubhouse-web/src/app/run_page.ts`)
- [x] T-52 [R-1] Draw the count of a project's people in soft (`apps/clubhouse-web/src/app/projects_page.ts`)
- [x] T-53 [R-2] Mark the address in the dialog that asks before a removal with `identifier`, in both places (`apps/clubhouse-web/src/app/remove_dialog.ts`)
- [x] T-54 [R-2] Mark the server's address in how to link a checkout with `identifier` (`apps/clubhouse-web/src/app/repositories_page.ts`)
- [x] T-55 [R-2] Mark the item with `identifier` where the page says it was added (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-56 [R-2] Mark the item with `identifier` where the page says it was removed (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-57 [R-2] Mark the item with `identifier` where the page says it was not removed (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-61 [R-18] Mark an address within the reason a record was refused with `identifier` (`apps/clubhouse-web/src/app/checkout_page.ts`)
- [x] T-62 [AC-13] Start the title of the dialog with its first word, with no space before it (`apps/clubhouse-web/src/app/remove_dialog.ts`)

### U-8 Two wrong tests outside the page

Files: `packages/core/src/engine/meaning_files.test.ts`, `packages/core/src/project/trust.test.ts`
Depends on: none

- [x] T-43 [AC-24] Name in the test every definition path this branch has (`packages/core/src/engine/meaning_files.test.ts`)
- [x] T-44 [AC-24] Open the shut folder again before the test's clean-up deletes it (`packages/core/src/project/trust.test.ts`)
