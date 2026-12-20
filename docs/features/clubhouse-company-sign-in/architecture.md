# Clubhouse: signing in with a company account — architecture

## Approach

The server keeps the one filter chain it has (`AccessRules`) and gains a second way to open a session: Spring Security's own OpenID Connect login, switched on only where the identity provider's settings are given. Either way the session's principal becomes one thing, a `Caller`, which says the role and, for a person, who they are. Everything after signing in reads the `Caller`: the list of who may call what, and the lookups of `checkout/` and `record/`, which pass a member's email address down to the queries so that the database itself leaves out what is not theirs. Projects are a new folder, `project/`, with its store and its addresses, for administrators only. The page asks one open address which way of signing in the server offers and who is signed in, and gains two pages for projects.

## Components

Server, under `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`:

- `access/Caller.kt` — the principal of a session. New.
- `access/AccessKeys.kt` — `Role` gains the member; the keys may be absent where company sign-in is set. Changed.
- `access/CompanySignIn.kt` — the settings, the registration with the identity provider, what happens on a person's return, and where a refused return is sent. New.
- `access/PendingSignIns.kt` — the sign-ins under way, between sending a person away and their return. New.
- `access/SignInAge.kt` — the filter that ends a session 8 hours after signing in. New.
- `access/People.kt` — the store of people. New.
- `access/UseRecord.kt` — the store of the record of use. New.
- `access/SessionRoutes.kt` — `GET /api/session`; `POST` refused where company sign-in is set. Changed.
- `access/AccessRules.kt` — the new addresses, the login, 403. Changed.
- `project/ProjectStore.kt`, `project/ProjectRoutes.kt` — projects, their repositories and their people. New.
- `checkout/CheckoutStore.kt`, `checkout/CheckoutRoutes.kt`, `record/RecordRoutes.kt` — lookups limited to what the caller sees. Changed.
- `install/PageRoutes.kt` — serves the document at the projects' addresses. Changed.
- `src/main/resources/db/migration/V4__people_and_projects.sql` — five tables. New.
- `src/main/resources/application.yaml`, `compose.yaml`, `README.md`, `build.gradle.kts`, `gradle.lockfile`. Changed.

Page, under `apps/clubhouse-web/src/app/`:

- `clubhouse_api.ts` — the session's call, the projects' calls, 403. Changed.
- `sign_in_page.ts`, `app.ts`, `routes.ts`, `checkouts_page.ts`. Changed.
- `projects_page.ts`, `project_page.ts` — the list of projects, and one project. New.

## File placement

- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Caller.kt` — used by: `access`, `checkout`, `record`, `project`, which may all import `access`. Kind: source. Role: a type of the access rules. Copies: `access/AccessKeys.kt`, where `Role` lives.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt` — used by: `access` only. Kind: source. Role: configuration of signing in. Copies: `access/AccessRules.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PendingSignIns.kt` — used by: `access` only. Kind: source. Role: something held in memory with a limit. Copies: `record/SendLimit.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignInAge.kt` — used by: `access` only. Kind: source. Role: a rule on every request. Copies: `access/AccessRules.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/People.kt` — used by: `access` only. Kind: source. Role: a store. Copies: `checkout/CheckoutStore.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/UseRecord.kt` — used by: `access` and `project`. Kind: source. Role: a store. Copies: `checkout/CheckoutStore.kt`. It sits in `access`, the lowest folder both may import.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Bodies.kt` — used by: `access`, `checkout` and `project`. Kind: source. Role: a helper of the routes of every folder. Copies: `http/Names.kt`. Added while building: the bounded reading of a JSON body, which was private to `checkout/`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ServerAddressText.kt` — used by: `access` and `checkout`. Kind: source. Role: a helper reading one setting. Copies: `http/ForwardedAddress.kt`. Added after the code review (R-5): the server's own address is read and put in its one form here.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/EmailAddress.kt` — used by: `access` and `project`. Kind: source. Role: a helper. Copies: `access/Sha256.kt`. Added after the code review (R-6): the one rule for what an email address is.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/RandomText.kt` — used by: `access`, `checkout` and `project`. Kind: source. Role: a helper. Copies: `access/Sha256.kt`. Added while building: the making of a random id, which was private to `checkout/`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt` — used by: `project` only. Kind: source. Role: a store. Copies: `checkout/CheckoutStore.kt`. The folder is new, one for this part of the product as `checkout/` and `record/` are for theirs.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt` — used by: Spring only. Kind: source. Role: addresses. Copies: `checkout/CheckoutRoutes.kt`.
- `apps/clubhouse-api/src/main/resources/db/migration/V4__people_and_projects.sql` — used by: Flyway. Kind: migration. Copies: `V3__stored_bytes.sql`, beside it.
- `apps/clubhouse-web/src/app/projects_page.ts` — used by: `routes.ts`. Kind: source. Role: a page. Copies: `checkouts_page.ts`.
- `apps/clubhouse-web/src/app/project_page.ts` — used by: `routes.ts`. Kind: source. Role: a page. Copies: `checkout_page.ts`.

