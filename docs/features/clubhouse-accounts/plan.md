# Clubhouse accounts — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. No conflicts. AC-51 asks that each refused sign-in be recorded, and a guesser held off by AC-43 or AC-44 can be refused without end; the architecture decides how that is written down without filling the storage.
- spec.md against impact.md: every risk has a criterion or a task below. The risk about a server going back to the version before is met by T-31: `install/MigrationStep.kt` refuses a storage with a migration it does not know, so going back needs a backup made before.
- research.md against investigation.md: the recommended hash is in a library the server ships, and the limit on attempts cannot come from `record`, which `access` may not import. No conflicts.
- impact.md names two new tables. One is enough, since an account has at most one setup link that works. The tasks say one.
- Unknowns carried forward: the time 600,000 rounds take on the machines used, measured by the tests of AC-48; whether `scope.md` and `security.md` are the owner's to change: they are changed here (T-32), since the owner's choice made their text untrue, and the owner reads them at the approval to ship.
- plan-audit.md, first audit: F-1 is met by U-14. F-2 is met by T-24 and D-7 of the architecture: the row written where a limit begins names the limit and its 15 minutes. F-3 and F-4 are for the tests. F-5 is met by T-30, which says it beside the limits.
- The code review: R-2, R-3, R-4, R-11, R-14 and R-23 are tests, added or put right in the tests phase; R-10 is a recorded decision, and the README already says it; every other finding has a task below that names it.
- The second code review: R-28, R-31, R-33 and R-34 are tests, added in the tests phase; every other finding of it has a task below that names it.
- The third code review: R-39, R-40 and R-41 are tests, added in the tests phase, for which T-94 gives the queue a class of its own. R-42 is T-95. R-43 is left for the audit, since architecture.md may not be changed now.
- The security review: SEC-1 is met by T-96, T-98 and T-100, and SEC-3 by T-97. SEC-2, SEC-4, SEC-5, SEC-7 and SEC-8 are left for a run of their own, SEC-6 is accepted by the specification, and SEC-9 and SEC-10 lie outside this change. The third code review's R-44 is T-99.
- The review of what followed the security review: R-45 and R-48 are tests, put right and added in the tests phase. R-46 is T-101 and T-102, R-47 is T-103 and T-104, and R-49 is corrected in security.md and review.md when their phases come round again.
- The review of what followed R-45 to R-48: R-50 is older than this change and is left for the run that limits slow bodies, named in security.md as SEC-12. R-51 is T-105, with the test's name put right in the tests phase.
- The scanners' false alarms, SEC-9 and SEC-10: the owner said to mark them. They are T-106 and T-107, with the comment in `flows_trace.test.ts` added in the tests phase.

## Approach

The server's parts that need nothing else come first and can be built at the same time: the storage, the limit on attempts, the passwords, and the list of administrators. The accounts' store stands on them, then the routes, the sessions and the rules of access, which are one unit because they change together. On the page, the client of the server's answers comes first, then the three pages and the wording, at the same time; the frame, which links them, comes last. The page's units need only the shape of the answers, which the architecture fixes, so U-1 to U-4 and U-8 can start together. The documents close the work: the server's in U-7, and those that speak of the page or of the whole in U-14.

## Work units

### U-15 What several packages of the server share

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Names.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/Refusal.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/ForwardedAddress.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/http/LatestEntries.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PendingSignIns.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SendLimit.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectRoutes.kt`
Depends on: none

- [x] T-55 [R-1] [AC-1] Move how a person's name is kept out of `CompanySignIn` (`Names.kt`)
- [x] T-56 [R-5] [AC-1] Say once what a change that may be refused is answered (`Refusal.kt`)
- [x] T-57 [R-5] [AC-43] Add the map that forgets its eldest entry past a number (`LatestEntries.kt`)
- [x] T-58 [R-5] [AC-43] Keep pending sign-ins in it (`PendingSignIns.kt`)
- [x] T-59 [R-5] [AC-44] Keep the senders in it (`SendLimit.kt`)
- [x] T-60 [R-25] [AC-44] Say once that a proxy named no address (`ForwardedAddress.kt`)
- [x] T-61 [R-25] [AC-44] Answer with it (`RecordRoutes.kt`)
- [x] T-62 [R-5] [AC-1] Answer through the shared function (`ProjectRoutes.kt`)

### U-1 Storage

Files: `apps/clubhouse-api/src/main/resources/db/migration/V5__accounts.sql`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/UseRecord.kt`
Depends on: none

