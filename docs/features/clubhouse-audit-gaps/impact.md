# Clubhouse: close the gaps the first audit found — impact

## Files and modules touched

| File or module                                                    | New, changed or removed                                                                                          | What depends on it                                                                                        |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `apps/clubhouse-web/src/styles.scss`                              | changed: a measure on every kind of running text, and the mark's sentence at the body's size                     | every page of the Clubhouse web app; it is the only stylesheet (`angular.json` `styles`)                  |
| `apps/clubhouse-web/src/app/*.test.ts`                            | new test of the measures, beside the page's other tests                                                          | nothing                                                                                                   |
| `apps/clubhouse-api/src/test/kotlin/.../testing/`                 | a new helper that talks to the server on a real port                                                             | the new tests only; `ServerTest.kt` and its 40-odd users are not changed                                  |
| `apps/clubhouse-api/src/test/kotlin/.../checkout/`, `.../record/` | new tests over a socket for AC-4 to AC-11                                                                        | nothing                                                                                                   |
| `packages/core/scripts/record_examples.mjs`                       | changed: what it shares with the new script moves out to a module of its own                                     | `pnpm --filter @lilcaddie/core records:examples`, which a person runs to write `packages/testing/records` |
| `packages/core/scripts/` (two new files)                          | new: that module, and a script that makes records with a fresh key, links to a running server and sends them     | the new server test for AC-11                                                                             |
| `turbo.json`                                                      | changed: the server's tests wait for core's build, as `lilcaddie#build` already waits for `@lilcaddie/mcp#build` | `pnpm test`, `pnpm verify`, CI                                                                            |
| `packages/viewer/src/applications.test.ts`                        | changed: its synchronous work moves out from between its requests                                                | nothing                                                                                                   |

Checked by search: `styles.scss` is named only in `angular.json`. `record_examples.mjs` is named in `packages/core/package.json` (`records:examples`), `packages/testing/README.md` and the forward README. `applications.test.ts` is imported by nothing.

## Behaviour that changes

- **On the page:** paragraphs, the steps of the empty state, the goal of a run and the sentence beside a mark become narrower, wrapping sooner on wide screens. The mark's sentence becomes larger, 16 px against 14 px, so a table row of runs grows taller. Nothing changes below about 500 px wide, where the frame is already narrower than the new measure.
- **In the suite:** the server's tests start a second Spring context listening on a real port, and run `node`. A machine that runs the server's tests now needs Node on its `PATH`. Every machine that builds the repository has it, since the build runs on pnpm.
- **For the person who writes the shared examples:** `pnpm --filter @lilcaddie/core records:examples` writes the same kinds of example as before.
- **Nothing a checkout sends or a server answers changes.** No main code of the server, of core or of the viewer is changed: only the page's stylesheet, tests, scripts and build order.

## Risks

| Risk                                                                                                       | Likelihood | Effect                                   | How it will be caught                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A `ch` measure lets more than 75 characters through in a font whose letters are narrow beside its `0`      | medium     | the rule is still broken on some systems | characters counted per line in Chrome at verification, at 320 to 1920 px and at 200%; the fonts of macOS and Linux are not on this machine, so that is stated as not checked   |
| The narrower measure catches text that is not running text (a table, a command, a code) and wraps it badly | low        | a layout breaks                          | the measure applies only to the kinds the spec names; screenshots of every page at 320, 768 and 1280 px at verification; the page tests that already check each page           |
| The larger mark sentence pushes a table row of runs out of shape at 640 to 1000 px                         | low        | rows harder to read                      | screenshots of a checkout's page with twelve runs at 768 and 1280 px                                                                                                           |
| The test on a real port and the MockMvc tests use the same PostgreSQL and disturb each other               | low        | flaky server tests                       | the new tests extend `ServerTest`, which empties the database before each test; JUnit runs the classes one at a time, as now; the whole server suite runs twice at run-tests   |
| `node` is not on the `PATH` the Gradle test sees, or core is not built                                     | low        | the AC-11 test fails                     | the test fails with a message naming what is missing; `turbo.json` makes core build first; run in CI and in `pnpm verify`                                                      |
| Moving helpers out of `record_examples.mjs` changes what it writes                                         | low        | the next run of it writes other examples | the examples are not written again in this work; the change is a move, which review checks line by line; `examples.test.ts` and `SharedExamplesTest.kt` read the file as it is |
| Reordering `applications.test.ts` weakens what it checks                                                   | low        | a regression would no longer be caught   | its three requests and three assertions stay exactly as they are; review compares them; AC-12's 20 runs under load at verification                                             |
| A private key is written down by the new script or test                                                    | low        | a key leaks                              | the key is made in memory with `generateKeyPairSync` and never written; Gitleaks at the security phase                                                                         |

## Data and migrations

None: no table, stored value, configuration of the server or setting of the checkout changes.

## Rollback

Revert the commit. The stylesheet returns to its old measures, and the tests, scripts and build order to where they were. Nothing is stored that would need undoing, and nothing here is one-way.
