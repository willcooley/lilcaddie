# Clubhouse: close the gaps the first audit found — investigation

## How it works today

**Text on the page (AC-1 to AC-3).** One global stylesheet, `apps/clubhouse-web/src/styles.scss`, sets every measure. The body takes Material's `--mat-sys-body-large` font (16 px at the default size). The page frame is `max-width: 64rem` (`.frame`). Only `p` is narrowed, to `max-width: 44rem` (704 px). Nothing narrows the other running text:

- the steps of the empty state, which are `li` items;
- the goal, `.written blockquote` in `written_text.ts`, which fills the frame;
- the sentence beside a mark, `.mark-says` in `trust_mark.ts`, a `span` set to `--mat-sys-body-medium` (14 px with a 20 px line).

Measured in Chrome on 2026-12-17 against the first slice's server:

- paragraphs at 1280 px are 704 px wide and hold up to 102 characters a line;
- the goal is 956 px wide and holds about 100 characters a line;
- the mark's sentence on a run's page is 807 px wide and 132 characters on one line;
- in a table cell it is 570 px wide and up to 79 characters.

The sentence texts are in `WHAT_IT_PROVES` in `trust_mark.ts`.

**Link codes (AC-4, AC-5).** `LinkingTest.kt` already holds "refuses a link code to a caller who is not the administrator" (401 for no session and for the reader) and "creates no code for a caller who is not the administrator", which counts `link_codes` rows after the refusals and expects 0. Both run through `ServerTest`. `ServerTest` (`apps/clubhouse-api/src/test/kotlin/.../testing/ServerTest.kt`) is `@SpringBootTest` with `@AutoConfigureMockMvc`: every request goes through MockMvc, and none crosses a socket. The table is `link_codes`, in `V1__checkouts_and_records.sql`.

**The 20,000-event limit (AC-6 to AC-8).** `ReceivedRecordTest.kt` "reads 20,000 events and refuses 20,001 with 413" checks the server's reading only. It uses a padded record with a placeholder seal, and a status taken through MockMvc. `SizedRecords.kt` has `MOST_EVENTS = 20_000` and `mostEventsEndingFor`, which make a run of exactly that many events that follow one another. lilcaddie's own sending refuses to make a record of more than 20,000 events before anything is sent: observed on 2026-12-17, "it holds more than 20,000 events, the most that is sent". So no checkout of lilcaddie's can reach the server's limit, and a test has to make such a record itself.

**A record that does not continue (AC-9, AC-10).** `ReceivingTest.kt` has "refuses a later record that does not continue the one it holds, and keeps that one" and "refuses a shorter record than the one it holds, and keeps that one". Both expect 409 and the state held still `completed`, through MockMvc.

**Both sides' answers (AC-11).** `packages/testing/records/records.json` holds 289 examples, each with a public `key`, a record `text` and its expected `answer`. Their answers by kind:

- 20 `verified`;
- 16 `signed`;
- 88 refused 400;
- 23 refused 403;
- the rest refused 422, each naming an event.

They are signed by 8 keys. `packages/core/src/forward/examples.test.ts` "are records lilcaddie answers as the file says" checks each with `checkRecord` (`packages/core/src/forward/record.ts`). `SharedExamplesTest.kt` "answers each record as lilcaddie does" checks each with the server's `readRecord` and `checkRecord`, called directly. The file is written by `packages/core/scripts/record_examples.mjs`. It makes fresh keys on each run with `generateKeyPairSync` and throws them away, building and sealing with core's own `buildRecord`, `sealRecord`, `recordText`, `checkoutSigner`, `linkMessage`, `sendMessage` and `sentSignature`.

**The dashboard's test (AC-12).** `packages/viewer/src/applications.test.ts` "reads a run in a repository on the list, and in no other" starts the viewer in the test's own process (`startViewer`, port 0). It makes three requests with the global `fetch`, which keeps the connection alive between them. Between the second and the third, it calls `applicationsView(stray)` synchronously. The viewer's server (`packages/viewer/src/server.ts`, `http.createServer`) sets `headersTimeout` and `requestTimeout` but leaves Node's `keepAliveTimeout` at its default of 5 seconds. In the failed run of 2026-12-17, the third request ended in `fetch failed … read ECONNRESET`.

Reproduced in a scratch script, with a server in the same process and fetch, at the default keep-alive. The event loop was held busy between two requests:

| Busy for | Second request |
| -------- | -------------- |
| 1000 ms  | answered       |
| 4000 ms  | answered       |
| 5500 ms  | answered       |
| 7000 ms  | ECONNRESET     |

With the server's `keepAliveTimeout` set to 0, it was answered at 5500 and 7000 ms. While the process is busy, neither side's timer runs. Once it is free, fetch sends on the kept socket first, then the server's idle timer fires and closes that socket. Run 10 times with all 24 processors kept busy, the test passed every time: load on the processors alone does not cause it. A long synchronous pause between two requests does.

## Relevant code

