# Clubhouse: signing in with a company account — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. Signing in (AC-1 to AC-12) is `access/` and the page's sign-in; projects (AC-13 to AC-25) are a new `project/` folder and two new pages; seeing (AC-26 to AC-33) is the lookups of `checkout/` and `record/`; the record of use (AC-34 to AC-37) is new, in `access/`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion and a test the impact analysis names. The risk that the strict session cookie is not sent on the return from the identity provider has no criterion of its own; it is what AC-3 needs to hold in a browser, and T-9 is the task for it. No conflicts.
- research.md against investigation.md: OPT-2, Spring Security's own client, fits a server already built on its filter chain; the owner agreed to the dependency in chat on 2026-12-18. OPT-5 fits the tests, which already call the server through MockMvc. No conflicts.
- Unknowns carried forward: where Spring's client keeps a request's state, and whether it survives the strict cookie (T-9 gives it a place of its own, so the answer does not matter); the servlet container's idle time (T-11 sets a fixed age whatever it is); which providers the owner's organisation uses (any that speaks OpenID Connect and says whether an email address is verified).
- The documents use the same names: "company sign-in is set", "member", "administrator", "own projects", "the record of use".
- Found while building, and added on a return to the tests phase: U-4 needs the reading of a bounded JSON body and the making of a random id, which existed only as private code in `checkout/` and again in `access/`; T-50 and T-51 give each one home that all three folders may import. The page's README, which no unit owned, says things the feature makes untrue; T-52 corrects it.
- A signed-in caller who is not allowed is answered 401 today and 403 after T-12. Existing tests that expect 401 for a reader on an administrator's address are corrected in the tests phase; that is the spec's change, not a weakened test.
- From the code review (review.md), on a return to the tests phase. R-1 to R-8 and R-10 to R-15 need code or a document changed and have tasks T-53 to T-68. R-9 and R-16 are tests that were missing or weak: they are added or corrected in the tests phase and listed in tests.md, and need no task. Of the Minor ones, R-17, R-18, R-21, R-22, R-23, R-24 and R-25 are done in tasks T-59, T-61, T-63 and T-69; R-19 and R-20 are said in the server's README (T-62) and left otherwise for the owner; R-26 is a difference between architecture.md and the code that the audit records, the behaviour being as specified; R-27 is the list of libraries the dependency brings, which the security phase reads.
- From the second code review. R-28, R-29, R-33, R-36, R-37, R-38, R-41, R-42, R-43 and R-46 have tasks T-70 to T-77. R-30, R-31, R-32, R-34, R-35, R-39 and R-40 are tests that were missing, weak or left over: they are added or corrected in the tests phase and need no task. R-44, R-45 and R-47 are left as the review says: R-44 is weighed in the security phase, R-45 costs one small request and each form fits its page, and R-47 drops a fragment the page does not use.
- Found while building the second review's fixes, and added on a third return to the tests phase: cleaning a name (R-29) needs the list of kinds of unseen character that `http/Names.kt` keeps to itself, a file no unit owned; U-3 takes it and T-78 gives the list one definition. No test changes.
- From the third code review. R-48, R-51, R-52 and R-56 have tasks T-79 to T-81. R-49, R-50, R-53, R-54, R-55 and R-57 are tests that were missing, weak or repeated: they are added or corrected in the tests phase and need no task. R-58 is left: the three types are those of the service's public members.
- From the fourth code review. R-59 has task T-82. R-60 is a test that was missing: it is added in the tests phase and needs no task. R-61 is left as the review says.

## Approach

The server first, from the bottom: the dependency and the storage (U-1, U-2), which nothing else can start without; then who a caller is and how they sign in (U-3), on which the projects (U-4) and the limited lookups (U-5, then U-6) rest. The page follows its client (U-8, then U-9). What a person installing it reads and sets (U-7) and the repository's documents (U-10) come last.

U-1 and U-2 can be built at the same time. After U-3: U-4, U-5, U-7 and U-8 at the same time; then U-6 and U-9; U-10 at any time.

## Work units

### U-1 The server's dependencies

Files: `apps/clubhouse-api/build.gradle.kts`, `apps/clubhouse-api/gradle.lockfile`
Depends on: none

