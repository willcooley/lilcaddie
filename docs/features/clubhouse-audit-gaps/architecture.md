# Clubhouse: close the gaps the first audit found — architecture

## Approach

The page keeps its whole look in `apps/clubhouse-web/src/styles.scss`, so the measure of running text is given there, once, as a length in `ch`. Paragraphs, the steps of a list, the goal set apart and the sentence beside a mark are each held to it. The mark's sentence takes the body's font.

What the first slice only tested through MockMvc is tested again over a socket. A new helper beside `ServerTest` starts the whole server on a random port and talks to it with `java.net.http.HttpClient`, as `SessionCookieTest` already does, and new test classes repeat AC-4 to AC-10 through it.

For AC-11, lilcaddie's own code has to make, seal and check the records. Core's entry does not export the record's functions, and core's scripts already use its built code directly. So the making of a record moves out of `record_examples.mjs` into a module beside it, and a new script beside them links a fresh checkout to a running server, sends one record of each kind, and prints lilcaddie's answer beside the server's. A server test runs that script with `node` and compares the two. `turbo.json` makes the server's tests wait for core's build.

The viewer's test that failed is reordered, so that its synchronous work is done before its first request.

## Components

- `apps/clubhouse-web/src/styles.scss`: the measure of running text, given once, on `p`, the `li` of a list of steps, `.written blockquote` and `.mark-says`; `.mark-says` in the body's font. Changed.
- `packages/core/scripts/made_records.mjs`: makes the record lilcaddie builds of a run with given events, from a store in memory. New: moved, not written again, out of `record_examples.mjs`, with the run's id given rather than fixed.
- `packages/core/scripts/record_examples.mjs`: writes the shared examples, taking the making of a record from `made_records.mjs`. Changed: it writes the same kinds of example as before.
- `packages/core/scripts/send_fresh_records.mjs`: links a fresh checkout to a running server and sends it four records, printing both answers for each. New.
- `turbo.json`: `@lilcaddie/clubhouse-api#test` depends on `build` and on `@lilcaddie/core#build`. Changed.
- `apps/clubhouse-api/README.md`: says which tests run the server on a real port, and that one runs `node`. Changed.
- `packages/viewer/README.md`: says why a test that starts the viewer in its own process keeps synchronous work out from between requests. Changed.
- Tests, written in the tests phase:
  - a helper for a running server under `src/test/kotlin/.../testing/`;
  - test classes for AC-4 to AC-11 under `checkout/` and `record/`;
  - a test of the page's measures beside the page's other tests;
  - the reordering of `packages/viewer/src/applications.test.ts`.

No component is a second implementation of an interface, and no function that others call changes its signature. `recordOf` in its new module takes the run's id as an argument whose default is the one it used before, so `record_examples.mjs` calls it as it did.

## File placement

- `packages/core/scripts/made_records.mjs`:
  - Used by `record_examples.mjs` and `send_fresh_records.mjs`, both in `packages/core/scripts/`.
  - Kind: script (a module the scripts share).
  - Role: makes records with core's built code.
  - Copies `packages/core/scripts/record_examples.mjs`, beside it: lower case with underscores, `.mjs`, imports of `../dist/...`.
- `packages/core/scripts/send_fresh_records.mjs`:
  - Used by the server's AC-11 test, which runs it with `node`.
  - Kind: script.
  - Role: a program run by hand or by a test, that prints what it found.
  - Copies `packages/core/scripts/record_examples.mjs`, beside it.
- Tests (tests phase), each beside the files of their kind:
  - `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/RunningServer.kt` copies `testing/ServerTest.kt`;
  - the classes under `checkout/` and `record/` copy `access/SessionCookieTest.kt`, named for their class and ending in `Test.kt` (D-9 of the first slice);
  - the page's test copies `apps/clubhouse-web/src/app/trust_mark.test.ts`, beside the code it tests.

## Data flow

**AC-1 to AC-3: the page.**

1. The browser loads the page, and its one stylesheet.
2. Each element of running text is laid out no wider than the measure, in characters of its own font.
3. Nothing arrives from outside here; the text shown is what the server sent, already bounded by the first slice.

**AC-4 to AC-10: a running server.**