- [x] T-1 [AC-1] [AC-5] [AC-48] [AC-49] Add the table `accounts`, one row for each lower-case email address, holding hashes in place of the password and the setup link's secret (`V5__accounts.sql`)
- [x] T-2 [AC-52] Widen the check on `use_record.kind` by the new kinds (`V5__accounts.sql`)
- [x] T-54 [AC-49] Say that the hash of an expired link stays until it is replaced or the account switched off (`V5__accounts.sql`)
- [x] T-3 [AC-52] Add the same kinds to `UseKind` (`UseRecord.kt`)
- [x] T-84 [R-30] [AC-31] Say in the comment that a change of password ends a setup link (`V5__accounts.sql`)
- [x] T-96 [AC-15] [AC-36] Keep who made the setup link of an account, there exactly where the link is (`V5__accounts.sql`)

### U-2 Limit on attempts

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AttemptLimit.kt`
Depends on: U-15

- [x] T-4 [AC-43] [AC-44] Add `AttemptLimit`, which counts an attempt before it is checked, takes it back where it was right, and refuses for 15 minutes from the one that reached the limit (`AttemptLimit.kt`)
- [x] T-5 [AC-45] Give the whole minutes left with each refusal (`AttemptLimit.kt`)
- [x] T-6 [AC-46] Bound what is remembered, forgetting the one not heard of for longest (`AttemptLimit.kt`)
- [x] T-63 [R-5] [R-9] [AC-43] Remember names in the shared map, and forget one left with no attempt (`AttemptLimit.kt`)

### U-3 Passwords

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PasswordRules.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PasswordHash.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Turns.kt`, `apps/clubhouse-api/src/main/resources/common-passwords.txt`
Depends on: none

- [x] T-7 [AC-9] [AC-10] Refuse a new password of fewer than 15 or more than 128 characters, naming the rule (`PasswordRules.kt`)
- [x] T-8 [AC-11] Add the commonly used passwords of 15 characters or more (`common-passwords.txt`)
- [x] T-9 [AC-11] Refuse a new password that is one of them, naming the rule (`PasswordRules.kt`)
- [x] T-10 [AC-12] Refuse a new password that is the account's email address or name, naming the rule (`PasswordRules.kt`)
- [x] T-11 [AC-48] Add `PasswordHash`, which makes and compares the salted hash with Spring's `Pbkdf2PasswordEncoder` (`PasswordHash.kt`)
- [x] T-12 [AC-22] Compare against a made-up hash where there is none, so that every refusal does the same work (`PasswordHash.kt`)
- [x] T-13 [AC-22] Bound the hashes under way at once, with a time limit on waiting for a turn (`PasswordHash.kt`)
- [x] T-85 [R-27] [AC-43] Let at most 50 wait for a turn to hash, and refuse one more at once (`PasswordHash.kt`)
- [x] T-94 [R-39] [R-41] [AC-43] Move the queue for a turn to hash into a class that takes its limits, behaving as before (`Turns.kt`, `PasswordHash.kt`)
- [x] T-97 [AC-21] [AC-22] Make a hash for an empty password too, so that no attempt is cheaper than another (`PasswordHash.kt`)

### U-4 Administrators

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Administrators.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/CompanySignIn.kt`
Depends on: U-15

- [x] T-14 [AC-23] [AC-24] Move the list of administrators' addresses into `Administrators`, which gives the role of an address (`Administrators.kt`, `CompanySignIn.kt`)
- [x] T-64 [R-1] [AC-1] Keep a person's name by the shared function (`CompanySignIn.kt`)

### U-5 Accounts

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccountStore.kt`
Depends on: U-1, U-3

