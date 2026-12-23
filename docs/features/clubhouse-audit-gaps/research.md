# Clubhouse: close the gaps the first audit found — research

## Question

How is every line of running text on the Clubhouse page held to at most 75 characters, at every width and at 200% text, and how does the suite show that it stays so? A second question, smaller, follows from the investigation: how is a request to the viewer made safe from a pause in its own process?

## Options

For the measure of running text:

- **OPT-1** Give every kind of running text a measure in `ch` in the page's one stylesheet, with no dependency. The measure follows the font, since `ch` is the width of the font's own `0`. The suite holds each kind of running text to that measure; the characters on a line are counted in a real browser at verification.
- **OPT-2** The same, with a measure in `rem`. That is a fixed width at a given text size: it grows with the text, but does not follow the font.
- **OPT-3** Lay the pages out in a real browser inside the suite with Playwright Test (`@playwright/test`), and count the characters on each line in a test.
- **OPT-4** Drive the Chrome already installed on a machine from a test, over the DevTools protocol, by hand, with no dependency, and count the characters there.

For the request that fails after a pause:

- **OPT-5** Keep the test's own synchronous work out from between its requests, so no request waits on a connection the server has given up.
- **OPT-6** Switch off the viewer server's keep-alive timeout (`keepAliveTimeout = 0`), so that it never closes an idle connection itself.

## Comparison

| Option | Weekly downloads | Stars  | Last release       | Licence    | Fits our code?                                                                                         | Cost of leaving later                           |
| ------ | ---------------- | ------ | ------------------ | ---------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| OPT-1  | n/a              | n/a    | n/a                | n/a        | yes: one stylesheet sets every measure today                                                           | none                                            |
| OPT-2  | n/a              | n/a    | n/a                | n/a        | yes, but a measure in `rem` holds 102 characters today at 44rem and would hold more in a narrower font | none                                            |
| OPT-3  | 140,663,154      | 102.7k | 1.66.0, 2026-12-17 | Apache-2.0 | partly: a new runner beside Angular's, and a browser to download on every machine and in CI            | medium: a second test runner and its browsers   |
| OPT-4  | n/a              | n/a    | n/a                | n/a        | partly: needs Chrome on every machine that runs the suite, which the repository does not require today | low, but a hand-written protocol client to keep |
| OPT-5  | n/a              | n/a    | n/a                | n/a        | yes: a change to one test                                                                              | none                                            |
| OPT-6  | n/a              | n/a    | n/a                | Node's own | partly: it fixes the reset, but a connection a client leaves open is then never closed by the server   | low: one line                                   |

## Recommendation

OPT-1 for the measure, because the page keeps its whole look in one stylesheet, and a measure in `ch` follows whatever font the reader's system gives `system-ui`. With Segoe UI the page's 704 px held up to 102 characters, which is about 78 `ch`. So a measure near 55 `ch` keeps a line near 70 characters, under 75 with room for words of narrow letters.

OPT-5 for the request, because the reset comes from the test's process being held busy between two requests to a server in the same process. A browser using the real dashboard is another process, and the server's 5-second idle limit protects it from connections left open, which OPT-6 would give up.

What would change this:

- A font on some system whose average letter is much narrower than its `0` would put a `ch` measure over 75 characters. Counting in a real browser at verification would show it, and a smaller measure would follow.
- If the owner wants line length checked by the suite in a browser rather than at verification, OPT-3 is the widely used way, and it needs the owner's agreement as a new dependency.

## Sources

- https://www.npmjs.com/package/@playwright/test — version 1.66.0, 140,663,154 weekly downloads, licence Apache-2.0, repository `github.com/microsoft/playwright`, installed with `npx playwright install` for its browsers. Read on 2026-12-17.
- https://github.com/microsoft/playwright — 102.7k stars, latest release v1.66.0 dated 2026-12-17: the repository the npm page links to. Read on 2026-12-17.
- https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/length — `ch` is the advance measure of the glyph `0` in the element's font, or 0.5em where that cannot be known. Read on 2026-12-17.
- https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html — Success Criterion 1.4.8 (AAA) asks that a block of text be no wider than 80 characters; the visual review's rule, 45 to 75, is stricter. Read on 2026-12-17.
- https://nodejs.org/api/http.html — `server.keepAliveTimeout` defaults to 5000 ms. It is the inactivity after the last response before the socket is destroyed, and 0 switches it off. Read on 2026-12-17.

What I could not find out: how wide `0` is against the average letter in the fonts `system-ui` resolves to on macOS and on Linux desktops, since I have neither here. This is why the count at verification decides.
