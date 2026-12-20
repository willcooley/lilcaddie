# Clubhouse: close the gaps the first audit found — tests

## Unit

- AC-1 `apps/clubhouse-web/src/app/running_text.test.ts`:
  - "holds every paragraph to a measure of 55 characters"
  - "holds every step of a list of steps to a measure of 55 characters"
  - "holds the goal set apart under "written by the agent or developer" to a measure of 55 characters"
  - "holds the sentence beside a mark to a measure of 55 characters"
- AC-2 `apps/clubhouse-web/src/app/running_text.test.ts`: "keeps the measure at 55 characters when the text is at 200%"
- AC-3 `apps/clubhouse-web/src/app/running_text.test.ts`: "sets the sentence beside a mark at the size of running text, 16 pixels"

These run on the page's real stylesheet, in jsdom. A unit test does not load `styles.scss` by itself. The test brings it in as an unencapsulated component's stylesheet, so Angular's build compiles it as it compiles the page's.

jsdom resolves `var()` and `rem`, but lays nothing out. So these tests show:

- the measure each kind of running text is given, which jsdom counts as half an em for each `ch`: 440 px at 16 px, 880 px at 200%;
- the size of the mark's sentence.

They cannot count the characters on a line. That count, in Chrome at 320 to 1920 px and at 200%, is made at verification.

All six fail now, for the missing measure and size: the paragraphs are 704 px, the steps, the goal and the mark's sentence have no measure, and the mark's sentence is 14 px.

Return visit after the review: R-1 found the test's empty stylesheet component failing lint (`no-extraneous-class`). The component now removes the text size a test sets on the page when it is destroyed with the test, which the file's `afterEach` did before; nothing it checks changed. R-2 and R-3 need no test: they ask that the script use core's own constants, schemas and check, and `LilcaddieAndARunningServerTest` still runs the script end to end.

Second return visit: R-6 asks the server's test task to run again when core's scripts or build change. That is a property of the build, not of the code under test, so no test is added. Its check is the run itself: after T-18, a change to the script must make `node scripts/gradle.mjs test` run `LilcaddieAndARunningServerTest` without `--rerun`.

## Integration

Over a real port, the whole server with a real PostgreSQL (`RunningServerTest`, `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/testing/RunningServer.kt`):

- AC-4 `checkout/LinkCodeOnARunningServerTest.kt`: "refuses a link code with 401 to a caller without the administrator key"
- AC-5 `checkout/LinkCodeOnARunningServerTest.kt`: "stores no link code for a caller without the administrator key"
- AC-6 `record/RecordsOnARunningServerTest.kt`: "takes a record of exactly 20,000 events from a linked checkout"
- AC-7 `record/RecordsOnARunningServerTest.kt`: "refuses a record of 20,001 events with 413"
- AC-8 `record/RecordsOnARunningServerTest.kt`: "holds no run from a refused record of 20,001 events"
- AC-9 `record/RecordsOnARunningServerTest.kt`: "refuses with 409 a later record that does not continue the one held"
- AC-10 `record/RecordsOnARunningServerTest.kt`: "keeps the record it held unchanged after refusing one that does not continue"
- AC-11 `record/LilcaddieAndARunningServerTest.kt`: "gives the answer lilcaddie gives to a record of each kind lilcaddie makes with a fresh key"
- AC-12 `packages/viewer/src/applications.test.ts`: "reads a run in a repository on the list, and in no other". Its synchronous work is now done before its first request; its three requests and three assertions are as they were.

AC-11 fails now: the script it runs, `packages/core/scripts/send_fresh_records.mjs`, does not exist.

The tests of AC-4 to AC-10, and of AC-12, pass when written. The behaviour they show already exists. The spec asks that it be shown against a running server, and under load, not that it change. This is recorded as D-6. Each still compares an exact value, and fails if the server answers otherwise. Things that would make them fail:

- AC-4: `/api/link-codes` permitted to readers.
- AC-7: 20,001 events taken.
- AC-10: the held record replaced.

Tests on a real port go over the socket only, never through MockMvc. MockMvc's `csrf()` changes the security filter that the port shares, and sign-ins there then fail. This was found while writing these tests, and is written where the helper is declared.

## End to end

None: the integration tests above meet the server as a checkout meets it, over a socket, and the page's lines are counted in Chrome at verification, where a browser lays them out.
