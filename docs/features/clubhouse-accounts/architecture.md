# Clubhouse accounts — architecture

In this document `A/` stands for `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/`, and `W/` for `apps/clubhouse-web/src/app/`.

## Approach

A server without company sign-in gains a third thing it takes at `POST /api/session`: an email address with a password, beside the two keys. Accounts live in one new table. What a session holds stays a `Caller`, which now also names the account it belongs to, so projects, runs and checkouts limit a member as they already do. Each account counts how often its sign-ins were ended; a session carries the count it was opened at, and a filter refuses it once the two differ. Every attempt at a password, a key or a setup link passes through one place that limits it and records a refusal. The page gains three pages and a second form.

## Components

Server:

- `apps/clubhouse-api/src/main/resources/db/migration/V5__accounts.sql` — the table `accounts`, and the wider list of kinds in `use_record`. New.
- `A/access/UseRecord.kt` — the new kinds: `account-added`, `account-switched-on`, `account-switched-off`, `setup-link-made`, `password-set`, `password-changed`. Changed.
- `A/access/AttemptLimit.kt` — counts wrong attempts by a name, and refuses once there are too many. New.
- `A/access/PasswordRules.kt` — which rule a new password breaks. New.
- `apps/clubhouse-api/src/main/resources/common-passwords.txt` — the commonly used passwords of 15 characters or more. New.
- `A/access/PasswordHash.kt` — makes and compares the slow hash, a few at a time. New.
- `A/access/Administrators.kt` — the role an email address has. New; the list it reads moves out of `CompanySignIn`.
- `A/access/CompanySignIn.kt` — asks `Administrators`. Changed.
- `A/access/AccountStore.kt` — the accounts in the storage. New.
- `A/access/Caller.kt` — gains the account a session belongs to. Changed: a new value with none as its default, so every existing use holds.
- `A/access/SignInAttempts.kt` — limits an attempt by network address and by email address, and records a refusal. New.
- `A/access/SessionRoutes.kt` — takes a password beside a key. Changed: it takes every body it takes today and answers it the same, but for 429.
- `A/access/AccountStanding.kt` — the filter that ends a session whose account ended its sign-ins. New.
- `A/access/AccountRoutes.kt` — an administrator's addresses for accounts. New.
- `A/access/PasswordRoutes.kt` — opening a setup link, setting a password by it, changing one. New.
- `A/access/AccessRules.kt`, `A/install/PageRoutes.kt` — the new addresses. Changed.

Page:

- `W/clubhouse_api.ts`, `W/addresses.ts` — the calls and the addresses. Changed.
- `W/people_page.ts` — the accounts. New.
- `W/switch_off_dialog.ts` — asks before an account is switched off. New.
- `W/new_password_field.ts` — the field for a new password, with its rules. New.
- `W/set_password_page.ts` — what a setup link opens. New.
- `W/change_password_page.ts` — changes the password of who is signed in. New.
- `W/sign_in_page.ts`, `W/project_rules.ts`, `W/projects_page.ts`, `W/project_page.ts`, `W/app.ts`, `W/routes.ts`, `W/icon.ts` — changed as the plan says.

### The table

`accounts`: `id` (text, random, the key), `email` (unique, lower case, as in `people`), `name` (1 to 100), `is_on`, `password_hash` (null until one is set), `sign_ins_ended` (a whole number from 0), `setup_hash` (unique, null where no link works), `setup_made_at` (null with it), `added_at`, `last_signed_in_at` (null until the first).

### The addresses

| Address                                   | Who                       | Takes                            | Gives                                                                                                     |
| ----------------------------------------- | ------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `POST /api/session`                       | anyone                    | `key`, or `email` and `password` | `role`; 401; 429 with a reason                                                                            |
| `GET /api/session`                        | anyone                    |                                  | as today, and in `caller` a true or false `account`                                                       |
| `GET /api/accounts`                       | administrator             |                                  | `accounts`: `id`, `name`, `email`, `on`, `passwordSet`, `lastSignedInAt`, and `own`, true for the asker's |
| `POST /api/accounts`                      | administrator             | `name`, `email`                  | `id`, `secret`, `expiresAt`; 400; 409                                                                     |
| `POST /api/accounts/{account}/setup-link` | administrator             | nothing                          | `secret`, `expiresAt`; 404; 409 where the account is off                                                  |
| `POST /api/accounts/{account}/off`, `/on` | administrator             | nothing                          | 204; 404; 409 for one's own                                                                               |
| `POST /api/setup-links/opening`           | anyone                    | `secret`                         | `name`, `email`; 404; 429                                                                                 |
| `POST /api/setup-links/password`          | anyone                    | `secret`, `password`             | 204; 400 with the rule; 404; 429                                                                          |
| `POST /api/session/password`              | signed in with an account | `present`, `password`            | 204; 400 with the rule; 403; 429                                                                          |

