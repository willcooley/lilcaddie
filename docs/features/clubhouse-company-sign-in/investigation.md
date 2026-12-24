# Clubhouse: signing in with a company account — investigation

## How it works today

**Signing in.** `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt` takes `POST /api/session` with a JSON `key` of at most 4 KiB. `AccessRules.keyAuthentication` asks `AccessKeys.roleOf`, which compares the key's SHA-256 with the digests of the two keys in constant time and gives `Role.ADMINISTRATOR`, `Role.READER` or nothing. The role itself becomes the principal of the session: nothing says who the person is. The session id and the page's token are renewed on signing in, and the security context is saved in the servlet's own session, held in the server's memory. `DELETE /api/session` ends it. The answer to signing in is `SignedIn(role)`.

**The keys must exist.** `AccessKeys` refuses to start the server where either key is not set, shorter than 32 characters, or both are the same. `compose.yaml` refuses to start without both variables.

**Who may call what.** `AccessRules.accessFilters` is one list: the page's files and `POST /api/links`, `/api/records` and `/api/session` are open; `GET /api/checkouts`, `/api/checkouts/*/runs`, `/api/checkouts/*/runs/*` and `POST …/check` need either role; `POST /api/link-codes` and `/api/checkouts/*/revocation` need the administrator; anything else is denied. A caller who is signed in but not allowed gets status 401, not 403: `accessDeniedHandler` sets `SC_UNAUTHORIZED`. Requests that change something carry the page's token from a cookie (`csrfTokens`), except the two a checkout calls.

**The session cookie** is `http-only`, `secure` and `same-site: strict` (`application.yaml`), as is the token's cookie. A strict cookie is not sent when another site sends the browser here, which is what an identity provider does when it returns a person. No session has a set length: the servlet container's default idle time applies, and nothing ends a session at a fixed age.

**Looking.** `CheckoutRoutes.list` returns every checkout, in pages of `PAGE_SIZE` (100) ordered by repository and id, grouped by repository, from `CheckoutStore.list`. `RecordRoutes.list` finds the checkout by id (`CheckoutStore.find`) and answers `NO_SUCH_CHECKOUT` (404, "No checkout is held under this id.") where there is none; `open` and `checkAgain` call `RepeatCheck.check(checkout, run)` and answer `NO_SUCH_RUN` (404, "No run is held under this id."). None of them asks who is looking: every signed-in caller sees everything. The lists carry the caller's `role`, which the page uses to show or hide the link-code form and "Revoke".

**Storage.** Flyway migrations V1 to V3 in `src/main/resources/db/migration` make `link_codes`, `checkouts` (with `repository text`), `runs`, `records` and `refusals`. Nothing holds a person, a project or a membership. `refusals` holds refused records by checkout; there is no log of sign-ins or of refused requests. Stores use `JdbcClient` with named parameters and `@Transactional(timeout = STORAGE_SECONDS)`; time comes from `time/ServerClock.kt`.

**Settings.** `settings/Settings.kt` reads each setting from the environment: `setting` and `settingOrNull` refuse a wrong value naming the variable; `secretOrNull` reads a secret as written and never shows it. `application.yaml` maps `CLUBHOUSE_*` variables to `clubhouse.*`.

**The page.** `apps/clubhouse-web/src/app/clubhouse_api.ts` calls the server and parses every answer with zod. `ask` shows the sign-in page in place of the current one on a 401 (`router.navigateByUrl('/sign-in', {skipLocationChange: true})`). `sign_in_page.ts` is a form with one "Key" field. `app.ts` shows "Sign out" once a request has succeeded. `routes.ts` has three pages and the sign-in page. Nothing on the page says who is signed in, and there is no page for projects. The policy in `AccessRules` allows `connect-src 'self'` and `form-action 'none'`; going to another site by navigation is not limited by it.

**Tests.** Server tests extend `testing/ServerTest.kt` (Spring Boot with MockMvc and a Postgres from Testcontainers); `signedIn(key)` gives a session, `linked()` a linked checkout, `send` a record. `access/AccessTest.kt` holds the rules of who may call what. `PackageImportsTest.kt` holds which folder may import which. Page tests are Vitest in jsdom beside the code (`pages.test.ts`, `sign_in_page.test.ts`, `clubhouse_api.test.ts`).

Run in this phase: `node scripts/gradle.mjs test --rerun --tests "*AccessKeysTest" --tests "*PackageImportsTest"` — 21 and 6 tests, 0 failures.

## Relevant code

Server, under `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`:

- `access/AccessRules.kt` — the list of who may call what, the policy and the token; where new addresses and the sign-in's way through are named.
- `access/AccessKeys.kt` — `Role`, `AccessKeys`: the keys that must now be refused, and need not be set, once company sign-in is set.
- `access/SessionRoutes.kt` — `signIn`, `signOut`, `SignedIn`; the session's renewal on signing in, to reuse.
- `checkout/CheckoutRoutes.kt`, `checkout/CheckoutStore.kt` — `list`, `find`, `revoke`, `makeCode`: lookups to limit to the caller's projects. `NO_SUCH_CHECKOUT` is the answer to reuse.
- `record/RecordRoutes.kt` — `list`, `open`, `checkAgain`: the same. `NO_SUCH_RUN` is the answer to reuse.
- `http/Refusal.kt` — every refusal's shape. `http/Names.kt` — `isName` and `LONGEST_NAME` (200): the check of a repository's name, to reuse for AC-17 and AC-19. `http/Paging.kt` — `pageOf`, `PAGE_SIZE`.
- `settings/Settings.kt` — `setting`, `settingOrNull`, `secretOrNull`, for the identity provider's settings and the list of administrators.
- `time/ServerClock.kt`, `time/WrittenTime.kt` — the one clock and the one written form of a time.
- `json/JsonFields.kt` — `textIn`, `objectIn`, for reading a request's body.
- `src/main/resources/application.yaml`, `compose.yaml`, `README.md` — settings and what a person installing it is told.
- `src/main/resources/db/migration/` — the next migration is V4.
- `build.gradle.kts`, `gradle.lockfile` — the dependencies, locked. Spring Security's web and config parts are there; nothing for OAuth 2 or OpenID Connect is.

Tests: `src/test/kotlin/…/access/AccessTest.kt`, `SessionCookieTest.kt`, `testing/ServerTest.kt`, `PackageImportsTest.kt`, `install/SchemaTest.kt`, `install/EmptySettingsTest.kt`.

Page, under `apps/clubhouse-web/src/app/`:

- `clubhouse_api.ts` — the calls and their zod shapes; `ROLE`, `signIn`, `signOut`, `ask`.
- `sign_in_page.ts` — the key form, to stand beside the company sign-in control.
- `app.ts` — the header with "Sign out", where the person's name goes.
- `routes.ts` — where a projects page is added.
- `checkouts_page.ts`, `checkout_page.ts` — what a role shows; the empty state for a member in no project.
- `styles.scss` — `.short-form`, `.problem`, the tables' boxes: styles to reuse.

## Constraints

- **Arrangement.** (a) The server's source is grouped by the part of the product: `access/`, `checkout/`, `record/`, with shared helpers in `http/`, `json/`, `time/`, `settings/`. The page is flat: `app/checkouts_page.ts`, `app/run_page.ts`. (b) A server test sits in the same package under `src/test/kotlin` (`access/AccessTest.kt`); a page test sits beside its file (`sign_in_page.test.ts`). (c) Kotlin files are named for their main class in PascalCase (`CheckoutStore.kt`, `CheckoutRoutes.kt`: a `…Routes` for addresses, a `…Store` for storage); page files are snake_case with `_page` for a page (`checkout_page.ts`). (d) Code used by more than one folder lives in `http/`, `json/`, `time/`, `settings/`; on the page, in `clubhouse_api.ts`. (e) `PackageImportsTest` holds: `access` imports nothing of `record` or `checkout`; `json`, `http`, `time` and `settings` import nothing of those three or of `install`; `record` and `checkout` import nothing of `install`.
- Kotlin compiles with all warnings as errors. Dependencies are locked in `gradle.lockfile`; the README's "Changing a dependency" says how, and a new one needs the owner's agreement (`AGENTS.md`).
- Migrations V1 to V3 are not edited; a change is a new file.
- Every refusal is a `Refusal` with a reason that says what to do; no secret or body is logged (`AccessTest` checks the log holds no key).
- The page's policy forbids inline script and limits requests to the server's own address; every answer is parsed, never cast.
- The server keeps sessions in memory: a restart signs everyone out, and there is one server.
- The session cookie's `same-site: strict` means the browser does not send it on the request an identity provider's return makes. Whatever ties the return to the request that began it cannot rely on that cookie as it is.
- A signed-in caller who is not allowed is answered 401 today, where the spec asks for 403 (AC-24, AC-25, AC-32).

## Unknowns

- Which identity providers the owner's organisation uses. The spec assumes one, speaking OpenID Connect, that says whether an email address is verified.
- Whether a test can stand in for an identity provider without a new test dependency. To be found in the research.
- What the servlet container's default idle time for a session is here; AC-7 needs a fixed age whatever it is.
- Whether the installed server (`compose.yaml`, the image, `InstallTest`) can be tried with company sign-in set without a real identity provider.