- [x] T-1 [AC-2] [AC-3] Add `org.springframework.boot:spring-boot-starter-security-oauth2-client`, at the version the Spring Boot platform fixes, to the server's dependencies (`apps/clubhouse-api/build.gradle.kts`)
- [x] T-2 [AC-2] [AC-3] Write the lockfile again the way the README's "Changing a dependency" says, so that it names what T-1 brought (`apps/clubhouse-api/gradle.lockfile`)

### U-2 Storage

Files: `apps/clubhouse-api/src/main/resources/db/migration/V4__people_and_projects.sql`
Depends on: none

- [x] T-3 [AC-10] Add a table of people: the identity provider's identifier, unique; the email address, in lower case; the name; the first and the latest sign-in (`apps/clubhouse-api/src/main/resources/db/migration/V4__people_and_projects.sql`)
- [x] T-4 [AC-13] [AC-15] Add a table of projects with a unique name of 1 to 100 characters (`apps/clubhouse-api/src/main/resources/db/migration/V4__people_and_projects.sql`)
- [x] T-5 [AC-17] [AC-18] Add a table of a project's repositories in which a repository's name is unique across projects (`apps/clubhouse-api/src/main/resources/db/migration/V4__people_and_projects.sql`)
- [x] T-6 [AC-20] Add a table of a project's people by email address in lower case, unique within a project (`apps/clubhouse-api/src/main/resources/db/migration/V4__people_and_projects.sql`)
- [x] T-7 [AC-34] [AC-35] [AC-36] [AC-37] Add a table for the record of use: when, who where known, what kind, and a short text of what; rows are only ever added (`apps/clubhouse-api/src/main/resources/db/migration/V4__people_and_projects.sql`)