## Data flow

Signing in with a company account:

1. The page asks `GET /api/session`, open to everyone, and is told the way of signing in is the company's. It shows the control; using it sends the browser to the server's address that begins a sign-in.
2. The server makes the request to the identity provider, with a state and a nonce, keeps it in `PendingSignIns` under a random handle of 256 bits, and sets that handle in a cookie of its own: `http-only`, `secure`, `same-site: lax`, for the return's address only, for 5 minutes. `PendingSignIns` holds at most 10,000, each for 5 minutes; when full, the oldest goes. Changed after the code review (R-28): the cookie lives an hour while the entry is kept 5 minutes, so that a late return still names its sign-in and is recorded as refused.
3. The identity provider sends the person back. This is where data arrives from outside. Spring Security's client, the one place that checks it, finds the pending request by the cookie's handle (used once), matches the state, exchanges the code with the provider over HTTPS with a 5-second limit on each call, and checks the identity token: its signature against the provider's keys, its issuer, its audience, its expiry and the nonce.
4. `CompanySignIn` then reads from the checked token the subject, the name, the email address and whether it is verified. Each is a text of bounded length: a subject over 255, a name over 200 or an address over 254 characters is refused. An address not marked verified is refused. The address is put in lower case. Changed after the code review (R-29, R-36): nobody is refused for what their name holds; it is kept without control and unseen characters, all but the two joiners, and trimmed. A subject holding such a character is refused.
5. `People` writes or updates the person's row and adds a row to the record of use, in one transaction, keyed on the subject: two returns of one person at once cannot make two rows.
6. The role is decided once, here: an administrator where the address is in the settings' list, otherwise a member. The session id and the page's token are renewed, the session's principal becomes a `Caller` with the time of signing in, and the browser is sent to the page's address.
7. Any refusal in steps 3 to 5 signs nobody in, adds a row to the record of use that says why in a fixed phrase, and sends the browser to the page's address with a mark: `?sign-in=refused` or `?sign-in=no-verified-email`. The page shows the line for the mark.

A request after signing in:

8. `SignInAge` compares the `Caller`'s time of signing in with the server's clock. Past 8 hours it ends the session and answers 401.
9. `AccessRules` decides by role whether the address may be called at all. A caller who is signed in and may not is answered 403 with a `Refusal`, and a row is added to the record of use; a request with no session, or without the page's token, is answered 401 as today. This is the one place that judges whether a role may call an address.
10. For a list or a lookup, the route passes the member's email address to `CheckoutStore`, the one place that judges whether this caller may see this record. The query itself joins the project's repositories and people, so a checkout of no project of theirs is not found, and the route answers as it does for an id that does not exist. `RecordRoutes.open` and `checkAgain` ask this before `RepeatCheck` reads anything. For an administrator or a key no address is passed and nothing is left out. Because the join is read on every request, removing a person or a repository takes effect on the next one. The list stays in pages of `PAGE_SIZE` rows.

Changing a project:

