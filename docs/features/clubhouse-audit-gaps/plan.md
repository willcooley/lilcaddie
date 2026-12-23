# Clubhouse: close the gaps the first audit found — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code.
  - AC-1 to AC-3: the page's one stylesheet.
  - AC-4 to AC-10: the server's tests, which need a way to reach a real port; `SessionCookieTest` shows one.
  - AC-11: core's records script and a server test.
  - AC-12: the viewer's test.
    No conflicts.
- spec.md against impact.md: every risk is covered.
  - The measure's risks by AC-1 to AC-3, counted at verification.
  - The shared database by the tests extending `ServerTest`.
  - `node` and core's build by T-9.
  - The move of helpers by T-6 and T-7, which only move code.
  - The reorder of the viewer's test by keeping its requests and assertions as they are (tests phase).
  - The key written down by T-8.
    No conflicts.
- research.md against investigation.md: OPT-1, a measure in `ch` in `styles.scss`, fits the one stylesheet. OPT-5 fits the cause found, a pause in the test's own process. No conflicts.
- Unknowns carried forward:
  - Whether jsdom gives the stylesheet's values to `getComputedStyle`. This decides how the tests phase checks AC-1 to AC-3 in the suite; the count of characters is made at verification in any case.
  - Whether a Kotlin test may start `node`. T-9 makes core's build come first; the test reports a missing `node` by name.
- AC-4 to AC-10 and AC-12 ask that behaviour which already exists be shown, so their tests are written in the tests phase and are expected to pass at once there. The tasks below that name them are the parts outside the tests: the build order, and what the two READMEs tell the next person.

- Return visit after the review. R-1 (the lint error in `running_text.test.ts`) was a test's own fault, corrected in the tests phase. R-2 and R-3 are answered by T-13 to T-17. `link.ts` and `send.ts` belonged to no unit and join U-2, which owns the script that uses them.
- R-4 (architecture.md says three arguments; the script takes four) is left: the architecture stays as approved, and the audit lists the fourth argument as a deviation with decision `d_mxrprl5827e715`.
- R-5 (three core tests that read the harness's environment marker) existed before this work and is left for a later run; nothing here changes it.
- Second return visit. R-1 to R-3 are resolved. R-6 is answered by T-18. `build.gradle.kts` belonged to no unit and joins U-3, which already makes the server's tests wait for core's build.
- R-7 (the harness's feature-flow test, near its 60 s limit and timing out once under load) existed before this work, in a file it does not touch, and is left for a later run.

## Approach

U-1 (the page's measures), U-2 (lilcaddie's fresh records), U-3 (the build order), U-4 (the server's README) and U-5 (the viewer's README) share no file and depend on nothing. All five can be built at the same time. U-2 comes before the AC-11 test can pass, and U-3 before it can pass in `pnpm test`. The tests that send to a real port, and the viewer test's reordering, are written in the tests phase, since they are tests.

## Work units

### U-1 The measure of running text on the page

Files: `apps/clubhouse-web/src/styles.scss`
Depends on: none

- [x] T-1 [AC-1] [AC-2] Hold paragraphs to one measure of running text, given once in `ch` (`apps/clubhouse-web/src/styles.scss`)
- [x] T-2 [AC-1] [AC-2] Hold the items of a list of steps to that measure (`apps/clubhouse-web/src/styles.scss`)
- [x] T-3 [AC-1] [AC-2] Hold the goal set apart under "written by the agent or developer" to that measure (`apps/clubhouse-web/src/styles.scss`)
- [x] T-4 [AC-3] Set the sentence beside a mark in the body's font, as running text (`apps/clubhouse-web/src/styles.scss`)
- [x] T-5 [AC-1] [AC-2] Hold the sentence beside a mark to that measure (`apps/clubhouse-web/src/styles.scss`)

### U-2 Records lilcaddie makes with a fresh key

Files: `packages/core/scripts/made_records.mjs`, `packages/core/scripts/record_examples.mjs`, `packages/core/scripts/send_fresh_records.mjs`, `packages/core/src/forward/link.ts`, `packages/core/src/forward/send.ts`
Depends on: none

- [x] T-6 [AC-11] Move the making of a run's record from a store in memory (`asInLedger`, `recordOf`, `activeRecordOf`, the run's constants and its short run) out of `record_examples.mjs` into a module of its own (`packages/core/scripts/made_records.mjs`)
- [x] T-7 [AC-11] Make `record_examples.mjs` take those from the new module, writing what it wrote before (`packages/core/scripts/record_examples.mjs`)
- [x] T-8 [AC-11] Add a script that makes a key in memory, links it to a running server with a code it is given, makes a record of each of the four kinds, checks each with `checkRecord`, sends each, and prints lilcaddie's answer beside the server's (`packages/core/scripts/send_fresh_records.mjs`)
- [x] T-13 [R-2] Export the path `/api/links` and the schema of a link's answer from core's linking, for the script to use (`packages/core/src/forward/link.ts`)
- [x] T-14 [R-3] Export core's check of a link code from core's linking, for the script to use (`packages/core/src/forward/link.ts`)
- [x] T-15 [R-2] Export the path `/api/records`, the two header names and the schema of a taken record's answer from core's sending, for the script to use (`packages/core/src/forward/send.ts`)
- [x] T-16 [R-2] Make the script import the paths, header names and schemas from core in place of its own (`packages/core/scripts/send_fresh_records.mjs`)
- [x] T-17 [R-3] Make the script check the link code with core's check in place of its own (`packages/core/scripts/send_fresh_records.mjs`)

### U-3 The order of the build

Files: `turbo.json`, `apps/clubhouse-api/build.gradle.kts`
Depends on: none

- [x] T-9 [AC-11] Make the server's `test` task wait for core's build, as `lilcaddie#build` waits for `@lilcaddie/mcp#build` (`turbo.json`)
- [x] T-18 [R-6] Declare `packages/core/scripts` and `packages/core/dist` as inputs of the server's `test` task, as the shared examples are, so a change to what `LilcaddieAndARunningServerTest` runs runs it again (`apps/clubhouse-api/build.gradle.kts`)

### U-4 What the server's README says of its tests

Files: `apps/clubhouse-api/README.md`
Depends on: none

- [x] T-10 [AC-4] [AC-5] [AC-6] [AC-7] [AC-8] [AC-9] [AC-10] Say under "Building and testing it" that some tests run the server on a real port, as a client would meet it (`apps/clubhouse-api/README.md`)
- [x] T-11 [AC-11] Say there that one test runs `node` on core's built code, so core is built first and Node must be on the `PATH` (`apps/clubhouse-api/README.md`)

### U-5 What the viewer's README says of its tests

Files: `packages/viewer/README.md`
Depends on: none

- [x] T-12 [AC-12] Say that a test which starts the viewer in its own process keeps its synchronous work out from between two requests, because the server closes a kept connection after 5 idle seconds (`packages/viewer/README.md`)
