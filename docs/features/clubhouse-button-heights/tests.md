# Clubhouse buttons at their old height, and a hint shown whole — tests

All six new tests are in `apps/clubhouse-web/src/app/running_text.test.ts`, beside the tests of the same rule. They read computed styles in jsdom, which resolves the stylesheet's tokens and lengths but lays nothing out. Each expected value is worked out by hand: Material's label line height is 1.25rem, so 20 px at the default 16 px and 40 px with the text at 200%.

Run before the build, all six fail because the behaviour is missing: the labels' line is the body's 24 px (48 px at 200%), and the hint's wrapper is `absolute`, laid over one reserved line.

## Unit

- AC-1 "the line of a button's label": "is 20 pixels for "Check again", an outlined button, at the default text size". With 8 px above and below and a 1 px border, 38 px, under the least height of 40.
- AC-2 "is 20 pixels for "Revoke", an outlined button, at the default text size", on a checkout's page as an administrator sees it.
- AC-3 "is 20 pixels for "Sign in", a filled button, at the default text size"; "is 20 pixels for "Sign out", a text button, at the default text size". The four existing tests of the least height (40 px) and padding (8 px) stay unchanged and must still pass.
- AC-4 "is 40 pixels for "Check again" when the text is at 200%, under its least height of 80 with the room around it": 40 + 16 + 16 + 2 is 74. The three existing tests at 200% (`auto`, 80 px, 16 px) stay unchanged.
- AC-6, AC-8 "the hint under the Repository field": "is laid out in the flow of the form, so what follows starts below its last line". The element holding the hint is `static`, not `absolute`. The problem line and the button follow the field in the form, so each starts after the hint ends.

## Integration

None: the change is one style declaration and one attribute, and no part of the page talks to another differently. The existing page tests in `pages.test.ts` and `sign_in_page.test.ts` open the same screens and must still pass.

## End to end

None as automated tests: the repository has no browser test runner, and adding one would be a new dependency. What only a laid-out page shows is measured in Chrome over the DevTools protocol, during the build and again at verification:

- AC-1, AC-2, AC-3: each button's laid-out height, 40 px, at five widths.
- AC-4: each label's box inside its button's box at 200%.
- AC-5: each label on one line at the default text size.
- AC-6, AC-8: the hint's last line, and the problem line's, above the button's top at 200%.
- AC-7: the distance from the Repository field to the button at the default text size, before and after.
- AC-9: the page's scroll width against the window's.