The page's own: `/people`, `/set-password`, `/change-password`.

## File placement

- `apps/clubhouse-api/src/main/resources/db/migration/V5__accounts.sql` — used by: the storage. Kind: source. Role: a migration. Copies: `V4__people_and_projects.sql`, beside it.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AttemptLimit.kt` — used by: `access` only. Kind: source. Role: something held in memory with a limit. Copies: `record/SendLimit.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PasswordRules.kt` — used by: `access` only. Kind: source. Role: checks a text. Copies: `access/EmailAddress.kt`, beside it.
- `apps/clubhouse-api/src/main/resources/common-passwords.txt` — used by: `access` only. Kind: data the server reads. Role: a list. Copies: `application.yaml`, beside it, the one other file there that is no migration.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PasswordHash.kt` — used by: `access` only. Kind: source. Role: a hash. Copies: `access/Sha256.kt`, beside it.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/Administrators.kt` — used by: `access` only. Kind: source. Role: reads a setting. Copies: `access/AccessKeys.kt`, beside it.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccountStore.kt` — used by: `access` only. Kind: source. Role: a store. Copies: `project/ProjectStore.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignInAttempts.kt` — used by: `access` only. Kind: source. Role: a component holding limits. Copies: `access/PendingSignIns.kt`, beside it.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccountStanding.kt` — used by: `access` only. Kind: source. Role: a filter. Copies: `access/SignInAge.kt`, beside it.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccountRoutes.kt` — used by: the page. Kind: source. Role: routes. Copies: `project/ProjectRoutes.kt`.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/PasswordRoutes.kt` — used by: the page. Kind: source. Role: routes. Copies: `access/SessionRoutes.kt`, beside it.
- `apps/clubhouse-web/src/app/people_page.ts` — used by: `routes.ts`. Kind: source. Role: a page. Copies: `projects_page.ts`, beside it.
- `apps/clubhouse-web/src/app/switch_off_dialog.ts` — used by: `people_page.ts`. Kind: source. Role: a dialog that asks. Copies: `remove_dialog.ts`, beside it.
- `apps/clubhouse-web/src/app/new_password_field.ts` — used by: the two pages for a password. Kind: source. Role: a part of a page. Copies: `show_more.ts`, beside it.
- `apps/clubhouse-web/src/app/set_password_page.ts` — used by: `routes.ts`. Kind: source. Role: a page. Copies: `sign_in_page.ts`, beside it.
- `apps/clubhouse-web/src/app/change_password_page.ts` — used by: `routes.ts`. Kind: source. Role: a page. Copies: `sign_in_page.ts`, beside it.

## Data flow

Every body is read by `bodyOf`, at most 8 KiB (4 KiB at `POST /api/session`), and its texts by `textIn`. Every change needs the page's token.

Signing in:

1. The page asks `GET /api/session`. Where the way is `keys`, it shows the form for an email address and a password, and one for a key beside it.
2. `POST /api/session` arrives. Where company sign-in is set the answer is 401 at once, for a password as for a key.
3. `SignInAttempts` takes the network address from `ForwardedAddress`; where a trusted proxy names none the answer is 400, as for a record. It counts the attempt against that address, and for a password against the email address too, **before** anything is compared. Counting and deciding are one step under the limit's lock, so attempts made at once cannot pass it together. Past 30 or 10 the answer is 429, with the minutes.
4. A text that is no email address is counted by the network address alone and goes on as an address with no account. A password of more than 128 characters is compared as any other; the body's limit bounds its length.
5. `AccountStore` reads the account by its address. `PasswordHash` compares against its hash, or against a made-up one where there is no account, no password, or the account is off. At most half the processors, and at least one, hash at once; an attempt waits up to 5 seconds for a turn, and is then answered 503 and not counted as wrong.
6. Where all is well, one statement that asks again that the account is on, and still holds the hash that was compared, sets `last_signed_in_at` and gives `sign_ins_ended`; the record of use gains its row in the same transaction. No row means the account was changed meanwhile, and the attempt is refused as a wrong one.
7. The attempt is taken back from both counts. `Administrators` gives the role, and `OpenedSessions` opens the session with a `Caller` that names the account and the count.
8. Otherwise the attempt stays counted, a row "sign-in-refused" is added with a fixed phrase and no address, and the answer is 401 without a body, the same for every reason.

Each later request:

9. `SignInAge` ends a session over 8 hours old, as today. `AccountStanding`, after it, reads the account of a `Caller` that names one, by its key, and ends the session where the account is off or its count has moved on. The request goes on as nobody's.
10. `AccessRules` decides by role who may call an address. Whether a member may read one project or checkout stays with `Membership.kt`.

Accounts:

11. `AccountRoutes` checks the name (`isName`, at most 100 characters) and the address (`emailAddressIn`). `AccountStore.add` locks the table against other changes, counts against 1,000, and inserts, so that two administrators cannot pass the limit or add one address twice. The list is at most those 1,000 rows, in one answer.
12. A setup link's secret is 32 random bytes in base64url. Its SHA-256 is kept; the secret is answered once. The page writes the link as the server's address, `/set-password#` and the secret: a browser sends no server what follows `#`.
13. Switching off sets `is_on`, adds one to `sign_ins_ended` and clears the setup link in one statement. Whether the account is the asker's own is decided in the route, by the account the `Caller` names.