### U-3 Who a caller is

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessKeys.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Caller.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PendingSignIns.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignInAge.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/People.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/UseRecord.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/RandomText.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Bodies.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Names.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ServerAddressText.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/EmailAddress.kt`, `apps/clubhouse-api/src/main/resources/application.yaml`
Depends on: U-1, U-2

- [x] T-8 [AC-12] Add `Caller`, the principal of every session: a role, the time of signing in, and for a person their email address and name; add the role of a member to `Role` (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Caller.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessKeys.kt`)
- [x] T-9 [AC-3] [AC-4] Keep each sign-in under way in the server's memory for 5 minutes, at most 10,000 of them, found again by a cookie of its own that the browser sends on the identity provider's return, so that the return is tied to the request that began it without the session's strict cookie (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PendingSignIns.kt`)
- [x] T-10 [AC-2] [AC-9] Read the identity provider's issuer address, client id and client secret and the administrators' email addresses with `setting`, `settingOrNull` and `secretOrNull`; company sign-in is set when the first three are all given, and the server refuses to start, naming the missing one, when they are given in part (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`, `apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-11 [AC-7] Refuse with 401, ending the session, a request whose `Caller` signed in more than 8 hours ago by the server's clock (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignInAge.kt`)
- [x] T-12 [AC-24] [AC-25] [AC-32] [AC-37] Answer a signed-in caller who is not allowed with 403 and a `Refusal`, recording it, keeping 401 for a request without the page's token (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`)
- [x] T-13 [AC-10] [AC-34] Add `People`, which on a sign-in writes or updates the person's row and the record of use in one transaction (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/People.kt`)
- [x] T-14 [AC-34] [AC-35] [AC-36] [AC-37] Add `UseRecord`, which adds one row of a fixed kind with a text of at most 500 characters (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/UseRecord.kt`)
- [x] T-15 [AC-2] [AC-3] [AC-11] [AC-12] Where company sign-in is set, send a person to the identity provider and on their return make the session's principal a `Caller`, an administrator where their verified email address is in the list compared without regard to case, renewing the session id and the page's token as `SessionRoutes.signIn` does (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`)
- [x] T-16 [AC-4] [AC-35] Send a return that cannot be checked back to the page's address with a mark saying the sign-in could not be completed, signing nobody in, with a row in the record of use that holds nothing of the answer (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)
- [x] T-17 [AC-5] [AC-35] Refuse an answer whose email address is missing or not marked verified, the same way, with its own mark (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)
- [x] T-18 [AC-8] [AC-9] Let `AccessKeys` start without keys where company sign-in is set, and refuse `POST /api/session` there with 401 (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessKeys.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`)
- [x] T-19 [AC-1] [AC-3] Answer `GET /api/session`, open to everyone, with the way of signing in the server offers and, for a signed-in caller, their role and name (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`)
- [x] T-20 [AC-6] Keep `DELETE /api/session` ending the session for a `Caller` of any role (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`)
- [x] T-21 [AC-33] Name the projects' addresses and the pages' new addresses in the list of who may call what, administrators only for the projects' (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`)
- [x] T-50 [AC-13] Move the reading of a request's JSON body of at most 8 KiB to `http/`, and the making of a random text to `access/`, where `access`, `checkout` and `project` can each call the one definition; have `SessionRoutes` and `PendingSignIns` call them (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Bodies.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/RandomText.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PendingSignIns.kt`)
- [x] T-53 [R-1] [R-2] Record a refused return only where its cookie names a sign-in this server began, whether still kept or past its 5 minutes, once for each; record nothing for a return without its parameters or without such a cookie (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PendingSignIns.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)
- [x] T-54 [R-3] Refuse to start, naming the setting and HTTPS, where the issuer's address begins with http and its host is not this machine (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)
- [x] T-55 [R-4] Refuse to make a `Caller` who is a member without an email address (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Caller.kt`)
- [x] T-56 [R-5] Put the reading of the server's own address, checked and in its one form, in `http/`, and build the address the identity provider returns to from it (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ServerAddressText.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)
- [x] T-57 [R-6] Add `emailAddressIn`, which gives an address in lower case or nothing (text, one @, text, no space or unseen character, at most 254 characters), and use it for the token's address and the administrators' list; refuse a return whose name holds a control character (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/EmailAddress.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)
- [x] T-58 [R-7] Set the session's idle limit to the 8 hours a sign-in lasts (`apps/clubhouse-api/src/main/resources/application.yaml`)
- [x] T-59 [R-18] [R-21] Give the refusal of a body that is too long one definition beside `bodyOf`, used by `SessionRoutes`; say "are not given" where more than one setting is missing (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Bodies.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)
- [x] T-70 [R-28] Let the cookie that names a sign-in under way live an hour, past the 5 minutes its entry is kept, so that a late return still names the sign-in it answers (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PendingSignIns.kt`)
- [x] T-71 [R-29] [R-36] Never refuse a sign-in for the person's name: keep it with control and unseen characters removed, all but the two joiners that names are written with, and its ends trimmed; refuse a subject that holds a control character (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)
- [x] T-72 [R-37] [R-38] Hold the addresses the provider's configuration gives for tokens and keys to the issuer's rule; say in the refusal of the server's own address that http:// is taken too (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ServerAddressText.kt`)
- [x] T-78 [R-29] Give the kinds of character a reader does not see one definition, `isUnseen` beside `isName`, and clean a person's name with it (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Names.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)
- [x] T-79 [R-48] [R-52] Keep a joiner in a name only between two kept characters, so that a name of joiners alone is empty; word the refusal of a provider's address to cover one that names no host (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`)

### U-4 Projects

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt`
Depends on: U-2, U-3

- [x] T-22 [AC-13] [AC-14] [AC-15] [AC-16] Add `POST /api/projects`: a name of 1 to 100 characters that `isName` takes, refused with 400 otherwise, with 409 where the name is taken or 200 projects exist, the count and the insert being one step (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`)
- [x] T-23 [AC-13] Add `GET /api/projects`, every project with how many repositories and people it has, and `GET /api/projects/{project}`, one project with both lists (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`)
- [x] T-24 [AC-17] [AC-18] [AC-19] Add `POST /api/projects/{project}/repositories`: a name `isName` takes, 400 otherwise or where the project lists 200, 409 where a project already lists it (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`)
- [x] T-25 [AC-20] [AC-21] Add `POST /api/projects/{project}/people`: an email address of at most 254 characters, kept in lower case, 400 where it is not one or the project names 500 (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`)
- [x] T-26 [AC-22] Add `POST /api/projects/{project}/repositories/removal` (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`)
- [x] T-27 [AC-23] Add `POST /api/projects/{project}/people/removal` (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`)
- [x] T-28 [AC-36] Write each change of a project with its row in the record of use, in one transaction (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`)
- [x] T-60 [R-6] Check a person's address with `emailAddressIn` in place of the routes' own rule (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt`)

### U-5 The checkouts a caller sees

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`
Depends on: U-3

- [x] T-29 [AC-26] [AC-31] Give `CheckoutStore.list` and `find` the member's email address they are seen by, limiting both in the query itself to repositories of that person's projects; none given sees all (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`)
- [x] T-30 [AC-26] [AC-27] [AC-31] Have `CheckoutRoutes.list` take the `Caller`, pass a member's address on, and say in its answer how many projects a member is in (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`)
- [x] T-51 [AC-13] Have `CheckoutRoutes` and `CheckoutStore` call the shared body reading and random text in place of their own (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`)
- [x] T-61 [R-5] [R-17] [R-18] Have `ServerAddress` take its text from the one reading in `http/`; use the shared refusal of a body that is too long; remove the unused import and the stray blank lines (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`)

### U-6 The runs a caller sees

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`
Depends on: U-5

- [x] T-31 [AC-28] Have `RecordRoutes.list` find the checkout as the caller sees it, answering `NO_SUCH_CHECKOUT` otherwise (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-32 [AC-29] Have `RecordRoutes.open` answer `NO_SUCH_RUN` where the caller does not see the checkout, before any record is read (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)
- [x] T-33 [AC-30] Have `RecordRoutes.checkAgain` do the same, before anything is checked (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`)

