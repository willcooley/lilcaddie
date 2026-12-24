# Clubhouse: a checkout's record reaches the organisation's server — architecture

## Approach

lilcaddie gains one folder, `forward`, that makes a record from a run at the
level the repository's owner chose, seals it with the checkout's key and sends
it. It is handed to the engine as `notify` is, so a run's end is committed
first and a failure to send is only a warning. The server is one Spring Boot
application that keeps what arrived byte for byte, says of it what it could
check, and serves an Angular page. The two sides share no code. They share a
file of examples that lilcaddie generates, and both suites must agree with it.

## Components

- `packages/core/src/forward`: choosing, reducing, sealing, sending. New.
- `packages/core/src/engine`: queues a record in the transaction that ends a run, then calls the sender. Changed.
- `packages/core/src/engine/origin.ts`, `bundle.ts`: callers name what is sealed; a run of more than 20,000 events is refused where it was cut in silence. Every existing caller gets what it gets today for a run within the limit. Changed.
- `packages/core/src/store`: the tables `clubhouse_link` and `record_deliveries`. The `events` table is untouched. Changed.
- `packages/viewer/src/act.ts`: sends after it aborts a run. Changed.
- `packages/core/src/project`: reads `.lilcaddie/clubhouse.json`, counts it among the files a person agrees to. Changed.
- `apps/cli/src/commands/clubhouse.ts`: `clubhouse link`, `level`, `send` (a person's), `preview`, `sent` (anyone's). New.
- `packages/testing/records`: the examples. New.
- `apps/clubhouse-api`, in four folders by part of the product: `record` (checking, keeping), `checkout` (linking, revoking), `access` (keys, rules), `install` (migrations, serving the page). New.
- `apps/clubhouse-web`: four pages: sign in, checkouts, one checkout, one run. New.

The record, `lilcaddie.record/1`, holds: its format; its level; the run's id,
loop, loop hash, state, start and end; its events; `withheld`, the stretches of
ledger numbers it leaves out between its first event and its last; and the
seal, over a message typed `lilcaddie.record`. The ledger's head is not in it,
because it moves when sending is recorded: a record depends on its run's own
events only, so building it twice gives the same bytes. At `full` an event is
as the ledger has it, and the goal is there. At `results` the goal is left out
and an event has its number, run id, kind, actor, time, the two ledger hashes, only the
fields `kept_fields.ts` names by their full path, and `kept`, the SHA-256 of
the canonical form of all that. So a changed event is named at either level,
unless whoever changed it made the fingerprints again: the ledger's chain from
there on at `full`, or that one `kept` at `results`. The seal then fails.

The record travels as its canonical JSON. Its own fields are exact, and a new
one needs `lilcaddie.record/2`. The kinds of event and the fields inside a
payload are not part of the format: the server accepts ones it does not know,
so a newer lilcaddie is not refused. Which fields `results` keeps is decided at
the checkout and may change with any release.

The server's addresses, all under `/api`:

| Address                                                                        | Who                                      | What                          |
| ------------------------------------------------------------------------------ | ---------------------------------------- | ----------------------------- |
| `POST /links`                                                                  | Holder of a link code                    | Links a checkout              |
| `POST /records`                                                                | A linked checkout, by its signed headers | Receives a record             |
| `POST /session`, `DELETE /session`                                             | Anyone; holder of a session              | Signs in with a key, or out   |
| `POST /link-codes`                                                             | Administrator                            | Makes a code                  |
| `POST /checkouts/{id}/revocation`                                              | Administrator                            | Revokes                       |
| `GET /checkouts`, `GET /checkouts/{id}/runs`, `GET /checkouts/{id}/runs/{run}` | Reader or administrator                  | Lists; one run                |
| `POST /checkouts/{id}/runs/{run}/check`                                        | Reader or administrator                  | Checks the stored bytes again |

The messages a checkout signs are canonical JSON in UTF-8, signed with its
Ed25519 key, the signature in base64url without padding:

| Type                 | Fields                                                   |
| -------------------- | -------------------------------------------------------- |
| `lilcaddie.link/1`   | `type`, `server`, `code`, `key`                          |
| `lilcaddie.send/1`   | `type`, `server`, `checkout`, `digest`, `length`, `time` |
| `lilcaddie.record/1` | `type`, `digest`                                         |

The last is the seal inside a record: `digest` is the SHA-256 of the record's
canonical form without its `seal`, and `seal` holds `key` and `value`. `key` is
always the Ed25519 public key as SPKI DER in base64url, and `checkout` the id
the server gave when it linked. Bundles keep the seal they have today.

`server` is the public address as scheme, lower-case host, and port where it is
not the scheme's own, without a path. The server takes its own from the setting
`CLUBHOUSE_ADDRESS`, never from the `Host` header; it is
`http://localhost:8080` where nothing is set. `digest` is the body's SHA-256 in
lower-case hex, `length` its bytes, `time` as lilcaddie writes times. Linking
sends its message and signature as a JSON body of at most 8 KiB. Sending puts
them in `Clubhouse-Message` (base64url) and `Clubhouse-Signature`.

## File placement

- `packages/core/src/engine/origin.ts`: not made here. It arrives with the merge of `run/clubhouse-security`, which has to come first; U-2 changes it. Used by: `engine`, `forward`. Kind: source. Role: the checkout's key and seal. Copies: `packages/core/src/engine/signing.ts`, beside it.
- `packages/core/src/forward/README.md`: used by: `core` only. Kind: document. Role: says what the folder holds. Copies: `packages/core/src/memory/README.md`.
- `packages/core/src/forward/kept_fields.ts`: used by: `forward` only. Kind: source. Role: the list of what a `results` record keeps. Copies: `packages/core/src/loop/policy.ts`.
- `packages/core/src/forward/record.ts`: used by: `forward`, the command line. Kind: source. Role: makes a record or checks one. Copies: `packages/core/src/engine/bundle.ts`.
- `packages/core/src/forward/setting.ts`: used by: `project`, the command line. Kind: source. Role: reads or writes the level's file. Copies: `packages/core/src/project/notify.ts`.
- `packages/core/drizzle/0015_clubhouse.sql`: used by: the store. Kind: generated. Role: migration. Copies: `packages/core/drizzle/0014_evidence_method.sql`.
- `packages/core/drizzle/meta/0015_snapshot.json`: used by: the store. Kind: generated. Role: migration snapshot. Copies: the snapshots beside it.
- `packages/core/src/forward/messages.ts`: used by: `forward` only. Kind: source. Role: writes the messages a checkout signs. Copies: `packages/core/src/engine/signing.ts`.
- `packages/core/src/forward/link.ts`: used by: the command line. Kind: source. Role: links a checkout to a server. Copies: `packages/core/src/hub/client.ts`.
- `packages/core/src/forward/deliveries.ts`: used by: `engine`, `forward`. Kind: source. Role: stored-data access for deliveries. Copies: `packages/core/src/engine/run_sessions.ts`.
- `packages/core/src/forward/send.ts`: used by: `project`, the command line. Kind: source. Role: sends what waits. Copies: `packages/core/src/project/notify.ts`.
- `apps/cli/src/commands/clubhouse.ts`: used by: the command line. Kind: source. Role: a group of commands. Copies: `apps/cli/src/commands/bundle.ts`.
- `packages/core/scripts/record_examples.mjs`: used by: a developer. Kind: script. Role: generates test data. Copies: `packages/viewer/scripts/site_docs.mjs`.
- `packages/testing/records/canonical.json`: used by: `core` and the server. Kind: test data. Role: canonical forms. Copies: new: `packages/testing` is the lowest package both may read.
- `packages/testing/records/messages.json`: used by: `core` and the server. Kind: test data. Role: signed messages with their key. Copies: new, beside `canonical.json`.
- `packages/testing/records/records.json`: used by: `core` and the server. Kind: test data. Role: whole records with their answers. Copies: new: beside `canonical.json`.
- `apps/clubhouse-api/package.json`: used by: this application only. Kind: configuration. Role: workspace manifest. Copies: `apps/mcp/package.json`.
- `apps/clubhouse-api/README.md`: used by: this application only. Kind: document. Role: says what it is. Copies: `apps/mcp/README.md`.
- `apps/clubhouse-api/scripts/gradle.mjs`: used by: this application only. Kind: configuration. Role: starts Gradle for the workspace. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/settings.gradle.kts`: used by: this application only. Kind: configuration. Role: names the build. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/build.gradle.kts`: used by: this application only. Kind: configuration. Role: the build. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/gradle.lockfile`: used by: this application only. Kind: configuration. Role: locked versions, generated. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/gradlew`: used by: this application only. Kind: configuration. Role: Gradle's wrapper, generated. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/gradlew.bat`: used by: this application only. Kind: configuration. Role: Gradle's wrapper, generated. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/gradle/wrapper/gradle-wrapper.jar`: used by: this application only. Kind: configuration. Role: Gradle's wrapper, generated. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/gradle/wrapper/gradle-wrapper.properties`: used by: this application only. Kind: configuration. Role: which Gradle, with its checksum. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/resources/application.yaml`: used by: this application only. Kind: configuration. Role: the server's settings. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/ClubhouseApplication.kt`: used by: this application only. Kind: source. Role: entry point. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/CanonicalJson.kt`: used by: this application only. Kind: source. Role: writes canonical JSON. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/ReceivedRecord.kt`: used by: this application only. Kind: source. Role: reads what arrived, strictly. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordCheck.kt`: used by: this application only. Kind: source. Role: decides the mark or the refusal. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessKeys.kt`: used by: this application only. Kind: source. Role: holds the two keys. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/AccessRules.kt`: used by: this application only. Kind: source. Role: says who may call what. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SessionRoutes.kt`: used by: this application only. Kind: source. Role: route: signing in. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/resources/db/migration/V1__checkouts_and_records.sql`: used by: this application only. Kind: migration. Role: migration. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutStore.kt`: used by: this application only. Kind: source. Role: stored-data access for checkouts. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/checkout/CheckoutRoutes.kt`: used by: this application only. Kind: source. Role: routes for checkouts. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordStore.kt`: used by: this application only. Kind: source. Role: stored-data access for records. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RecordRoutes.kt`: used by: this application only. Kind: source. Role: routes for records. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RunView.kt`: used by: this application only. Kind: source. Role: turns a record into what the page shows. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SenderProof.kt`: used by: this application only. Kind: source. Role: decides who sends. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/RepeatCheck.kt`: used by: this application only. Kind: source. Role: checks a held record again. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/access/SignedMessage.kt`: used by: `checkout`, `record`. Kind: source. Role: checks a signed message. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/record/SendLimit.kt`: used by: this application only. Kind: source. Role: counts sends a minute. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-web/package.json`: used by: this application only. Kind: configuration. Role: workspace manifest. Copies: `apps/mcp/package.json`.
- `apps/clubhouse-web/README.md`: used by: this application only. Kind: document. Role: says what it is. Copies: `apps/mcp/README.md`.
- `apps/clubhouse-web/angular.json`: used by: this application only. Kind: configuration. Role: Angular's build. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/tsconfig.json`: used by: this application only. Kind: configuration. Role: extends the workspace's. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/oxlint.config.ts`: used by: this application only. Kind: configuration. Role: extends the workspace's. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/index.html`: used by: this application only. Kind: source. Role: the document. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/main.ts`: used by: this application only. Kind: source. Role: entry point. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/styles.scss`: used by: this application only. Kind: source. Role: Material's theme. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/app/app.ts`: used by: this application only. Kind: source. Role: the frame round every page. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/app/routes.ts`: used by: this application only. Kind: source. Role: which page is at which address. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/app/clubhouse_api.ts`: used by: this application only. Kind: source. Role: calls the server, parses its answers. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/app/sign_in_page.ts`: used by: this application only. Kind: source. Role: screen. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/app/checkouts_page.ts`: used by: this application only. Kind: source. Role: screen. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/app/checkout_page.ts`: used by: this application only. Kind: source. Role: screen. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/app/run_page.ts`: used by: this application only. Kind: source. Role: screen. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/app/trust_mark.ts`: used by: this application only. Kind: source. Role: one mark with its sentence. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-web/src/app/written_text.ts`: used by: this application only. Kind: source. Role: text somebody wrote, set apart. Copies: the layout `ng new` generates, with this repository's file names.
- `apps/clubhouse-api/Dockerfile`: used by: this application only. Kind: configuration. Role: the image. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/Dockerfile.dockerignore`: used by: this application only. Kind: configuration. Role: what the image's build does not see. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/compose.yaml`: used by: this application only. Kind: configuration. Role: starts the parts in order. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/MigrationStep.kt`: used by: this application only. Kind: source. Role: runs or checks the migrations. Copies: the layout Spring Initializr and `gradle init` generate.
- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/install/PageRoutes.kt`: used by: this application only. Kind: source. Role: serves the built page. Copies: the layout Spring Initializr and `gradle init` generate.

