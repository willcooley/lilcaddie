# Clubhouse in the viewer's look — impact

## Files and modules touched

| File or module                                                                                                                                                 | New, changed or removed    | What depends on it                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/clubhouse-web/src/styles.scss`                                                                                                                           | changed                    | every page (the only stylesheet, `angular.json:19`); `running_text.test.ts` loads it and checks computed values                                                                       |
| `apps/clubhouse-web/src/app/app.ts`                                                                                                                            | changed                    | the frame of every page; `app.test.ts` (navigation, account menu, folding, sign-out, axe)                                                                                             |
| a scheme choice (new file in `src/app/`)                                                                                                                       | new                        | the frame and the sign-in page                                                                                                                                                        |
| an icon element (new file in `src/app/`)                                                                                                                       | new                        | the frame, the project page, the projects page, the repositories page                                                                                                                 |
| `apps/clubhouse-web/src/app/projects_page.ts`, `project_page.ts`, `repositories_page.ts`, `checkout_page.ts`, `runs_page.ts`, `run_page.ts`, `sign_in_page.ts` | changed (templates)        | `pages.test.ts`, `project_page.test.ts`, `projects_page.test.ts`, `sign_in_page.test.ts`, which query by role, text and a few classes                                                 |
| `apps/clubhouse-web/src/app/run_rows.ts`, `latest_runs.ts`, `show_more.ts`, `page_help.ts`, `trust_mark.ts`, `remove_dialog.ts`                                | changed (templates)        | the pages above; `show_more.test.ts`, `trust_mark.test.ts`                                                                                                                            |
| `apps/clubhouse-web/src/app/run_outcome.ts`                                                                                                                    | changed                    | `run_rows.ts`, `run_page.ts`, `latest_runs.ts`: the word of a run's outcome, to which a tone is added                                                                                 |
| `apps/clubhouse-web/src/index.html`                                                                                                                            | possibly changed           | every page: the `color-scheme` meta, and a nonced script if the scheme is set before Angular starts                                                                                   |
| `apps/clubhouse-web/package.json`, `angular.json`                                                                                                              | possibly changed           | the build; turbo's inputs (`turbo.json:33-37`); the Dockerfile's page stage                                                                                                           |
| `packages/shared/src/theme.ts`                                                                                                                                 | read, not changed          | the viewer, the CLI's status colours, the docs site; Clubhouse would become one more reader                                                                                           |
| `apps/clubhouse-api/Dockerfile`, `Dockerfile.dockerignore`                                                                                                     | possibly changed           | the image the compose file builds. It copies only `packages/oxlint-config`, `packages/typescript-config` and `apps/clubhouse-web` (`Dockerfile:9-14`, `Dockerfile.dockerignore:4-14`) |
| `apps/clubhouse-web/src/app/running_text.test.ts`                                                                                                              | changed in the tests phase | pins `16px / 24px system-ui` (`:174`) and Material's button sizes (`:255-369`, `:539-595`), which this work changes on purpose                                                        |
| `apps/clubhouse-web/src/app/menu_shown_in.ts`                                                                                                                  | unchanged                  | menus stay inside `<main>`, as `app.test.ts:777-814` holds                                                                                                                            |
| the Clubhouse server (`apps/clubhouse-api/src`)                                                                                                                | unchanged                  | its page addresses and content security policy limit what the page may load                                                                                                           |

## Behaviour that changes

What a person sees changes on every page. What a person can do does not.

- **Colours.** They change from Material's azure to lilcaddie's theme, in
  dark and light.
- **Type and spacing.** The type changes from `system-ui` at 16 px to the
  viewer's body stack at its sizes. That is 14 px, or 13.125 px from 1024 px
  wide; running text becomes smaller.
- **Controls.** Buttons, inputs, menus, the dialog, tables and cards take the
  viewer's radii, heights and borders. Buttons become 32 px high where they
  were at least 40 px.
- **States.** A run's state shows as a coloured badge with its word, where
  it was plain text.
- **Icons** appear on the navigation, the Add buttons, the row menu, the
  account menu and the new scheme switch.
- **The scheme.**
  - **New:** a scheme switch, kept in the browser under its own key.
  - **Unchanged:** with no choice made, the page follows the system as
    today.
- **Focus.** A focused menu item gets a visible outline. The focus outline
  becomes 2 px in the accent colour, where it was 3 px.

Unchanged, as the spec requires:

- the text, controls, links and their order on every page;
- every request the page makes;
- the server.

The existing behaviour tests are how that is known. They query by role and
text and are not to be weakened.

## Risks

| Risk                                                                                                                                                        | Likelihood | Effect                                                                    | How it will be caught                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A template change drops, reorders or breaks a control (AC-23, AC-24)                                                                                        | medium     | a person loses a way to do something                                      | the existing 414 page tests, unweakened; a test per page comparing its text and controls in order with the present page                                                       |
| A colour pair falls under 4.5 to 1. The page's axe runs have `color-contrast` turned off (`app.test.ts:1402`, `pages.test.ts:2657-2737`)                    | medium     | text hard to read, AC-26 broken                                           | a unit test of every text and background pair the stylesheet uses, computed from the theme; axe's contrast rule and a measurement in the accessibility phase, in both schemes |
| The smaller type fails the visual review's rule of 16 px running text                                                                                       | high       | a finding at verify                                                       | recorded as an assumption in `spec.md`; the visual review reports it                                                                                                          |
| The server's policy refuses a style or an icon: an inline `style` attribute, a `data:` image, a file outside the root or `/media/` (`AccessRules.kt:42-69`) | medium     | a page without styles or icons in production while tests pass under jsdom | verification against the real server with the policy on, reading the console for policy reports                                                                               |
| The colours are copied rather than taken from `packages/shared`, and drift when the theme changes (one source of truth, AGENTS.md rule 8)                   | medium     | the two pages stop matching silently                                      | the architecture takes them from `packages/shared`; a test compares the page's computed colours with `THEME`                                                                  |
| Taking the colours from `packages/shared` breaks the container build, which copies neither `packages/shared` nor its build (`Dockerfile:9-14`)              | high if so | the server image cannot be built                                          | building the image in verification; the Dockerfile and its ignore list change in the same unit                                                                                |
| A new dependency (lucide, Tailwind, `@lilcaddie/shared`) is added without the owner's agreement                                                             | low        | a rule broken (AGENTS.md "Ask the user first")                            | the architecture records any dependency as a decision and asks the owner                                                                                                      |
| Restyling Material's menu removes its focus handling, or the menu leaves `<main>`                                                                           | low        | keyboard users cannot reach Sign out or Remove                            | `app.test.ts:777-814` and the menu keyboard tests; the accessibility phase's keyboard pass                                                                                    |
| The browser refuses `localStorage` (a private window, a policy), and the switch throws                                                                      | medium     | the page breaks on a click                                                | a test with a refusing storage (AC-21)                                                                                                                                        |
| A wrong kept value (AC-22) or a missing preference handler (AC-18)                                                                                          | low        | the wrong scheme                                                          | tests with a stubbed `matchMedia` and storage                                                                                                                                 |
| The page shows the wrong scheme for a moment before Angular starts                                                                                          | medium     | a flash on every load for a person who chose against the system           | looked for in verification; if seen, a nonced script in `index.html`                                                                                                          |
| The narrow layout breaks at 320 px or 200% text after the frame changes (AC-27)                                                                             | medium     | sideways scrolling or text cut off                                        | `running_text.test.ts`'s fold and table rules, kept; screenshots at 320 px and 200% in verification                                                                           |
| A Material upgrade renames the tokens the overrides set                                                                                                     | low        | parts of the look fall back to Material's                                 | a test that reads a computed style of each overridden element                                                                                                                 |

## Data and migrations

None: no stored data, schema or server setting changes. The only thing kept
is the scheme choice, in the person's own browser under one key, which a
person clears with the browser's site data.

## Rollback

Reverting the change's commits restores the page; the server is unchanged,
and nothing is stored on it. A scheme choice left in a browser is then
ignored by the old page. Nothing here is one-way.