### U-7 Installing it

Files: `apps/clubhouse-api/compose.yaml`, `apps/clubhouse-api/README.md`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`
Depends on: U-3

- [x] T-34 [AC-8] [AC-9] Pass the identity provider's settings and the administrators' list through `compose.yaml`, leaving it to the server to refuse a start with neither keys nor company sign-in (`apps/clubhouse-api/compose.yaml`)
- [x] T-35 [AC-10] Say in the README how company sign-in is set, the return address to give the identity provider, what is kept about a person and in the record of use, and that nothing trims either (`apps/clubhouse-api/README.md`)
- [x] T-36 [AC-13] Serve the page's document at the projects' addresses (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`)
- [x] T-62 [R-7] [R-8] [R-19] [R-20] Say in the README what is true: the session's limits, which sign-ins and refusals are recorded, that an issuer needs HTTPS, that only RS256 tokens are taken, and that a server with company sign-in and no administrator shows nobody anything (`apps/clubhouse-api/README.md`)
- [x] T-73 [R-28] Say in the README that a sign-in pushed out by the limit of those under way is not recorded (`apps/clubhouse-api/README.md`)
- [x] T-80 [R-51] Say in the README that a late return goes unrecorded once the browser has dropped the cookie, after an hour, and that the provider's own addresses are held to the issuer's rule (`apps/clubhouse-api/README.md`)

### U-8 The page's client

Files: `apps/clubhouse-web/src/app/clubhouse_api.ts`
Depends on: U-3