- [x] T-15 [AC-1] [AC-2] [AC-5] [AC-6] Add an account with its first setup link in one transaction, refusing a known address or one past 1,000 (`AccountStore.kt`)
- [x] T-16 [AC-7] List every account (`AccountStore.kt`)
- [x] T-17 [AC-14] [AC-15] [AC-16] [AC-49] Make a setup link that takes the place of the one before, kept as the hash of its secret (`AccountStore.kt`)
- [x] T-18 [AC-8] [AC-14] Find the account of a setup link that can be used (`AccountStore.kt`)
- [x] T-19 [AC-9] [AC-17] [AC-31] [AC-33] Set a password by a setup link or for the person signed in, ending the sign-ins made before in the same statement (`AccountStore.kt`)
- [x] T-20 [AC-35] [AC-36] [AC-37] Switch an account on or off, which ends its sign-ins with its setup link (`AccountStore.kt`)
- [x] T-21 [AC-50] [AC-52] Record each of these, each sign-in among them, in the transaction that makes it (`AccountStore.kt`)
- [x] T-65 [R-7] [AC-31] End an unused setup link when the password is changed (`AccountStore.kt`)
- [x] T-98 [AC-35] [AC-36] When an account is switched off, end the unused setup links its owner made for others (`AccountStore.kt`)
- [x] T-101 [R-46] [AC-35] [AC-41] Ask again under the lock, before an account is added, switched or given a setup link, whether the sign-in of the one who asks is still good, refusing it with 401 where it is not (`AccountStore.kt`)
- [x] T-105 [R-51] [AC-35] Say of the lock that no two changes each wait for the other, since one does wait (`AccountStore.kt`)