## Data flow

1. A run ends, which only `endRun` does. Its transaction also adds a row to
   `record_deliveries` and a `record.queued` event, if `clubhouse_link` has a
   row and the level is not `off`. One transaction, so a crash loses neither or
   both.
2. After the commit, `advance`, `start --force`, `abort` and the dashboard's
   abort call one operation of the engine. It claims waiting rows, fewest
   attempts first, then oldest, so one that is too slow holds up no other. The
   claim is a conditional write that expires after 30 seconds and fails while
   another row of the same run is claimed, so one run is never sent twice at
   once. An answer is written only while the claim is held. It builds the record
   now. More than
   20,000 events or 32 MiB is marked as refused here and not sent. All attempts
   together get 5 seconds.
3. The address is the one in `clubhouse_link`, and only while it is also the one
   in `.lilcaddie/clubhouse.json`. `isNotifyAddress` checks it (`https`, or this
   machine), redirects are refused, and nothing is sent while that file is not
   one a person agreed to, which `trustProblem` decides. Where either is why
   records wait, the status says so. A file with an address and no level means
   `off`.
4. The server takes `POST /api/records`. `SenderProof` reads the two headers
   first, at most 4 KiB, and is the one place that decides who sends: an unknown
   or revoked checkout, a signature that does not verify, another server's
   address or a time more than 5 minutes off gets 403. The last two say which in a
   code of their own, `wrong-address` or `wrong-time`, since a person can put
   them right. `SendLimit` allows a
   proven checkout 60 a minute and everyone else 60 a minute for each network
   address, of which it remembers 10,000. It counts in memory, since one server
   serves one organisation. A length over 32 MiB gets 413 before the body is
   read, and reading stops at the length stated. Where the body is not the one
   whose digest was signed, it is read as in step 5 only to find the event that
   does not agree: 422 naming it, or 403 where none is found. It is never kept.