- `apps/clubhouse-web/src/styles.scss`: every measure and size of text; `p { max-width: 44rem }`, `.mark-says`, `.written blockquote`, `li`.
- `apps/clubhouse-web/src/app/trust_mark.ts`: the mark and its sentence (`.mark-says`).
- `apps/clubhouse-web/src/app/written_text.ts`: the goal, set apart.
- `apps/clubhouse-web/src/app/checkouts_page.ts`: the empty state's list of steps.
- `apps/clubhouse-web/src/app/pages.test.ts`, `trust_mark.test.ts`, `written_text.test.ts`: how the page is tested today, in jsdom through `@angular/build:unit-test` with Vitest. No test reads a style.
- `apps/clubhouse-api/src/test/kotlin/.../testing/ServerTest.kt`: the base of the server's tests. It holds the real PostgreSQL through Testcontainers (`postgres:18.7`), empties it before each test, and provides `linked`, `send`, `read` and `signedIn`, all through MockMvc.
- `apps/clubhouse-api/src/test/kotlin/.../access/SessionCookieTest.kt`: the one test that runs the server on a real port (`webEnvironment = RANDOM_PORT`, `@LocalServerPort`). It talks to it with `java.net.http.HttpClient`, carrying the session and the XSRF token as headers by hand, since the cookies are `Secure` and the test speaks plain HTTP.
- `apps/clubhouse-api/src/test/kotlin/.../testing/SendHeaders.kt`: `sendHeaders`, the signed message headers of a record.
- `apps/clubhouse-api/src/test/kotlin/.../testing/TestCheckout.kt`: a checkout's key made in the test, `sign` and `seal`.
- `apps/clubhouse-api/src/test/kotlin/.../testing/SizedRecords.kt`: `MOST_EVENTS`, `mostEventsEndingFor`.
- `apps/clubhouse-api/src/test/kotlin/.../testing/MadeRecord.kt`: `madeRecord`, `eventsOfRun`, `MadeEvent`.
- `apps/clubhouse-api/src/test/kotlin/.../checkout/LinkingTest.kt`, `record/ReceivingTest.kt`, `record/ReceivedRecordTest.kt`, `record/SharedExamplesTest.kt`: the tests through MockMvc that the new ones repeat over a socket.
- `packages/core/scripts/record_examples.mjs`: how lilcaddie makes, seals and signs records with a fresh key. `packages/core/src/forward/record.ts` (`buildRecord`, `sealRecord`, `recordText`, `checkRecord`) and `messages.ts` (`linkMessage`, `sendMessage`, `sentKey`, `sentSignature`) are what it calls.
- `packages/viewer/src/applications.test.ts`: the test that failed. `packages/viewer/src/server.ts`: `startViewer`, `HEADERS_TIMEOUT_MS`, `REQUEST_TIMEOUT_MS`.

## Constraints

- Arrangement:
  - (a) The page's components are grouped by page, one file each: `checkouts_page.ts`, `run_page.ts`. The server's code is grouped by the part of the product it serves: `.../clubhouse/record/`, `.../clubhouse/checkout/`.
  - (b) TypeScript tests sit beside their code (`trust_mark.test.ts` beside `trust_mark.ts`). Kotlin tests sit under `src/test/kotlin`, in the package of the code they test (`record/ReceivingTest.kt`), with shared helpers in `testing/` (`ServerTest.kt`, `SizedRecords.kt`).
  - (c) TypeScript files use lower case with underscores (`trust_mark.ts`, `written_text.ts`). Kotlin files are named for their class and end in `Test.kt` (`LinkingTest.kt`, `SessionCookieTest.kt`; decision D-9 of the first slice).
  - (d) Code used by more than one folder lives in `packages/shared` and `packages/testing` for TypeScript, and in `testing/` for the server's tests (`ServerTest.kt`, `SendHeaders.kt`).
  - (e) `core` imports `shared`, never the reverse. Apps import packages, and packages never import apps. `apps/clubhouse-api/package.json` declares no package of the workspace today, so turbo builds it without building `core` first.
- `AGENTS.md` and `docs/ENGINEERING.md`:
  - no key written down (R-40), so a test's key is made in the test and thrown away;
  - external data is parsed, never cast (D1);
  - tests are Arrange, Act and Assert, with exact expected values;
  - no new dependency without the owner;
  - a package declares every tool its scripts run.
- The session cookie and the XSRF cookie are `Secure`. `java.net.http.HttpClient`'s cookie handler will not send them over plain HTTP, so a test on a real port carries them as headers, as `SessionCookieTest` does.
- The server checks that a signed message names its own address, `CLUBHOUSE_ADDRESS`, which the tests set to `SERVER`, `https://clubhouse.example.com`. It does not compare that with the port it listens on.

## Unknowns

- Whether the global stylesheet reaches the page's tests in jsdom through `@angular/build:unit-test`. Nothing tests a style today. It would take one test that reads a computed style.
- Whether jsdom reports a `max-width` or a font size from the stylesheet as `getComputedStyle` values. jsdom cascades declared values but lays nothing out, so it cannot count characters on a line.
- How long `applicationsView(stray)` took in the failed run. It was not timed, and the failure is explained by any synchronous pause of more than about 6 seconds between two requests. Whether other synchronous work in the test, besides that call, falls between two requests, I did not establish.
- Whether a Kotlin test may start `node` to run lilcaddie's code. No server test starts another program today besides Docker, through Testcontainers and `InstallTest.kt`.