11. `ProjectRoutes` reads a body of at most 8 KiB, checks the name with `isName` (and the 100-character limit for a project, the form and 254-character limit for an address), and refuses with 400 what fails.
12. `ProjectStore` does each change in one transaction that first locks the projects' table against other changes, so that counting against a limit (200 projects, 200 repositories, 500 people) and inserting are one step; the unique names answer 409. The same transaction adds the row to the record of use. The lists it returns are bounded by those limits, so they are read whole.

## Decisions

- **D-1** Use OPT-2, `org.springframework.boot:spring-boot-starter-security-oauth2-client` at the platform's 4.2.0, for the trip to the identity provider and the checks of its token. Why: it is the security framework the server already runs on, and those checks should not be written twice. The owner agreed in chat and approved it as decision d_mxtku4z41c9709. Reversible: no, later features will build on it.
- **D-2** Use OPT-5 for the tests: `oidcLogin()`-style sessions put straight into MockMvc for what happens after signing in, and one small identity provider served in the test by the JDK's HTTP server, signing tokens with the library D-1 brings, for the whole trip. Why: no new test dependency. Reversible: yes.
- **D-3** Keep a sign-in under way in the server's memory, found by a cookie of its own that is `same-site: lax`; leave the session's cookie strict. Why: the browser does not send a strict cookie on the provider's return, and loosening the session's cookie would weaken every later request for the sake of one. Reversible: yes.
- **D-4** One principal, `Caller`, for sessions opened by a key and by a company account. Why: routes and rules then read one type, and a key's session is a `Caller` with a role and no person. Reversible: yes.
- **D-5** Limit lookups in the store's query, by the member's email address, read on every request. Why: the database leaves out what is not theirs, so no route can forget to filter a row it already holds, and AC-22 and AC-23 hold without ending anyone's session. Reversible: yes.
- **D-6** Name a project's people by email address, and keep the table of people separate, written at sign-in. Why: an administrator can add a colleague before their first sign-in, and AC-10 limits what is kept to what the sign-in itself gives. Reversible: yes.
- **D-7** Read the provider's own configuration from its issuer address when the server starts, with a 5-second limit, and refuse to start, naming the setting, where it cannot be read. Why: a server that starts and cannot sign anyone in fails later and less plainly. Reversible: yes.
- **D-8** Tell the page of a refused sign-in by a mark in its address, one of two fixed words. Why: the refusal happens on a navigation, where there is no answer the page's script can read; a fixed word carries nothing of the provider's answer. Reversible: yes.
- **D-9** Remove a repository or a person by `POST …/removal` with the name in the body, as revoking a checkout is `POST …/revocation`. Why: a repository's name may hold a slash, which an address cannot carry safely. Reversible: yes.
- **D-10** "Sign out" ends the Clubhouse session only; the person stays signed in at the identity provider. Why: signing people out of their company account is not Clubhouse's to do, and the spec asks only that the Clubhouse sign-in ends (AC-6). Reversible: yes.
- **D-11** Decide the role once, at signing in. Why: the administrators' list is a setting, read at start; a change to it needs a restart, which ends every session anyway. Reversible: yes.
- **D-12** Add the five tables in one new migration, V4, altering nothing that exists. Why: migrations already run are not edited. Reversible: no: an installation that has run it keeps the tables.
- **D-13** Answer a signed-in caller who is not allowed with 403, keeping 401 for no session and for a missing page token. Why: the spec asks for it, and the page must tell "sign in again" from "you may not". Reversible: yes.

## Alternatives rejected

- OPT-1, the sign-in written by hand: rejected because it means writing and keeping the checks of a signed token ourselves, the code most costly to get wrong.
- OPT-3, pac4j: rejected because it is a second security framework beside the one the server uses.
- OPT-4, oauth2-proxy in front: rejected because every installation would run another program, and the server would have to believe headers that a caller reaching it directly could forge.
- OPT-6, `mock-oauth2-server`: rejected because it is a new test dependency for what a few lines of the JDK's HTTP server can stand in for.
- Loosening the session's cookie to `lax`, in place of D-3: rejected because it weakens every request to save one.
- Filtering rows in the routes after reading them, in place of D-5: rejected because each of five addresses would have to remember to, and a page of 100 could come back nearly empty.
