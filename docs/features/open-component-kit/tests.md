# A component kit with no strings attached — tests

Two new files hold 39 tests. Run before the feature exists, 34 fail because
the behaviour is missing and 5 pass. The 5 that pass are named below: each
proves a criterion of the form "stays as it is today", which cannot fail
before the change; it is there to fail if the change breaks it.

## Unit

`packages/viewer/src/web/ui/kit.test.tsx` renders the kit's parts to markup:

- AC-16 "the button › is a control the keyboard can reach: the browser’s own
  button"
- AC-17 "the button › shows a visible focus mark when it has keyboard focus"
- AC-1 "the button › is offered in the open kit’s variants"; "the button › is
  offered in the open kit’s sizes"
- AC-9 "the button › draws the destructive variant in the palette’s danger
  colour"
- AC-1 "the badge › is offered in the open kit’s variants and lilcaddie’s
  two"
- AC-9 "the badge › draws success in the palette’s proceed colour"; "the
  badge › draws warning in the palette’s caution colour"
- AC-22 "the badge › shows the text it is given" (passes today)
- AC-13, AC-14 "the table › scrolls inside itself, so a wide table never
  widens the page"
- AC-22 "the table › is the browser’s own table, named for a screen reader";
  "the table › keeps each row’s header as a header of that row"
- AC-22 "the card a table sits in › shows its title"
- AC-9 "the card a table sits in › is drawn on the palette’s panel colour"
- AC-21 "the form controls › offers a text field with its label"; "the form
  controls › offers a list of choices drawn by the browser"
- AC-24 "a page with nothing to show › shows the same empty message it showed
  before the change" (passes today)

After the code review (a return visit), eight more tests in the same file, for
its findings. Two fail until the code changes; six pass, because the code they
hold already exists:

- AC-22 (R-1) "a button that goes to an address › is a link, and is not
  called a button"; "› is drawn as the button of the same variant" (both
  fail: the part does not exist yet)
- AC-16, AC-21 (R-3) "a column heading that sorts › says which way the table
  is sorted by it, or that it is not"; "› holds a button the keyboard can
  press, named for the column"
- AC-16, AC-22 (R-3) "the control that picks a row › says whether its row is
  the chosen one"; "› says nothing about being chosen where a row only opens"
- AC-15, AC-16 (R-4) "an area that scrolls › lets the keyboard reach the
  page’s own scrolling area"; "› lets the keyboard reach a command too long
  for its line"

`packages/viewer/src/web/open_kit.test.ts` reads the repository's own files:

- AC-9 "the colours every control is drawn in › gives the open kit’s colour
  names values from lilcaddie’s own palette"; "› defines no colour as a
  literal: each is made from the palette"; "› defines none of the former
  kit’s colour names"; "› uses none of the former kit’s colour names in a
  page"
- AC-10 "the colours every control is drawn in › sets the page’s text in the
  typeface the dashboard uses today" (passes today)
- AC-11, AC-12 "the colours every control is drawn in › follows light and
  dark from one switch on the page" (passes today), together with the test
  of the palette values above: each colour name is a palette variable, and
  the palette is what changes between light and dark
- AC-17 "the colours every control is drawn in › keeps a visible focus mark
  on every control, in the accent colour" (passes today)
- AC-23 "what a screen reader is told › gives every control that shows only
  an icon a name"
- AC-25 "what a screen reader is told › announces each loading mark the pages
  had before the change"

## Integration

`packages/viewer/src/web/open_kit.test.ts`, the tests that cross files or
call git:

- AC-4 "the packages the dashboard is built from › lists no package published
  by the former kit’s vendor"
- AC-1, AC-2 "the packages the dashboard is built from › lists the open kit’s
  three packages, each at one exact version"; "› no longer lists the
  primitives the former kit stood on"
- AC-1 "where the page’s code comes from › contains no code from the former
  kit: nothing imports its packages"; "› keeps the primitive libraries inside
  the kit’s folder"; "› loads no Tailwind plugin of the former kit’s
  primitives"
- AC-2 "where the page’s code comes from › takes every icon from the open
  kit’s icon set"
- AC-8 "where the page’s code comes from › holds the open kit’s licence text
  beside the copied source"; "› copies the open kit’s licence beside the
  built page"
- AC-3 "the former kit’s name › is in no tracked file outside the features’
  own records" (runs `git grep`)
- AC-5 "the dashboard package’s own document › names the open kit as the
  source of the controls"
- AC-6 "the dashboard package’s own document › states the licence of the open
  kit"
- AC-7 "the dashboard package’s own document › states the licence of the icon
  set"

Risks from the impact analysis that a test catches: a wrongly defined colour
(the palette-values and no-literal tests), a class that no longer exists (the
former-names-in-a-page test), a primitive library leaking out of `ui/` (the
kit's-folder test), a surviving name (the `git grep` test), a missing icon
export (typecheck).

## End to end

No automated end-to-end test: the repository has no browser test runner, and
adding one is a new dependency this work does not ask for. These criteria are
decided in a real browser, by hand, in later phases, and their output is
recorded as evidence there:

- AC-13, AC-14 every page at 375 and 1280 pixels wide, checked for sideways
  scrolling (verify phase).
- AC-15 `axe-core`, already a dependency of the viewer, run on every page
  (accessibility phase).
- AC-16, AC-18, AC-19, AC-20 the keyboard pass: every control reached by Tab,
  a dialog holding focus, closing on Escape, and returning focus
  (accessibility phase).
- AC-11, AC-12 every page in light and in dark (verify phase).
- AC-21, AC-22 every page compared with the dashboard before the change, for
  what it offers and what it shows (verify phase).
- AC-26 `pnpm verify` exits 0 (verify phase).