Passwords:

14. The page at `/set-password` takes the secret out of the address, and out of the browser's history, and sends it in a body to `/api/setup-links/opening`. An unknown, used, replaced or old one is 404 in the same words, and counted against the network address like a wrong password.
15. `PasswordRules` puts the new password in Unicode's composed form (NFC), counts its code points, and names the first rule broken: its length, the list of common ones (compared in lower case), or being the account's address or name. The answer is 400 with that rule in words.
16. The hash is made before the storage is touched. One conditional statement then sets it where the link still works, clears the link and adds one to `sign_ins_ended`. Of two uses at once, one finds no row and is 404.
17. A change of password first compares the present one, through `SignInAttempts` as in steps 3 to 5; a wrong one is 403. One conditional statement sets the new hash where the old is still there and adds one to the count, and the session at hand is opened anew with that count, so it alone goes on.

## Decisions

- **D-1** Use OPT-1, `Pbkdf2PasswordEncoder` with HMAC-SHA-256 and 600,000 rounds, a salt of 16 bytes, stored behind the name `{pbkdf2-sha256-600000}`. Why: takes 128 characters, adds no dependency, needs no memory. Reversible: yes; the name lets another scheme stand beside it.
- **D-2** Keep accounts in a table of their own, not in `people`. Why: `people` is keyed by the identity provider's own identifier and is documented as holding no password. Reversible: no, once people have accounts.
- **D-3** Keep the one setup link that works in the account's row. Why: a new link replaces the old and switching off clears it, in one statement and with nothing to tidy up. Reversible: yes.
- **D-4** End sign-ins by a count in the account's row, compared on each request. Why: it takes effect with the change itself, needs no second list of sessions, and costs one read by key. Reversible: yes.
- **D-5** Count an attempt before comparing it and take it back where it was right. Why: otherwise a hundred sent at once are all compared before the first is counted. The price: more than 10 right sign-ins for one address, or 30 from one network address, under way in the same instant are told to wait. Reversible: yes.
- **D-6** Hold the counts in memory, at most 10,000 names in each. Why: as the limit on records does; a restart forgets them, which gives a guesser at most ten more tries. Reversible: yes.
- **D-7** Record one row where a limit begins to refuse, naming the limit and the 15 minutes it lasts, and none for each attempt refused in that time. Why: AC-51 is about sign-ins that are refused, which are at most 30 in 15 minutes from one address; attempts held off are without end, and a row for each would let anybody fill the storage. Reversible: yes.
- **D-8** Keep the word `keys` for the way in of a server without company sign-in. Why: the page tells the two kinds of server apart by it, and a server still takes keys. Reversible: yes.
- **D-9** Give the administrators' list to both ways in, unchanged in name and form. Why: one list, and AC-23 asks for it. Reversible: yes.
- **D-10** Bound the hashes under way to half the processors, waiting at most 5 seconds. Why: records go on being checked while people sign in. Reversible: yes.
- **D-11** Take the commonly used passwords from SecLists (MIT), the entries of 15 characters or more in the first million of the ten million, in lower case and once each. Why: some 10,900 entries stand for eleven days of guessing at the rate AC-43 leaves. Reversible: yes.
- **D-12** Carry a setup link's secret after `#` and in bodies only. Why: no server, proxy or log then sees it in an address. Reversible: yes.
- **D-13** Where company sign-in is set, answer every address for accounts, setup links and passwords 404 to whoever may call it, and show no "People". Why: the specification keeps accounts off such a server, so none may be made there that could be used if company sign-in were ever taken away. Reversible: yes.

## Alternatives rejected

- OPT-2, bcrypt: refuses to hash a password over 72 bytes, and AC-9 accepts 128 characters; hashing first is advised against.
- OPT-3, Argon2id with Bouncy Castle: stronger against special hardware, but it needs a new dependency and at least 19 MiB for each attempt out of a heap that records share.
- OPT-4, Argon2id with Password4j: as OPT-3, from a library few use, with no release for over a year.
- `SessionRegistry`: a second list of sessions to keep true, in memory, that would have to be fed by every way of opening one.
- A table of setup links: rows to tidy up, for links that can never be used again.