### U-6 Signing in, with who may do what

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Caller.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignInAttempts.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccountStanding.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccountRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PasswordRoutes.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`, `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`, `apps/clubhouse-api/src/main/resources/application.yaml`
Depends on: U-2, U-4, U-5, U-15

- [x] T-22 [AC-34] [AC-38] Say in `Caller` which account a session belongs to, if any (`Caller.kt`)
- [x] T-23 [AC-20] [AC-21] [AC-25] [AC-28] [AC-29] Sign in with an email address and a password beside a key (`SessionRoutes.kt`)
- [x] T-24 [AC-43] [AC-44] [AC-45] [AC-46] [AC-47] [AC-51] Pass every attempt at a password, a key or a setup link through one place that limits it, recording a refusal (`SignInAttempts.kt`)
- [x] T-25 [AC-17] [AC-26] [AC-27] [AC-33] [AC-35] End, on its next request, a session whose account ended its sign-ins since (`AccountStanding.kt`)
- [x] T-26 [AC-1] [AC-3] [AC-4] [AC-7] [AC-15] [AC-38] Add the administrators' addresses for accounts (`AccountRoutes.kt`)
- [x] T-27 [AC-8] [AC-9] [AC-13] [AC-14] [AC-31] [AC-32] [AC-34] [AC-53] Add the addresses to open a setup link, set a password by it, or change one (`PasswordRoutes.kt`)
- [x] T-28 [AC-40] [AC-41] Name the new addresses with the roles that may call each (`AccessRules.kt`)
- [x] T-52 [AC-44] Count an IPv6 address by its first 64 bits, all a network gives one customer (`SignInAttempts.kt`)
- [x] T-29 [AC-7] [AC-8] [AC-31] Serve the page's document at the new pages' addresses (`PageRoutes.kt`)
- [x] T-53 [AC-23] Say that the list of administrators is read for accounts too (`application.yaml`)
- [x] T-66 [R-1] [R-5] [AC-1] Keep an account's name by the shared function, and answer through the shared one (`AccountRoutes.kt`)
- [x] T-67 [R-6] [AC-31] Treat a request as nobody's where its account's sign-ins ended, without ending the session (`AccountStanding.kt`)
- [x] T-68 [R-25] [AC-44] Answer with the shared refusal (`SignInAttempts.kt`)
- [x] T-86 [R-29] [AC-26] End the session of a sign-out also where its sign-in was ended (`AccountStanding.kt`)
- [x] T-87 [R-29] [AC-26] [AC-31] Renew after a change of password only a session that is still there (`PasswordRoutes.kt`)
- [x] T-102 [R-46] [AC-35] Give the store the caller for each change to an account (`AccountRoutes.kt`)

### U-7 Documents

Files: `apps/clubhouse-api/README.md`, `docs/products/clubhouse-control-plane/security.md`, `docs/products/clubhouse-control-plane/scope.md`
Depends on: U-6

- [x] T-30 [AC-18] [AC-23] [AC-28] [AC-43] [AC-44] [AC-50] [AC-51] [AC-52] Describe accounts, the limits with the proxy they depend on, what is recorded (`README.md`)
- [x] T-31 [AC-48] Say that going back to the version before needs a backup made before (`README.md`)
- [x] T-32 [AC-48] State the owner's choice of the product's own accounts where the text says it keeps no passwords (`security.md`, `scope.md`)
- [x] T-69 [R-7] [R-8] [R-9] [AC-43] Say that a change of password ends a setup link, what unsetting company sign-in brings back, and what many networks can do (`README.md`)
- [x] T-88 [R-27] [AC-43] Say how many wait for a turn, and what is answered beyond that (`apps/clubhouse-api/README.md`)
- [x] T-100 [AC-15] [AC-35] Say what switching off an administrator ends, that an unused link for an administrator is a way in, and that changing a password too waits for a turn (`README.md`)
- [x] T-103 [R-47] [AC-36] Name who made a setup link among what is kept, and the switching off of its maker among what ends it (`README.md`)

### U-16 What several pages share

Files: `apps/clubhouse-web/src/app/email_address.ts`, `apps/clubhouse-web/src/app/invalid_field.ts`
Depends on: none

- [x] T-70 [R-15] [AC-4] Hold the rule for an email address, its limit and its words (`email_address.ts`)
- [x] T-71 [R-16] [AC-3] Mark a Material field as invalid (`invalid_field.ts`)

### U-8 The page's client of the server

Files: `apps/clubhouse-web/src/app/clubhouse_api.ts`, `apps/clubhouse-web/src/app/addresses.ts`
Depends on: none

- [x] T-33 [AC-20] [AC-31] Add the calls for signing in with a password, the accounts, setup links, passwords, each answer checked (`clubhouse_api.ts`)
- [x] T-34 [AC-13] [AC-45] Show the server's own reason for a 429 where it gives one (`clubhouse_api.ts`)
- [x] T-35 [AC-42] Say of each area which roles see it, with the new area "People" for administrators (`addresses.ts`)
- [x] T-36 [AC-8] [AC-31] Add the addresses of the pages that set or change a password (`addresses.ts`)
- [x] T-72 [R-21] [AC-10] Say the rule of length where a password is too long to be sent (`clubhouse_api.ts`)

### U-9 The People page

Files: `apps/clubhouse-web/src/app/people_page.ts`, `apps/clubhouse-web/src/app/switch_off_dialog.ts`
Depends on: U-8, U-16

- [x] T-37 [AC-1] [AC-3] [AC-4] [AC-7] List the accounts with a form that adds one, each refusal beside its field (`people_page.ts`)
- [x] T-38 [AC-2] [AC-15] [AC-53] Show a new setup link once, with its secret in the part of the address no server is sent (`people_page.ts`)
- [x] T-39 [AC-39] Ask, naming the person, before an account is switched off (`switch_off_dialog.ts`)
- [x] T-40 [AC-35] [AC-37] Offer switching an account off, or on again (`people_page.ts`)
- [x] T-73 [R-12] [AC-7] Load the list again after a change made while it loads (`people_page.ts`)
- [x] T-74 [R-15] [R-16] [AC-4] [AC-5] Use the shared rule and mark, and show an address already taken at its field (`people_page.ts`)
- [x] T-75 [R-17] [R-18] [AC-7] Load the list again after a 404 or 409, moving the focus once for each change (`people_page.ts`)
- [x] T-76 [R-22] [AC-2] Announce each copy (`people_page.ts`)
- [x] T-83 [R-26] [AC-4] Take the address in a text field with the keyboard for addresses (`apps/clubhouse-web/src/app/people_page.ts`)
- [x] T-89 [R-32] [AC-7] [AC-35] Move a lost focus to the button left in the account's row, or to the heading (`people_page.ts`)
- [x] T-90 [R-35] [AC-7] Tell a list that failed to load behind the dialog anew once the dialog has closed (`people_page.ts`)
- [x] T-95 [R-42] [AC-35] Move a lost focus also once the dialog has closed over a row that is still there (`people_page.ts`)
- [x] T-99 [R-44] [AC-39] Give the focus back to the button that was pressed where it is still there, also in a browser that does not focus a clicked button (`people_page.ts`)
- [x] T-104 [R-47] [AC-39] Say in the dialog that the unused links its owner made for others end too (`switch_off_dialog.ts`)

### U-10 The pages for a password

Files: `apps/clubhouse-web/src/app/new_password_field.ts`, `apps/clubhouse-web/src/app/set_password_page.ts`, `apps/clubhouse-web/src/app/change_password_page.ts`
Depends on: U-8, U-16

- [x] T-41 [AC-10] [AC-13] Add the field for a new password, which states the rules beforehand with any refusal beside itself (`new_password_field.ts`)
- [x] T-42 [AC-8] [AC-9] [AC-14] Add the page a setup link opens (`set_password_page.ts`)
- [x] T-43 [AC-31] [AC-32] Add the page that changes a password (`change_password_page.ts`)
- [x] T-77 [R-16] [AC-10] Use the shared mark (`new_password_field.ts`)
- [x] T-78 [R-19] [R-20] [AC-14] Offer to try again only where it can help, and tell somebody signed in to sign out first (`set_password_page.ts`)
- [x] T-79 [R-24] [AC-32] Show a wrong present password at its field (`change_password_page.ts`)
- [x] T-91 [R-36] [AC-32] Say the rule of length at the present password where that one is too long (`change_password_page.ts`)

### U-11 The sign-in page

Files: `apps/clubhouse-web/src/app/sign_in_page.ts`
Depends on: U-8

- [x] T-44 [AC-18] [AC-19] [AC-21] [AC-30] [AC-45] Show the form for an email address with a password, signing in by key beside it, where company sign-in is not set (`sign_in_page.ts`)

### U-12 What the project pages say of who sees what

Files: `apps/clubhouse-web/src/app/project_rules.ts`, `apps/clubhouse-web/src/app/projects_page.ts`, `apps/clubhouse-web/src/app/project_page.ts`
Depends on: U-8, U-16

- [x] T-45 [AC-25] Say, on a server that takes keys, that the keys see everything while projects limit people with accounts (`project_rules.ts`, `projects_page.ts`, `project_page.ts`)
- [x] T-80 [R-13] [AC-23] [AC-25] Name administrators among those who see every checkout (`project_rules.ts`)
- [x] T-81 [R-15] [R-26] [AC-4] Use the shared rule, in a field that takes an address as it is typed (`project_page.ts`)
- [x] T-92 [R-37] [AC-4] Switch capitals and spell checking off in the text field (`project_page.ts`)

### U-13 The frame

Files: `apps/clubhouse-web/src/app/app.ts`, `apps/clubhouse-web/src/app/routes.ts`, `apps/clubhouse-web/src/app/icon.ts`
Depends on: U-9, U-10

- [x] T-46 [AC-7] [AC-8] [AC-31] Route the three new pages (`routes.ts`)
- [x] T-47 [AC-42] Show "People" in the navigation to administrators alone, with its icon (`app.ts`, `icon.ts`)
- [x] T-48 [AC-20] [AC-31] Offer "Change password" in the account menu to a person signed in with an account (`app.ts`)

### U-14 What the other documents say of signing in

Files: `apps/clubhouse-web/README.md`, `docs/ARCHITECTURE.md`, `docs/GUIDE.md`
Depends on: U-7, U-11, U-12, U-13

- [x] T-49 [AC-18] [AC-19] [AC-42] Describe the new pages, the two ways to sign in where company sign-in is not set, and who sees "People" (`apps/clubhouse-web/README.md`)
- [x] T-50 [AC-23] [AC-24] [AC-25] Say that people can sign in with an account of the server's own, and what such a person sees (`docs/ARCHITECTURE.md`)
- [x] T-51 [AC-18] [AC-25] [AC-28] Say the same where the guide names the ways to sign in and how far they are tried (`docs/GUIDE.md`)
- [x] T-82 [R-13] [AC-23] Say the same of who sees what (`apps/clubhouse-web/README.md`)
- [x] T-93 [R-38] [AC-4] Name the rule for an address and the mark of a field among the files to reuse (`apps/clubhouse-web/README.md`)

### U-17 Scanner findings that are false alarms

Files: `.gitleaksignore`, `packages/core/src/standards/backstop.ts`
Depends on: none

- [x] T-106 [SEC-10] [AC-53] Name the eight findings of made-up keys, their built copies and the hashes of a test cache as passed over, each with its reason (`.gitleaksignore`)
- [x] T-107 [SEC-9] [AC-53] Put the comment that marks the pattern made of a rule pack's signals on the line before the match (`packages/core/src/standards/backstop.ts`)