1. The test starts the server on a random port with a real PostgreSQL (`ServerTest`'s container), empty before each test.
2. It asks for the XSRF cookie with a `GET`, signs in with a `POST` to `/api/session`, and carries the session and the token as headers by hand. The cookies are `Secure` and the test speaks plain HTTP.
3. It sends each request over the socket. What comes back is read as text, and as JSON with Jackson's tree, never cast.
4. The checks are made where the first slice makes them. Who may act is decided by the server's security rules, before a route runs. A record's size is checked by its `Content-Length` before the body is read. Its events are counted as it is read, up to 20,000. All of this is unchanged; the test only meets it over a socket.
5. Sizes:
   - The largest body a test sends is a record of 20,001 events, a few megabytes, well under the 32 MiB a record may be.
   - `HttpClient` is given a time limit of 30 seconds for each request.
   - What the server stores is read back with `JdbcClient` counts and states, one row at a time.

**AC-11: lilcaddie and a running server.**

1. The test makes a link code as administrator (step 2 above).
2. It runs `node ../../packages/core/scripts/send_fresh_records.mjs` from the server's folder. It passes the server's address on the socket, the address the server knows itself by (`SERVER`), and the code, as separate arguments with no shell.
3. The script checks its three arguments: a URL with `http:` or `https:`, an address, and a code of 1 to 64 letters. It refuses anything else with a message and exit 2.
4. It makes a folder under the operating system's temporary folder for the checkout's key, and links with `linkMessage`, signed with that key. It reads the server's answer as JSON with `zod`, as core reads one, taking the checkout's id from it.
5. It makes four records with `made_records.mjs`, each under a run id of its own:
   - one at `full`, sealed;
   - one at `results`, sealed;
   - one at `full` with one event changed after sealing;
   - one at `full` whose seal is made over another record.
6. For each, it asks `checkRecord`, then sends it to `/api/records` with `sendMessage` and `sentSignature` in the two headers. It reads the status and the body.
7. It prints one line of JSON: the four kinds, each with lilcaddie's answer and the server's.
8. It removes the key's folder on every path, with `finally`, so the key exists only while the script runs and is never kept.
9. Each request has a time limit of 10 seconds (`AbortSignal.timeout`). The test gives the whole script 60 seconds and fails with what the script printed if it takes longer or exits other than 0. The test reads that output to at most 1 MiB, then parses it with Jackson.
10. Each run id is distinct, so no record is a later record of another. Four records stay far under 60 a minute.

**AC-12: the viewer's test.** The test makes its repositories and works out every id before it starts the viewer. Then it makes its three requests one after another, with only the parsing of each answer between them.

## Decisions

- **D-1** Use OPT-1: one measure of running text in `ch`, given once in `styles.scss`, starting at 55 `ch`. Why:
  - the measure follows the font that `system-ui` gives;
  - at 16 px in Segoe UI, 704 px (about 78 `ch`) held up to 102 characters, so 55 `ch` should hold about 72 at most;
  - the verify phase counts in Chrome and lowers the measure if any line passes 75.
    Reversible: yes, one value.
- **D-2** Use OPT-5: move the test's synchronous work before its first request, and leave the viewer server's keep-alive as it is. Why: the reset comes from the test's own process being busy for over 5 seconds between two requests to a server in that process, and the server's idle limit protects the real dashboard from connections left open. Reversible: yes.
- **D-3** For AC-11, lilcaddie's side is a script in `packages/core/scripts/` run by the server's test with `node`, rather than an export of core's record functions or a TypeScript test that starts the server. Why:
  - core's scripts already use its built code, and `record_examples.mjs` already makes, seals and checks records with fresh keys;
  - exporting the functions would widen core's public interface for a test;
  - packages may not depend on apps.
    Reversible: yes; a script and a test.
- **D-4** The fresh key lives in a folder under the operating system's temporary folder while the script runs, removed on every path, as `record_examples.mjs` does. Why: core seals with a key it reads from a state folder (`sealDigest`), and the spec's "never stored" is met by the key never outliving the script and never being written into the repository. Reversible: yes.
- **D-5** Make the server's tests wait for core's build in `turbo.json`, not by declaring core as a dependency of the server's package. Why: it is how `lilcaddie#build` already waits for `@lilcaddie/mcp#build`, and it changes no lockfile. Reversible: yes.
- **D-6** The tests of AC-4 to AC-10, and the reordered test of AC-12, show behaviour that already holds, so they pass when written. Why: the spec asks that these be shown against a running server, or under load, not that the behaviour change; the tests phase's rule against a test that passes at once cannot be met by them, and this is said where they are listed. Reversible: yes.

## Alternatives rejected

- OPT-2, a measure in `rem`: rejected, because it does not follow the font. At 44rem the page already held 102 characters, and a narrower font would hold more.
- OPT-3, Playwright Test: rejected for this work, because it is a new dependency with its own browsers to download on every machine and in CI, and a second test runner beside Angular's. The characters on a line are counted in a real browser at verification instead. It remains the way to count them in the suite, if the owner wants that.
- OPT-4, driving the installed Chrome by hand from a test: rejected, because the suite would then need Chrome on every machine that runs it, which the repository does not require today, and a hand-written protocol client to keep.
- OPT-6, switching off the viewer server's keep-alive timeout: rejected, because it gives up the server's protection against connections a client leaves open, to fix a test whose own pause caused the reset.