5. `ReceivedRecord` is the one place that checks form: the record's own fields exactly, their types, no
   more than 64 levels deep, at most 20,000 events. `RecordCheck` then decides
   whether the record agrees with itself, given the key to hold its seal to.
   Numbers rise; neighbours' hashes meet; every break is named in `withheld`;
   each event agrees with its hash at `full`, or with `kept` at `results`; each
   belongs to this run; the run's state, loop and goal are those its events give,
   and its start is within the 60 seconds before the first that `verifyBundle`
   also allows. Anything else is 422, naming the first event concerned. An upload that
   stops short is dropped and is not kept as a refusal. The events are looked at before the seal, so that a changed one
   is named.
6. `RecordStore` inserts the run's row or finds it, by checkout and run id
   together, and locks it. It compares the (number, hash) pairs of the record
   held with the new one's beginning, then adds the new one. The lock makes the
   comparing and the adding one step. A digest is unique within a run, so a
   repeat adds nothing and gets the same answer. Records are never changed.
7. A refusal of a proven sender is kept with its reason, the latest 100 for
   each. A refusal of anyone else is only logged, without its content.
8. The sender writes the answer to the row, with `record.sent` or
   `record.refused`. No answer, 429, 5xx, `wrong-address` and `wrong-time` leave
   it waiting, the last two with the reason in the status; other refusals end it. These events carry no run, so they never enter a record.
