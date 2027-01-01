# Live run status in Clubhouse — research

## Question

How should an open page learn that what it shows has changed, when up to 30 seconds late is good enough?

## Options

- **OPT-1** Ask again every 30 seconds, by hand, with the `useAsked` the page has. No new dependency.
- **OPT-2** Ask again every 30 seconds with the package `@tanstack/react-query`.
- **OPT-3** Ask again every 30 seconds with the package `swr`.
- **OPT-4** Have the server tell the page, over server-sent events. No new dependency.

## Comparison

| Option | Weekly downloads | Stars  | Last release | Licence | Fits our code?                                                                                      | Cost of leaving later             |
| ------ | ---------------- | ------ | ------------ | ------- | --------------------------------------------------------------------------------------------------- | --------------------------------- |
| OPT-1  | n/a              | n/a    | n/a          | n/a     | yes: every page asks through `useAsked` already                                                     | none                              |
| OPT-2  | 96,165,246       | 50,912 | 2026-12-27   | MIT     | partly: a second way to ask beside `useAsked`, or every page rewritten                              | medium: a provider and every page |
| OPT-3  | 24,804,060       | 32,504 | 2026-08-12   | MIT     | partly: as OPT-2                                                                                    | medium: every page                |
| OPT-4  | n/a              | n/a    | n/a          | n/a     | partly: the server holds a connection for each open page and must know which pages a record touches | medium: server and page together  |

Downloads are of 2026-12-21 to 2026-12-27. Neither repository is archived.

## Recommendation

OPT-1, because the page already has one place that asks, and what is missing is small: a second way to ask that keeps what is shown, and a clock that stops while the page is hidden. The Page Visibility documentation names a dashboard that should not poll while hidden as a use of that interface. OPT-2 and OPT-3 are widely used and maintained, but holding answers back while a person moves a card or has a dialog open would still be ours to write. OPT-4 is worth it where seconds matter: without HTTP/2 a browser holds at most 6 such connections to one address across all its tabs, and a server in front of this one may not speak HTTP/2.

What would change this recommendation: a need for changes to show within a second or two, or many more pages that keep up.

Not found out: the size either package adds to this page's bundle; the page on SWR's own interval setting could not be opened at the address tried.

## Sources

- https://registry.npmjs.org/@tanstack/react-query — version 5.109.0, its date, licence, link to its repository. Read on 2026-12-28.
- https://api.npmjs.org/downloads/point/last-week/@tanstack/react-query — downloads. Read on 2026-12-28.
- https://api.github.com/repos/TanStack/query — stars, not archived. Read on 2026-12-28.
- https://tanstack.com/query/latest/docs/framework/react/guides/polling.md — asking again on a timer, and in the background only when told to. Read on 2026-12-28.
- https://registry.npmjs.org/swr — version 2.5.1, its date, licence, link to its repository. Read on 2026-12-28.
- https://api.npmjs.org/downloads/point/last-week/swr — downloads. Read on 2026-12-28.
- https://api.github.com/repos/vercel/swr — stars, not archived. Read on 2026-12-28.
- https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/server-sent_events/using_server-sent_events/index.md — the limit of 6 connections without HTTP/2. Read on 2026-12-28.
- https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/page_visibility_api/index.md — hidden pages, dashboards that poll, timers slowed in the background. Read on 2026-12-28.
