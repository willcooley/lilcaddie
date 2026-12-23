# Clubhouse accounts — investigation

Paths under "server" are relative to `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, and those under "page" to `apps/clubhouse-web/src/app/`.

## How it works today

**Two ways in, never both.** `CompanySignIn` (server, `access/CompanySignIn.kt`) is set where its three settings are given; `SessionRoutes` then says `WayIn.COMPANY`, and otherwise `WayIn.KEYS`. Where it is not set, `AccessRules.keyAuthentication` reads the two keys through `keysAsTheWayIn`, which refuses to start the server where either is missing, short or equal to the other. Where it is set, that same bean refuses every key.

**Signing in with a key.** `POST /api/session` (`SessionRoutes.signIn`) reads a body of at most 4 KiB, takes its text `key`, and gives it to `keyAuthentication`. `AccessKeys.roleOf` compares SHA-256 digests in constant time. A wrong key throws `BadCredentialsException`, answered 401 with no body by the `HttpStatusEntryPoint`. Nothing limits how often it is tried, and neither a key's sign-in nor a refused key is recorded.

**Signing in with a company account.** `CompanySignIn.returned` reads the checked token, `People.signedIn` writes the row and the entry "signed-in", and the role is decided there and then: administrator where the address is in `CLUBHOUSE_ADMINISTRATORS`, otherwise member. That list is read when the server starts, whether or not company sign-in is set, and is private to `CompanySignIn`.

**The session.** Both ways end in `OpenedSessions.open`, which renews the session id and the page's token and saves an `Authentication` whose principal is a `Caller` (`access/Caller.kt`): role, time of signing in, and for a person the email address and name. The session is the servlet container's own, held in memory: 8 hours idle (`application.yaml`), cookie `Secure`, `HttpOnly`, `SameSite=Strict`. `SignInAge`, a filter after `SecurityContextHolderFilter`, ends one whose `signedInAt` is over 8 hours old. The server keeps **no list of sessions by person**, and reads nothing stored about a caller on later requests: today nothing can end somebody else's session.

**Who may call what.** `AccessRules.accessFilters` names each address with the roles that may call it, and refuses any other. `NotAllowed` answers 403 with a `Refusal` and adds "refused" to the record of use; no session, or no page token, is 401.

**What a member sees.** `Caller.seenBy` is the email address for a member and null for anyone else. `project/Membership.kt` limits every lookup by it, against `project_people.email`, on each request. It does not ask how the member signed in, so a member with an account would be limited with no change there.

**The page.** `sign_in_page.ts` asks `GET /api/session` and shows either the company button or one field for a key. `app.ts` shows the navigation and the account menu ("Signed in as" the name, or the role where there is none). `clubhouse_api.ts` checks each answer with zod and turns statuses into words. The server serves its one document at the addresses listed in `PageRoutes.document`, the same addresses `AccessRules` lists in `PAGE`.

**Where a document and the code, or two rules, disagree**

- `docs/products/clubhouse-control-plane/security.md:125-127` says "the product keeps no passwords", and people sign in through the organisation's provider. This feature changes that, by the owner's choice of "Clubhouse's own accounts".
- `project_rules.ts` takes `way === 'keys'` to mean that everybody sees every checkout: "This server takes keys, so everybody who signs in sees every checkout", and "Projects limit what people see once company sign-in is set." With accounts on such a server, both become untrue for members.
- `V4__people_and_projects.sql:1-2` says of the table `people` "No password is kept". It is true of that table and stays so only if accounts are not put in it. An applied migration cannot be edited.
- `apps/clubhouse-api/README.md` ("Signing in", "Projects", the settings table and what is recorded) describes two ways in, `CLUBHOUSE_ADMINISTRATORS` as for company sign-in alone, and key sign-ins as not recorded. AC-51 records refused ones.
- `clubhouse_api.ts` shows the server's own reason for 400, 403, 404 and 409, not for 429, for which it always says to wait a minute. AC-45 needs the minutes.
- `PROBLEMS` in `clubhouse_api.ts` says of a 401 that you need to sign in; `ask` also sends the person to the sign-in page on a 401.

## Relevant code

To change, server:

- `access/SessionRoutes.kt` — `signIn` (a password beside a key), `SignedIn`, `SessionView`, `CallerView`, `WayIn`: what the page is told.
- `access/AccessRules.kt` — `PAGE`, the rules for new addresses, the filter chain, `keyAuthentication`.
- `access/Caller.kt` — `Caller`: nothing in it says that a session belongs to an account, which AC-31, AC-34 and AC-38 need to know.
- `access/CompanySignIn.kt` — `administrators` and `addressesIn`, private there, needed for AC-23.
- `access/UseRecord.kt` — `UseKind`; the table's check constraint lists the same words, so new ones need a migration.
- `access/SignInAge.kt` — the place in the chain where a session is ended; the nearest thing to what AC-17, AC-33 and AC-35 ask.
- `install/PageRoutes.kt` — the addresses of the page's document.
- `apps/clubhouse-api/src/main/resources/db/migration/` — a new `V5__….sql`; V1 to V4 are applied and fixed.
- `apps/clubhouse-api/README.md`, `docs/products/clubhouse-control-plane/security.md` and `scope.md`.

To change, page:

- `sign_in_page.ts`, `clubhouse_api.ts`, `app.ts` (account menu), `addresses.ts` (`AREAS`, whose only limit is `forReader`: "People" needs administrators alone), `routes.ts`, `icon.ts`, `project_rules.ts` with `projects_page.ts` and `project_page.ts`.

To call, not write again:

- `access/RandomText.kt` `randomText(bytes)` — a secret in base64url. `access/Sha256.kt` `sha256` — its digest.
- `access/EmailAddress.kt` `emailAddressIn`, `LONGEST_ADDRESS` — an address in lower case, or null.
- `http/Names.kt` `isName`, `isUnseen`; `http/Bodies.kt` `bodyOf`, `bodyTooLong`; `json/JsonFields.kt` `textIn`; `http/Refusal.kt` `Refusal`.
- `http/ForwardedAddress.kt` `of` — the network address, believing only named proxies; null where a trusted one names no address.
- `time/ServerClock.kt` `now`, `stored`, `instantIn`, `instantOrNullIn`, `STORAGE_SECONDS`.
- `record/SendLimit.kt` `SendLimit` — counts per sender in memory, bounded at 10,000. It is in `record`, which `access` may not import; its limit and minute are fixed constants, and it counts what is sent, where AC-43 counts only failures and refuses for 15 minutes after the last of them. It is a pattern, and cannot be called as it is.
- `access/PendingSignIns.kt` — a second bounded in-memory holder, already in `access`.
- `checkout/CheckoutStore.kt` — link codes: a one-time secret kept by digest, with an expiry; the nearest thing to a setup link.
- `org.springframework.security.crypto` 7.2.0, already in the lockfile — `BCryptPasswordEncoder` and `Pbkdf2PasswordEncoder` among others. No Bouncy Castle is in the lockfile, nor Password4j.
- Page: `remove_dialog.ts` (confirming), `heading_focus.ts`, `page_help.ts`, `show_more.ts`, `icon.ts`; `NOT_SPACES_ALONE`, `problemText`.

The most similar feature is projects: `project/ProjectRoutes.kt`, `project/ProjectStore.kt`, `projects_page.ts`, `project_page.ts`. A route reads and checks the body and gives a `Refusal`; a store makes each change in one transaction, locking first where it counts against a limit, and adds to the record of use within it.

Tests of this area: `access/AccessTest.kt`, `CompanySignInTest.kt`, `KeysWithoutCompanySignInTest.kt`, `UseRecordTest.kt`, `SessionCookieTest.kt`, `IdleSessionOnARunningServerTest.kt`, `project/ProjectsTest.kt`, `project/MembersProjectsTest.kt`, `install/PageAddressesTest.kt`; on the page `sign_in_page.test.ts`, `app.test.ts`, `clubhouse_api.test.ts`, `projects_page.test.ts`. `testing/ServerTest.kt` holds the base class over a real PostgreSQL, with a clock a test can move.

Searched for and not found in either app: `password` other than the database's and the key field, `account` other than the company's and the menu, `SessionRegistry`, `PasswordEncoder`.

## Constraints

How the files are arranged:

- **(a) Grouping.** The server by part of the product: `access/People.kt`, `project/ProjectStore.kt`. The page in one flat folder: `projects_page.ts`, `sign_in_page.ts`.
- **(b) Tests.** The server mirrors the package under `src/test`: `access/AccessTest.kt` for `access/`, `project/ProjectsTest.kt` for `project/`. The page has them beside the code: `sign_in_page.test.ts`, `projects_page.test.ts`.
- **(c) Names.** Kotlin files in PascalCase after what they hold, with `Routes` and `Store` for those roles: `ProjectRoutes.kt`, `CheckoutStore.kt`. The page in snake case, with `_page` for a page: `run_page.ts`, `runs_page.ts`. Migrations: `V3__stored_bytes.sql`, `V4__people_and_projects.sql`.
- **(d) Shared code.** In `http/`, `json/`, `time/`, `settings/` and `run/`: `http/Refusal.kt`, `time/ServerClock.kt`.
- **(e) Imports.** `project` imports `access`; `record` and `checkout` import both. `access` imports none of `record`, `checkout` or `project`, and the shared folders import none of them. `PackageImportsTest.kt` holds this.

Others:

- `PackageImportsTest` means that whatever limits attempts for `access` cannot come from `record`, and that `access` cannot ask `project` which projects name a person.
- The content security policy lets only the server's own scripts, styles and requests run, with `form-action 'none'`: a form is sent by script.
- An address the browser opens is in the server's log and the browser's history as far as its path and query go; the part after `#` is sent to no server. A setup link's secret is subject to this (AC-53).
- Every change needs the page's token (`csrf`), setting a password included, although nobody is signed in then.
- Attempts at a key go through the same route and the same `AuthenticationManager` as a password would.
- Docker Compose publishes the server to this machine only, so other people reach it through a proxy. Where `CLUBHOUSE_TRUSTED_PROXIES` does not name it, everybody behind it has one network address, as the README says of the limit on records. The limit of AC-44 would then be shared by all of them.
- The container's heap is about 1 GiB and `record` accounts for its use of it. A hash that takes much memory for each attempt would compete with it.
- The server runs as one process: sessions, pending sign-ins and send limits are in its memory, and a restart forgets them.
- MockMvc's `csrf()` changes the token store of a context that also has a real port (an earlier session's note): tests on a real port go over the socket only.
- Repository rules that bear on this: a new dependency needs the owner's agreement; every wait and size has a limit; no secret in a log, a test or a document; no check is switched off.

## Unknowns

- **Which hash and which cost** meets AC-48, 100 milliseconds on the machine the tests run on, without tying up the server when several people sign in at once. It needs research and a measurement. What `BCryptPasswordEncoder` does with a password over 72 bytes (128 characters can be more) was not run; it has to be settled before it is chosen.
- **Which list of common passwords** AC-11 uses, how long it is and under which licence. The repository holds none.
- **Whether AC-22's 50 milliseconds can be held** on a busy CI machine. The middle of 50 attempts at 100 milliseconds or more is some 5 seconds for each of four reasons.
- **How many people the two readers of `way`** (`app.ts` and the pages) would mislead if it stayed `keys`: not decided here, but the wording above has to change in either case.
- **Whether `scope.md` and `security.md`**, approved by the owner, are to be edited in this run or in one of their own. Their text is now out of date by the owner's own later choice.