9. A reader signs in: `SessionRoutes` compares the key in constant time and
   gives a session cookie (HttpOnly, Secure, SameSite=Strict). `AccessRules`
   decides for every address and refuses any it does not name. State-changing
   calls from the page need Spring Security's CSRF token. `POST /links` and
   `POST /records` use no cookie, so they need none.
10. Lists read summary columns, 100 rows to a page, never the stored bytes. One
    run reads one record, at most 32 MiB. Opening a run, or asking, checks the
    stored bytes again through `RepeatCheck`, which keeps the answer beside the
    record. Lists show the latest answer and when it was given. Whether the
    checkout was revoked since plays no part: it was not when the record came.
11. The page parses each answer with zod. Text somebody wrote goes only through
    `written_text.ts`, as interpolated text, which Angular escapes.

Linking: the administrator makes a code (a random 128-bit value in a fixed
form; the server keeps its hash). The person runs `lilcaddie clubhouse link`.
The checkout refuses a code of any other form, and an address other than the
one `.lilcaddie/clubhouse.json` already holds, before it sends anything. Then
it sends the signed message of linking. Every message a checkout signs names its type, so none can
pass as another, and none works at another server. One conditional update marks
the code used where it is unused and younger than 15 minutes, so two callers
cannot both use it. On success the checkout keeps the link in its own store and
writes the address to `.lilcaddie/clubhouse.json` where it is not there yet. If
the answer is lost, linking again with a fresh code returns the same checkout,
since its key is known. A fresh code also links a revoked checkout again, under
the repository the new code was made for, and its earlier runs go with it: the
code is the administrator's permission. The repository always comes from the
code, never from the checkout.

Starting: the compose file starts PostgreSQL, then the same image as a
migration step that ends, then the server, which checks the schema and stops if
it is not the one it expects. Signing in needs HTTPS except on the machine
itself, because the cookie is `Secure`; the page and the README say so. `index.html` gets a fresh nonce on each request.

Limits stated plainly: at `results` each event still carries the ledger's hash
of its whole content, without which the chain could not be checked. Whoever
holds a stored record can therefore test a guess at a short text that was held
back, such as an approval's note, and learn whether it was right. It does not
reveal text that cannot be guessed. `withheld` is the checkout's own statement
and does not say why an event was left out. a record that cannot be sent within 5 seconds keeps
waiting, with its attempts shown by `clubhouse sent`; the largest of four real
records was 0.8 MB. a seal shows which checkout sent a record and that no
one changed it since. It does not show that the checkout's own developer left
nothing out, because `withheld` is their statement. AC-37's sentence says so.

## Decisions

