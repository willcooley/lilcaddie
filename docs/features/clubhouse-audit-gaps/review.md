# Clubhouse: close the gaps the first audit found — code review

## Scope

Third visit. Reviewed against `spec.md`, `plan.md` and `architecture.md`. The branch's work is uncommitted, so this run's changes were read file by file:

- `apps/clubhouse-web/src/styles.scss`: the measure `$running-text-measure` and the rules that use it; `.mark-says`.
- `packages/core/scripts/made_records.mjs`, `record_examples.mjs` (its imports and the moved code), `send_fresh_records.mjs`.
- `packages/core/src/forward/link.ts` and `send.ts`, changed on this visit:
  - newly exported: `LINKS_PATH`, `linkedSchema`, `assertLinkCode`, `RECORDS_PATH`, `MESSAGE_HEADER`, `SIGNATURE_HEADER`, `takenSchema`;
  - each holds what it held, and each has a one-line doc comment.
- `apps/clubhouse-api/build.gradle.kts`, changed on this visit: `packages/core/scripts` and `packages/core/dist` declared as inputs of the test task, as file trees.
- `turbo.json`: the dependency of `@lilcaddie/clubhouse-api#test` on `@lilcaddie/core#build`.
- `apps/clubhouse-api/README.md`, `packages/viewer/README.md`: the paragraphs added.
- Tests:
  - `apps/clubhouse-web/src/app/running_text.test.ts`, whose stylesheet component now clears the text size in `ngOnDestroy`;
  - the server's `RunningServer.kt`, `LinkCodeOnARunningServerTest.kt`, `RecordsOnARunningServerTest.kt` and `LilcaddieAndARunningServerTest.kt`;
  - `packages/viewer/src/applications.test.ts`.

Run here:

- web lint: exit 0;
- core lint and typecheck: exit 0;
- three Gradle runs of `LilcaddieAndARunningServerTest`:
  - the first, after the build file changed, ran the test;
  - the second was up to date and ran nothing;
  - the third ran it again after a file appeared in `packages/core/dist`, and `--info` named the input property `lilcaddie` as the cause;
- `packages/core/dist`: 464 files, 2.3 MB, and `scripts` 36 KB. Hashing them is no real cost.
- the whole suite: exit 0, 17 of 17 tasks, including the harness test of R-7. lilcaddie's gate ran it again and passed.

## Findings

| ID  | Severity  | Where                                                                                                          | Problem                                                                                                                                                                                                                                                                                                                | Recommendation                                                  |
| --- | --------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| R-1 | Important | `apps/clubhouse-web/src/app/running_text.test.ts:25`                                                           | Resolved. The empty `PageStyles` class failed lint. It now clears the root text size a test sets when it is destroyed with the test, and web lint exits 0.                                                                                                                                                             | None.                                                           |
| R-2 | Important | `packages/core/scripts/send_fresh_records.mjs`                                                                 | Resolved. The script imports `LINKS_PATH` and `linkedSchema` from `link.ts`, and `RECORDS_PATH`, `MESSAGE_HEADER`, `SIGNATURE_HEADER` and `takenSchema` from `send.ts`. It holds no copy of them.                                                                                                                      | None.                                                           |
| R-3 | Important | `packages/core/scripts/send_fresh_records.mjs` (`isLinkCode`)                                                  | Resolved. The script checks a link code with core's `assertLinkCode`. It turns only core's refusal (`E_INVALID_INPUT`) into the usage line and exit 2, and throws any other error on.                                                                                                                                  | None.                                                           |
| R-4 | Minor     | `docs/features/clubhouse-audit-gaps/architecture.md:70`                                                        | The data flow says the script checks three arguments. It checks four; the fourth, the time to sign with, is decision `d_mxrprl5827e715`.                                                                                                                                                                               | Left as approved; the audit lists it as a deviation.            |
| R-5 | Minor     | `packages/core/src/engine/roles.ts:26`                                                                         | Not introduced here. Three core tests (`codemap.test.ts`, `profile.test.ts`) fail when `vitest` runs straight from an agent's shell, because `CLAUDECODE` makes the caller an agent; `turbo` filters it.                                                                                                               | For a later run.                                                |
| R-6 | Important | `apps/clubhouse-api/build.gradle.kts:73-80`                                                                    | Resolved. The test task declares core's scripts and build as inputs, so a change to either runs `LilcaddieAndARunningServerTest` again. They are file trees, so a core not yet built is no configuration error; the test then fails with the script's own output, which `LilcaddieAndARunningServerTest.kt:26` prints. | None.                                                           |
| R-7 | Minor     | `packages/harness/src/flows.test.ts`, "the feature flow, run > takes a feature from idea to shipping approval" | Not introduced here, and not touched. It took 49.3 s and 51.2 s in two full runs, against its 60 s limit, and timed out at 61.4 s in a third run, beside Gradle and a second build. It fails sometimes under load; it passed in this visit's run.                                                                      | For a later run: give it a limit with room, or make it lighter. |

## Verdict

approve: R-1, R-2, R-3 and R-6 are resolved, and what remains is Minor: R-4 goes to the audit as a deviation, and R-5 and R-7 existed before this work.
