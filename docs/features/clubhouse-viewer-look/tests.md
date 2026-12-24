# Clubhouse in the viewer's look — tests

The page's tests run in jsdom, which works out custom properties, corner radii,
outlines, fonts and rules on the window's width. It takes the colour of
`light-dark()` that belongs to the scheme set on the page, and does not apply
rules on the system's preferred scheme. What depends on those is checked in a
real browser, under "End to end".

## Unit

`apps/clubhouse-web/src/app/viewer_look.test.ts`, with the page's real
stylesheet. The first group runs once in each scheme.

- AC-1, AC-2, AC-3 — "the page is paper, with its text in ink"
- AC-4 — "a time is soft"; "a column heading is soft"; "a hint is soft"; "the name of a fact is soft"; "when a record was last checked is soft"; "a count is soft"
- AC-3 — "a link is accent"; "a problem is danger"; "a check that passed is proceed, and one that failed is danger"; "a mark that says 'verified' / 'signed' / 'not verified' is tinted and edged with its tone, in text of that tone"
- AC-5, AC-6, AC-14 — "the card of a project / a list / an explanation / how far a record can be trusted is a panel edged with a line of rule, with the viewer's corner"; the same of a table, a menu and a dialog; "the card that asks before revoking is a panel edged with a line of danger, with the viewer's corner"
- AC-14 — "the header gives a link of the navigation bar / the scheme control the viewer's corner"
- AC-7, AC-14 — "'Add' / 'Make a project' / 'Link a checkout' is accent, its name in the colour that goes on it, with the viewer's corner"
- AC-8 — "only the current page's item of the navigation is marked in accent"; "the item of the current page is underlined in accent as well, so that colour alone does not say it"
- AC-9 — "'active' is the words 'active' in a badge toned proceed, in a table", and the other five states; "is a badge within its sentence", on a project and on a run's page; "is tinted and edged with its tone, in text of that tone, and rounded as the viewer's badge is"
- AC-10 — "the button that confirms a removal / revoking is danger, its name in the colour that goes on it"
- AC-11 — "sets running text in the viewer's font, size and line"; "sets the name of a button in the viewer's body font"
- AC-12 — "sets the id of a checkout / the id of a run / the address of a repository … in the viewer's monospace font", in twelve places; "sets the address of the server … in why a record was refused", of two addresses; "sets an address in the viewer's monospace font, in both places of the dialog that asks to remove it", "where the page says it was added", "… was removed"; "sets addresses …, where the page says one was added and another was not removed"
- AC-13 — "sets an h1 / an h2 in the viewer's font, size, weight and line"; "sets a dialog's title in the viewer's size, weight and line"; "type is a step smaller from 1024 pixels, as the viewer's is"
- AC-13 `apps/clubhouse-web/src/app/viewer_look.test.ts` — "starts a dialog’s title at its first word, so that it lines up with the text under it"
- AC-15, AC-16 — "'Projects' / 'Repositories' / 'Runs' / 'Pages' / 'Account' in the header shows its icon beside its name"; "the scheme control of a light page shows a moon", "of a dark page shows a sun"; "'Add' / 'Make a project' / 'Link a checkout' shows the icon for adding beside its name"; "a row's menu button shows three dots beside its name". Each finds its control by the name it had, and asks that the icon be hidden from assistive technology.
- AC-25 — "an item of a menu / a button / a link / a table that has the focus is outlined in accent, 2 pixels thick"
- AC-27 — "a row of a table is a card below 40 times the browser's text size"
- AC-29 — "every animation and transition ends at once"

`apps/clubhouse-web/src/app/running_text.test.ts`, changed where it pinned the
size of the text:

- AC-11 — "sets the sentence beside a mark at the size of running text, 13.125 pixels"; the measure of 55 characters, now of that size
- AC-27 — the button that folds the navigation is asked for too; otherwise unchanged: the navigation folds below 36 times the text's size, tables become cards below 40 times, buttons grow with text at 200%

## Integration

`apps/clubhouse-web/src/app/colour_scheme.test.ts`, through the whole page:

- AC-17 — "is left to a system that prefers dark / light where nothing was chosen, and the other one is offered"
- AC-18 — "follows a change of the system's preference while nothing was chosen"; "stays the one chosen when the system's preference changes"; "once the page is gone, the system's preference is followed no more"
- AC-19 — "changes from dark to light / from light to dark when the control is used, and is kept"; "changes back when the control is used twice"
- AC-20 — "is the one chosen before when the page is opened again, whatever the system prefers"
- AC-21 — "still changes where the browser refuses to keep the choice"; "is left to the system where the browser refuses to say what was kept"
- AC-22 — "is left to the system where 'purple' / '' / 'Dark' / 'null' was kept, which names no scheme"

`packages/harness/src/clubhouse_look.test.ts`, which holds the page to
`@lilcaddie/shared`. It sits with the repository's other test that reads files
of both apps, because the page is built where the shared package is not.

- AC-1, AC-2, AC-17 — "holds the colours of the shared theme"; "is put before the page's own styles"
- AC-9 — "is, for each state, the shared theme's tone"
- AC-26 — "gives text a contrast of at least 4.5 to 1", in each scheme, for ink, soft, accent, proceed and danger on paper and panel
- AC-20, AC-22 — "the document, before the page's code has loaded, where the browser kept dark / light / no scheme / another word, has the scheme it kept, if any"
- AC-21 — "has no scheme of its own where the browser refuses to say what it kept"
- AC-15 — "lucide's icons go with lucide's licence in what the build leaves"; "has that licence beside it, naming whose icons they are"

Tests that exist and hold what must not change, unweakened:

- AC-23 — `projects_page.test.ts`, new: "names the repositories of each project in one line, or says there are none yet"
- AC-23 — `pages.test.ts`, new: "shows a refusal for another server's address in the server's words"
- AC-24 — corrected outside the page, for the whole suite to pass: `packages/core/src/engine/meaning_files.test.ts` "is the same list of definition paths, with no meaning file among them", which left out the two paths this branch added; `packages/core/src/project/trust.test.ts` "is refused as a store failure, naming the file, with a hint, where the host gives its sandbox containers the agreement", which on Linux opened the folder again only after its clean-up had failed
- AC-23, AC-24 — the page's other 414 tests: the text, controls, links, order, requests and focus of every page

## End to end

None that is automated: the repository has no browser test tool for this page.
In the verify and accessibility phases, in a real browser against the running
server:

- AC-1, AC-2, AC-17, AC-18 — the scheme as the system prefers it
- AC-7 — "Sign in", which the tests above do not measure
- AC-25, AC-26 — outlines and contrast measured on every page, in both schemes
- AC-27 — every page 320 pixels wide, and with its text at 200%
- AC-28 — every request a page makes, to see that fonts and icons come from nowhere else
- AC-29 — menus and the dialog under reduced motion

## Existing tests changed

- `running_text.test.ts`: six expected values follow the new size of the text (AC-11). The rules they check are the same.
- `running_text.test.ts`, `app.test.ts`: jsdom has no `matchMedia`, so their set-up stands in for a system that prefers the light scheme. The stand-in is `src/testing/system_preference.ts`, for the four files that need one; it answers no to any question but whether the system prefers dark.
- `app.test.ts`: "offers only the company's sign-in" lists the buttons of the page itself, not of its header, which now holds the scheme control.
- `tsconfig.build.json`: the build leaves `src/testing` out, as it does the tests.
- `turbo.json`: the harness's tests run again when a file of the page they read changes.