- [x] T-37 [AC-1] [AC-3] Add the call for `GET /api/session` with its zod shape, the member's role, and a signal of who is signed in (`apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-38 [AC-13] [AC-17] [AC-20] [AC-22] [AC-23] Add the calls for the projects' addresses with their zod shapes (`apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-39 [AC-27] Add the count of a member's projects to the shape of the list of checkouts (`apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-40 [AC-32] Keep a caller signed in on a 403, giving the page the server's reason to show (`apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-63 [R-12] [R-13] [R-24] Keep the way of signing in beside the caller, count a caller the session names as signed in, and let the session be asked again; use `Way` in `Session` and keep a key's roles to two (`apps/clubhouse-web/src/app/clubhouse_api.ts`)
- [x] T-74 [R-43] Stop exporting `Role`, which no other file uses (`apps/clubhouse-web/src/app/clubhouse_api.ts`)

### U-9 The page

Files: `apps/clubhouse-web/src/app/sign_in_page.ts`, `apps/clubhouse-web/src/app/app.ts`, `apps/clubhouse-web/src/app/routes.ts`, `apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/app/checkouts_page.ts`, `apps/clubhouse-web/README.md`, `apps/clubhouse-web/src/styles.scss`
Depends on: U-8

- [x] T-41 [AC-1] [AC-2] Show on the sign-in page, where company sign-in is set, the control "Sign in with your company account", which sends the browser to the server's address that begins it, in place of the key form (`apps/clubhouse-web/src/app/sign_in_page.ts`)
- [x] T-42 [AC-4] [AC-5] Show the line for a sign-in that could not be completed, or for an account with no verified email address, by the mark in the page's address (`apps/clubhouse-web/src/app/sign_in_page.ts`)
- [x] T-43 [AC-3] Show the signed-in person's name beside "Sign out" (`apps/clubhouse-web/src/app/app.ts`)
- [x] T-44 [AC-13] [AC-14] [AC-15] [AC-16] Add the projects page, for an administrator: the list, and a form that makes a project and shows a refusal (`apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/routes.ts`, `apps/clubhouse-web/src/app/app.ts`)
- [x] T-45 [AC-17] [AC-18] [AC-19] [AC-22] Add a project's page with its repositories: a form to add one, a control to remove each (`apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/app/routes.ts`)
- [x] T-46 [AC-20] [AC-21] [AC-23] Add to a project's page its people: a form to add one by email address, a control to remove each (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-47 [AC-27] Show a member who is in no project the line saying so and that an administrator can add them (`apps/clubhouse-web/src/app/checkouts_page.ts`)
- [x] T-52 [AC-13] Bring the page's README up to date: six pages, the two ways of signing in, the projects pages, where styles live (`apps/clubhouse-web/README.md`)
- [x] T-64 [R-10] Word the warning of a page opened without HTTPS for both ways of signing in (`apps/clubhouse-web/src/app/sign_in_page.ts`)
- [x] T-65 [R-11] Keep the line saying a change was made where the loading after it fails (`apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/app/projects_page.ts`)
- [x] T-66 [R-12] Show the name and Sign out for a caller the session names, and ask the session again after it failed (`apps/clubhouse-web/src/app/app.ts`)
- [x] T-67 [R-13] Say on both projects pages, on a server that takes keys, that projects limit what people see once company sign-in is set (`apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-68 [R-14] [R-15] Move the two components' styles into the one style sheet, sharing its rules, and correct the README: where styles live, and where a person lands after company sign-in (`apps/clubhouse-web/src/app/app.ts`, `apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/styles.scss`, `apps/clubhouse-web/README.md`)
- [x] T-69 [R-22] [R-23] [R-25] Show "Project" alone until its name is known; remove the mark of a refused sign-in from the address once read; refuse a name of spaces alone in the forms (`apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/app/sign_in_page.ts`, `apps/clubhouse-web/src/app/projects_page.ts`)
- [x] T-75 [R-33] Say neither the sentences about what members see nor the note about keys while the way of signing in is not known (`apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-76 [R-41] [R-42] Do not ask the session again after an answer that says to wait or is of the wrong shape; name the header's own "somebody is known" apart from the client's `signedIn` (`apps/clubhouse-web/src/app/app.ts`)
- [x] T-77 [R-46] Move focus to the page's heading where a removal was made and the loading after it failed (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-81 [R-56] Mark any change made since the project was loaded, an addition too, and write the effect that moves focus after a failed loading as its rule reads (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-82 [R-59] Set the mark of a change outright and then ask for the loading, so that a second change during a loading does not clear it (`apps/clubhouse-web/src/app/project_page.ts`)

### U-10 What the repository says is built

Files: `docs/GUIDE.md`, `docs/ARCHITECTURE.md`
Depends on: none

- [x] T-48 [AC-1] Say in the guide that a Clubhouse server can take company sign-in, and that a person then sees their own projects' work (`docs/GUIDE.md`)
- [x] T-49 [AC-26] Bring the architecture's account of the Clubhouse server up to date: who a caller is, projects, and the record of use (`docs/ARCHITECTURE.md`)