- **D-1** Use OPT-2: `JdbcClient`, PostgreSQL and Flyway, on Spring Boot 4.2.0, Kotlin 2.4.21, Java 25 and Gradle 9.9. Of Spring Boot: the starters for web, JDBC, Flyway, security and test, Jackson's Kotlin module, and Testcontainers for tests. Why: rows are written once and read back, and plain SQL can be checked by reading. Reversible: no, one-way; these are new dependencies that all later work builds on.
- **D-2** Use OPT-8: Angular 22.3 with Angular Material. Why: the owner's choice; accessible parts exist. Reversible: no, one-way, for the same reason. Adds `@angular/*`, `rxjs` and `jsdom`; `zod`, `vitest`, `typescript`, `oxlint` and `axe-core` are already here.
- **D-3** Build and test the server inside `pnpm build` and `pnpm test`, so `pnpm verify` needs JDK 25, and a Docker that runs Linux containers for the database tests. Where either is missing the command fails and says what to install; nothing is skipped in silence. The Windows CI job leaves the server out by name, and the Linux one runs it. Why: the loop's gates judge by `pnpm run test` alone, so tests outside it would count for nothing. Reversible: no, one-way; it changes what everyone who builds this repository needs.
- **D-4** The record's format is `lilcaddie.record/1`, apart from the bundle's, with `withheld` stretches and a fixed list of kept fields. Why: a reduced event cannot pass as a bundle's event, and a break in the numbers must be told from a missing piece. Reversible: no, one-way; servers elsewhere will hold records in it.
- **D-10** Within `lilcaddie.record/1`: each event kept at `results` carries a fingerprint of what is kept, the ledger's head is left out, and the seal is typed as a record. Why: without them no changed event could be named, a retry would be a new record, and a seal over one thing could pass as a seal over another. Adds to D-4. Reversible: no, one-way, as D-4.
- **D-11** Raise the Node that building this repository needs from 22.18 to 22.22 at the root, and name Angular's exact range, 22.22.3, 24.15 or 26 and newer, in the page's own manifest. The published packages keep 22.18. Why: Angular 22 starts on nothing older, and a test holds the root to major and minor. Reversible: no, one-way; contributors must follow.
- **D-12** Prove the sender in request headers, before the body is read. Why: a body too large or malformed names nobody, and an unproven id must not use up another's limit. Reversible: yes; both ends are ours.
- **D-13** Send the ledger's hash of each event at `results`, accepting that short withheld text can be guessed at and confirmed. Why: without it the server could not check that events follow one another, which is what `signed` says. Reversible: no, one-way; a hash once sent cannot be taken back.
- **D-5** Use OPT-6: canonical JSON by hand in Kotlin, held to examples lilcaddie generates. Why: RFC 8785 orders whole-number keys otherwise. Reversible: yes, one file.
- **D-6** Keep the level and the server's address in `.lilcaddie/clubhouse.json`, a file a person agrees to with `lilcaddie trust`. Why: an agent that could change the address could send the record anywhere. Reversible: yes.
- **D-7** Two shared keys stand in for sign-in until F-3. Why: the smallest thing that refuses strangers; every address already goes through one set of rules that roles can replace. Reversible: yes.
- **D-8** Keep each record's bytes as they arrived. Why: checking again must not depend on how a database stores JSON. Reversible: yes, while the bytes are kept.
- **D-9** Kotlin files are named for their class (`RecordCheck.kt`), tests end in `Test.kt` under `src/test/kotlin`. A departure from this repository's lower case with underscores and tests beside their code. Why: it is what Gradle and the Kotlin compiler's tools expect. Angular files keep this repository's names. Reversible: yes.

No Kotlin formatter or linter is chosen: research did not examine one. The
compiler's warnings are errors in the meantime. It is worth its own small
research before a second Kotlin feature.

## Alternatives rejected

- OPT-1, extending the Node viewer: rejected because the owner chose Kotlin, Spring Boot and Angular.
- OPT-3, JPA with Hibernate: rejected because it manages objects that change, and these rows never do.
- OPT-4, Exposed: rejected because it adds a query language of its own and is not among the versions Spring Boot pins.
- OPT-5, jOOQ: rejected because generating code from a running schema is more build than a handful of queries earn. First to look at again if filters grow.
- OPT-7, `java-json-canonicalization`: rejected because its key order differs from lilcaddie's, and it has had no release since 2018.
- OPT-9, the CDK with our own components: rejected because every part would have to be made accessible here.
