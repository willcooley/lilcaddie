# @lilcaddie/clubhouse-api

The Clubhouse server, in Kotlin and Spring Boot: it receives the records of
linked checkouts, checks them, and shows what it received. Its design, with
what is planned, is in
[`docs/features/clubhouse-record-link`](../../docs/features/clubhouse-record-link/architecture.md).
As built, the server and lilcaddie depart from three of that design's
statements: the server keeps the bytes of the latest record of a run only, and
an earlier record keeps its digest (so records are changed, not only added);
and `isNotifyAddress` is now `isServerAddress`. Signing in with a company account, and projects, are
designed in
[`docs/features/clubhouse-company-sign-in`](../../docs/features/clubhouse-company-sign-in/architecture.md),
and the server's own accounts in
[`docs/features/clubhouse-accounts`](../../docs/features/clubhouse-accounts/architecture.md).
Tickets are designed in
[`docs/features/clubhouse-tickets`](../../docs/features/clubhouse-tickets/architecture.md),
and telling a chat of a run that waits in
[`docs/features/clubhouse-notifications`](../../docs/features/clubhouse-notifications/architecture.md).

## Building and testing it

It needs JDK 25, through `JAVA_HOME` or on the `PATH`. `mise install` at the
root of the repository installs the one named in `mise.toml`; the versions in
the image's `Dockerfile` are kept to those `mise.toml` names by hand. Gradle
comes with the wrapper, which checks what it downloads against a checksum.

```sh
pnpm --filter @lilcaddie/clubhouse-api build
pnpm --filter @lilcaddie/clubhouse-api test
```

The whole suite also needs a running Docker with Linux containers, for a real
PostgreSQL, and fails at once where there is none. Tests that need no container
can be picked by name without it:

```sh
pnpm --filter @lilcaddie/clubhouse-api test --tests '*CanonicalJsonTest'
```

Most tests call the server through MockMvc. Those that extend
`RunningServerTest` (`src/test/kotlin/.../testing/RunningServer.kt`) start it on
a port of its own and speak to it over the socket, as a checkout or a browser
meets it, and never through MockMvc, whose `csrf()` would change the security
filter the port shares.

One of them, `LilcaddieAndARunningServerTest`, runs lilcaddie's own
`packages/core/scripts/send_fresh_records.mjs` with `node`, on core's built
code: Node must be on the `PATH`, and core is built first, which `pnpm test`
at the root sees to.

## Installing it with Docker

`compose.yaml` starts PostgreSQL, prepares the storage, then starts the server
with its page. From this folder, with the database's password and either the
two keys or the settings of company sign-in, from the table below, in the
environment or in a file named `.env`, which git ignores:

```sh
docker compose up --build --wait --detach
```

Given neither the two keys nor company sign-in, the server refuses to start
and names what is missing; [Signing in](#signing-in) says which to give.

The server takes each key exactly as written. A `${...}` in it is text, not a
reference to a setting, except where a key's value is exactly its own
placeholder in the settings file (`${CLUBHOUSE_READER_KEY:}` for the reader's
key, `${CLUBHOUSE_ADMINISTRATOR_KEY:}` for the administrator's). Docker
Compose, however, rewrites `$` in an unquoted or double-quoted value in `.env`
(`${PART}` and `$OTHER` become empty), so a key holding `$` goes in single
quotes: `CLUBHOUSE_READER_KEY='...'`; so does the database's password,
`CLUBHOUSE_DATABASE_PASSWORD`, the identity provider's client secret,
`CLUBHOUSE_SIGN_IN_CLIENT_SECRET`, and the address in `CLUBHOUSE_WEBHOOK`, where
any of them holds `$`. That password must not hold
`${`, though: the server reads `spring.datasource.password` as
`${CLUBHOUSE_DATABASE_PASSWORD:}` and so replaces a `${…}` inside it that names
a setting or carries a default, while PostgreSQL is given the password as
written, and the server then cannot connect. Give each key only as its own
setting: another setting pointed at a key holds the key as its value, and
Spring or the database may show it, as they show any value.

`CLUBHOUSE_PORT` is the port it is published on, 8080 where it is not given, on
this machine only. People and checkouts elsewhere need a proxy in front of it
that gives HTTPS, with its address in `CLUBHOUSE_ADDRESS`. Name in
`CLUBHOUSE_TRUSTED_PROXIES` the address the proxy's requests arrive from, so
that the server counts each record sent, and each
[wrong try at signing in](#wrong-tries), by the client the proxy names in
`X-Forwarded-For`. A proxy on this machine reaches the server through the
published port, so its requests arrive from the gateway of the `outside`
network that `compose.yaml` creates, `172.30.42.1` unless
`CLUBHOUSE_OUTSIDE_GATEWAY` is set, and that is the address to name. The
network's subnet is `CLUBHOUSE_OUTSIDE_SUBNET`, `172.30.42.0/24` where it is not
given; a second installation on the same Docker needs a subnet and gateway of
its own. A subnet must not overlap Docker's own address pools or another
network, or `docker compose up` fails with "Pool overlaps"; and a subnet that is
set needs its gateway set too, inside it, or Docker fails with "no matching
subnet". `CLUBHOUSE_IMAGE_TAG` is the tag the image is built and run under,
`local` where it is not given.

Trusting the gateway trusts every process and container on the machine:
any of them that reaches the published port arrives from that gateway, and may
name the address it is counted by. Where that matters, put the proxy on the
compose `outside` network and trust its address instead. Give the proxy a fixed
address there, with an override file passed after `compose.yaml` (`docker compose
-f compose.yaml -f proxy.yaml up`) so that `outside` is the same network, and
name that address in `CLUBHOUSE_TRUSTED_PROXIES`:

```yaml
services:
  proxy:
    networks:
      outside:
        ipv4_address: 172.30.42.10 # inside CLUBHOUSE_OUTSIDE_SUBNET, not its gateway
```

The server believes no proxy where none is given, and then everybody
behind the proxy comes from one address and shares its limits: 30 wrong tries at
signing in, whoever makes them, then hold off everybody's, with a key too.
A trusted proxy that sends no `X-Forwarded-For` has the same effect.

The proxy must add the address each request reached it from to the end of
`X-Forwarded-For`, or write that address in place of what the header held. The
server reads the header from its end, and takes the first address that is not a
trusted proxy's. A proxy that passes the header on as it came lets anybody
choose the address they are counted by.

The proxy must write bare IP addresses in `X-Forwarded-For`: no port and no
`unknown`. Where a trusted proxy names anything else as the address a request
came from, the server answers 400 to every record, which lilcaddie takes as
refused for good, and to every try at a password, a key or a setup link.

## Running it without Docker

The build leaves one jar. With a PostgreSQL to use and the settings below in
the environment, build the page, prepare the storage, then start the server,
from this folder:

```sh
pnpm --filter @lilcaddie/clubhouse-web build
java -jar build/libs/clubhouse-api.jar --clubhouse.migrate=true --spring.main.web-application-type=none
java -jar build/libs/clubhouse-api.jar
```

It listens on port 8080. An ordinary start never changes the storage's tables.

A checkout sends the record of a run each time the run changes, so most
records are of a run under way, and a later one of the same run takes the place
of the one before. Only the latest record of each run keeps its body. An earlier one keeps its
digest, by which it is known if it is sent again, but not its body, though the
first migration says every record is kept as it arrived. The bodies a checkout
keeps count against `CLUBHOUSE_CHECKOUT_QUOTA`: a record that would take it past
is refused for good, with 403 and the code `over-quota`, and the refusal is kept
for the checkout's page.

Give Java 1 GB of heap (`-Xmx1g`), as the image does. The server refuses to
start where the heap Java reports is under 310 MiB, the least in which the
largest record of the most events, 32 MiB of 20,000 events, can be checked.
Under the Serial and Parallel collectors Java reports less than `-Xmx`, so an
`-Xmx` of 310 MiB is not enough there. A record that needs more memory than is
free at the moment is answered with 503, and lilcaddie sends it again later. One
that could never fit in the server's memory for records is refused for good,
with 413 and the code `too-large-for-memory`, and the refusal is kept.

What a record takes depends on its marks of JSON as well as its bytes: each
`{`, `[`, `:` and `,` outside a text stands for a value. lilcaddie writes about
29 to an event. A valid record of dense small values, such as long lists of
numbers, has far more, and can need more than 1 GB of heap: at 1 GB, one of 32
MiB with more than about 6.5 million marks is refused with 413
`too-large-for-memory`. Give Java more heap to take such records.

The idle limit, `CLUBHOUSE_UPLOAD_IDLE_LIMIT`, is at least 5 seconds,
lilcaddie's wait for an answer; the server refuses to start with less. An
upload still arriving after `CLUBHOUSE_LONGEST_UPLOAD` is put off: it is
answered with 503 where no more than about 2 MB of it is left to arrive, the
most Tomcat reads of a body after answering, and cut off where more is left.
lilcaddie sends it again either way.

| Setting                           | What it is                                                                                                                         | Where it is not given, or given empty                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `CLUBHOUSE_ADDRESS`               | The public address: scheme, host, and port if not the usual one                                                                    | `http://localhost:8080`                                                                 |
| `CLUBHOUSE_ADMINISTRATOR_KEY`     | The key an administrator signs in with, 32 characters or more, where company sign-in is not set                                    | The server does not start, unless company sign-in is set                                |
| `CLUBHOUSE_READER_KEY`            | The key a reader signs in with, 32 characters or more, where company sign-in is not set                                            | The server does not start, unless company sign-in is set                                |
| `CLUBHOUSE_SIGN_IN_ISSUER`        | The issuer address of the organisation's identity provider                                                                         | Company sign-in is not set; the three sign-in settings are given together or not at all |
| `CLUBHOUSE_SIGN_IN_CLIENT_ID`     | The client id the identity provider gave for this server                                                                           | As above                                                                                |
| `CLUBHOUSE_SIGN_IN_CLIENT_SECRET` | The client secret that goes with it                                                                                                | As above                                                                                |
| `CLUBHOUSE_ADMINISTRATORS`        | The email addresses of the people who are administrators, whichever kind of account they sign in with, separated by commas         | Nobody is named an administrator; the administrator's key still is one                  |
| `CLUBHOUSE_DATABASE_URL`          | The JDBC address of the PostgreSQL database                                                                                        | `jdbc:postgresql://localhost:5432/clubhouse` (`clubhouse.database-where-not-given.url`) |
| `CLUBHOUSE_DATABASE_USER`         | The database's user                                                                                                                | `clubhouse` (`clubhouse.database-where-not-given.user`)                                 |
| `CLUBHOUSE_DATABASE_PASSWORD`     | That user's password                                                                                                               | Empty                                                                                   |
| `CLUBHOUSE_PAGE`                  | The folder the page's build leaves                                                                                                 | `../clubhouse-web/dist`                                                                 |
| `CLUBHOUSE_UPLOAD_IDLE_LIMIT`     | How long an upload may send nothing before it is ended                                                                             | `10s`                                                                                   |
| `CLUBHOUSE_LONGEST_UPLOAD`        | How long one upload may take before it is put off                                                                                  | `30s`                                                                                   |
| `CLUBHOUSE_WEBHOOK`               | The address of the incoming webhook that is [told of each run that waits for a person](#telling-a-chat-that-a-run-waits); a secret | Nobody is told                                                                          |
| `CLUBHOUSE_TRUSTED_PROXIES`       | The IP addresses of the proxies whose `X-Forwarded-For` is believed, separated by commas                                           | None                                                                                    |
| `CLUBHOUSE_CHECKOUT_QUOTA`        | The bytes of records and run documents each checkout may keep                                                                      | `1GB`                                                                                   |

The database's defaults are the keys `clubhouse.database-where-not-given.url` and
`.user` in `application.yaml`; an empty `CLUBHOUSE_DATABASE_URL` or
`CLUBHOUSE_DATABASE_USER` takes them, as one not given does.

The session cookie is `Secure`, so signing in needs HTTPS, except on the
machine itself.

## Going back to the version before

Make a backup of the database before the first start of a new version. The
version that brought accounts adds a table to the storage, and the version
before it refuses to start on a storage prepared so. The version that brought
tickets adds tables too, with the same effect, and so does the version that
brought what was done to a ticket, which adds an index, and the version that
tells a chat of a run that waits, which adds a table, and the version that keeps
the documents of runs, which adds two. Nothing takes the change
back: going back means restoring a backup made before, without what was kept
since. With Docker, `docker compose up` prepares the storage by itself, so make
the backup before running it.

## Signing in

People sign in with a company account where company sign-in is set. Where it is
not, they sign in with an account of the server's own or with one of two keys.
The server refuses to start where it is given neither company sign-in nor the
two keys, naming both.

Who sees what:

| Signed in with                                                  | Sees                                                                       |
| --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| The administrator's key                                         | Every checkout, run, project and ticket, and the accounts                  |
| An account whose email address is in `CLUBHOUSE_ADMINISTRATORS` | The same; under company sign-in there are no accounts to see               |
| Any other account: a member                                     | The projects that name them, with the checkouts, runs and tickets of those |
| The reader's key                                                | Every checkout, run and ticket, and no project                             |

Only an administrator, by key or by account, changes projects and accounts,
makes link codes, revokes checkouts and deletes [tickets](#tickets).

### With the two keys

Where company sign-in is not set, whoever holds `CLUBHOUSE_ADMINISTRATOR_KEY`
signs in with it as an administrator, and whoever holds `CLUBHOUSE_READER_KEY`
as a reader. Both keys are then needed, whether or not people have accounts. A
key names nobody: the record of use says which key did something, not who.

### With an account of the server's own

Where company sign-in is not set, a person can have an account, and signs in
with their email address and a password. Nobody can sign themselves up.

**The first administrator.** There is no account to begin with.

1. Put the person's email address in `CLUBHOUSE_ADMINISTRATORS` and start the
   server, which reads the list only then.
2. Sign in with the administrator's key, open **People**, and add the person by
   name and by that same address.
3. Send them the setup link the page shows. Once they have set a password by it,
   they sign in as an administrator and can add others themselves.

A person whose address is not in the list is a member, and sees nothing until
[a project](#projects) names them by the address of their account. The role is
decided when they sign in.

**Setup links.** The page shows one when a person is added, and whenever an
administrator uses **Make a setup link**, as for somebody who forgot their
password.

- The server sends no email. The administrator sends the link by hand, in a way
  that only that person reads: whoever uses it first sets the password.
- It is shown once. The server keeps only a hash of its secret, and cannot show
  it again.
- It works once, and for 72 hours. A new link replaces the one before it. It
  ends too where the account is switched off, or that of the administrator who
  made it, or its person changes their password meanwhile.
- It begins with the address the administrator opened the page at. Open the page
  at its public address first: a link made at `http://localhost:8080` leads
  nobody on another machine to the server.
- Making a link changes nothing else. The old password, and the sign-ins made
  with it, stay good until the link is used to set another.

**Passwords.** A password has 15 to 128 characters. It may not be the person's
own email address or name, nor one of the commonly used passwords the server
knows, in any letter case. That list,
[`common-passwords.txt`](src/main/resources/common-passwords.txt), holds those of
15 to 128 characters among the first million of a list in
[SecLists](https://github.com/danielmiessler/SecLists), under the MIT licence,
whose text stands at its head with the exact source.

The server keeps no password, only a salted hash of it: PBKDF2 with
HMAC-SHA-256, 600,000 rounds and a random salt of 16 bytes. A hash is slow to
make by design, so at most half the processors, and at least one, make hashes at
once, each on one processor, and the rest go on with everything else. At most 50
more tries wait for a turn. One beyond those is answered 503 at once, and one
that waits 5 seconds without a turn is answered so then. Neither counts as a
wrong one.

A person changes their password from the **Account** menu, giving the present
one. That ends every other sign-in of theirs, and a setup link not yet used.
Setting one by a setup link ends
them all.

**Taking access away.** An administrator switches an account off on the People
page, and its sign-ins are refused from the next request on. Nobody can switch
off the account they are signed in with. An account switched on again takes the
password it had, so where somebody else may know that password, have the person
set another by a new setup link. Switching an account off also ends every setup
link not yet used that its owner made for others, but none that somebody else
or a key made: whoever holds an unused link can set that account's password, an
administrator's too, without signing in. So where the administrator's key may
be known to the person who leaves, change it, and make a new link for each
account whose link they may have seen. An account cannot be deleted, nor its name or
email address changed. There may be 1,000 accounts, counting those that are off.

### Wrong tries

Where company sign-in is not set, the server holds off whoever guesses:

- **By email address:** 10 wrong passwords for one address within 15 minutes, at
  signing in or as the present password when changing it, hold off further ones
  for that address, whether or not it has an account.
- **By network address:** 30 wrong tries from one address, or from one IPv6
  network of 64 bits, within 15 minutes, at a password, a key or a setup link, hold off every further one from there.

Either lasts until 15 minutes after the wrong try that reached the limit. A try
made meanwhile, even a right one, is answered 429 with the minutes left.

**Anybody can hold a person off.** Ten wrong tries by anybody who knows a
person's email address keep that person both from signing in and from changing
their password for up to 15 minutes, and can be made again after that. Whoever
is signed in already stays so. The limit by email address does not hold off the
keys; the one by network address does.

**Whoever has many network addresses can still slow signing in.** Each address,
or each IPv6 network of 64 bits, has a limit of its own, and one provider can
hand out thousands of such networks. Tries from many at once can take every turn
at making a hash, and a person signing in with a password, or setting or changing
one, is then answered 503. The keys, everything else that those signed in
already do and the records checkouts send are not held up.
Where that matters, limit requests to `/api/session` and `/api/setup-links` at the
proxy.

The counts are held in memory, for at most 10,000 addresses of each kind: a
restart forgets them, and one address more makes the server forget the one not
heard of for longest. The limit by network address counts people, and not the
proxy in front of them, only where the proxy is named in
`CLUBHOUSE_TRUSTED_PROXIES` and sends `X-Forwarded-For` as
[Installing it with Docker](#installing-it-with-docker) says.

### With a company account

Company sign-in is set where `CLUBHOUSE_SIGN_IN_ISSUER`,
`CLUBHOUSE_SIGN_IN_CLIENT_ID` and `CLUBHOUSE_SIGN_IN_CLIENT_SECRET` are all
given. Give all three or none: with
only some of them the server refuses to start and names each that is missing.
The page then shows "Sign in with your company account" in place of the forms
for a password and for a key, and each person signs in as themselves through the
organisation's identity provider, which must speak OpenID Connect. One server
takes one identity provider.

- **The issuer's address begins with `https://`.** The client secret and the
  person's sign-in travel to it. An address beginning with `http://` is taken
  only where its host is this machine, `localhost` or a loopback address such
  as `127.0.0.1`, as when trying it out; with any other the server refuses to
  start. The addresses the provider's configuration gives for signing in, for
  tokens and for its keys are held to the same rule, and the server refuses to
  start where one of them breaks it.
- **ID tokens signed with RS256.** No other signing algorithm is taken. A
  provider that signs its ID tokens with another lets the server start, and
  every sign-in is then refused.

- **The keys stop working.** Once company sign-in is set, the two keys are
  refused with 401 and need not be given. Unsetting the three settings goes
  back to the keys, which must then be given again.
- **The server's own accounts are off.** A password is refused with 401, and the
  addresses for accounts, setup links and changing a password answer 404 to
  whoever could otherwise use them. Accounts made before stay in the storage, and
  can be used again once the three settings are unset.
- **Before going back to accounts,** remember that nobody could switch one off
  meanwhile: somebody who left since can sign in again with the password they
  had. Switch off every account that is no longer needed before setting company
  sign-in. After unsetting it, sign in with the administrator's key before
  telling anybody, and switch off on the People page those who left since.
- **What to register with the identity provider.** The return address is
  `<CLUBHOUSE_ADDRESS>/login/oauth2/code/company`, so `CLUBHOUSE_ADDRESS` has to
  be the address people reach the server by. The scopes asked for are
  `openid email profile`.
- **A verified email address.** The identity provider must say the person's
  email address is verified. Where it does not, nobody is signed in, and the
  page says the account has no verified email address.
- **Administrators.** A person whose verified email address is in
  `CLUBHOUSE_ADMINISTRATORS` is an administrator; anyone else who signs in is a
  member. The list is email addresses separated by commas, compared without
  regard to letter case. It is read when the server starts, and a person's role
  is decided when they sign in, so a change to the list needs a restart. With
  company sign-in set and no administrator listed, the server starts all the
  same: nobody can make a project, so nobody sees a checkout.
- **The provider's configuration is read at start.** The server reads it from
  the issuer's address, waiting at most 5 seconds, and refuses to start where
  it cannot, naming the setting. A server under Docker therefore has to reach
  the identity provider from its container.

### How long a sign-in lasts

Whichever way it was made, a sign-in lasts at most 8 hours, a key's too, and one
that is left idle lasts as long; after that the person signs in again. How long a
session left unused lasts is the property `server.servlet.session.timeout`,
8 hours in `application.yaml`; the server rounds it down to whole minutes, one at
least, and takes 0 or less to mean no limit. A request made after that is
refused with 401. "Sign out" ends the Clubhouse session only: a person who came
with a company account stays signed in at the identity provider.

A request from nobody signed in is refused with 401. One from somebody signed
in who is not allowed to make it is refused with 403.

## Projects

An administrator groups repositories into projects on the page's projects page:
they make a project, add repositories to it by name, and add its people by the
email address of their account, the server's own or a company's. A person can be
added before they first sign in, or have an account. Only an administrator may
change a project: anyone else who asks is refused with 403. Adding a person the project already names, in any letter
case, is refused with 409 and changes nothing.

Who may read projects, through `GET /api/projects` and
`GET /api/projects/<id>`:

- An administrator reads every project.
- A member reads only the projects that name them. Asked for any other, the
  server answers 404, as for a project that does not exist.
- The reader's key reads none, and is refused with 403.

A project is given the same way in the list and alone:

| Field          | What it holds                                                                                                                                                                                                                                                                                        |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `name`   | The project's id and name                                                                                                                                                                                                                                                                            |
| `repositories` | The names of its repositories, in order                                                                                                                                                                                                                                                              |
| `people`       | The email addresses of its people, in order                                                                                                                                                                                                                                                          |
| `latestRuns`   | The five runs most recently received of its repositories' checkouts, newest first; each with its `checkout` and `repository`, and the `id`, `loop`, `state`, `mark`, `receivedAt` and `checkedAt` of the run                                                                                         |
| `attention`    | Why the project needs attention, from the latest run of each of its checkouts, in this order and each at most once: "a run is waiting for a person" (a state of `escalated`), "a run failed" (a state of `failed`), "a run could not be verified" (a mark of `not verified`); empty where none holds |

The list gives the projects by name.

- A member sees the checkouts, and their runs, of the repositories in their
  own projects. Anything else is answered as if it did not exist.
- A repository is in one project at most. A checkout whose repository is in no
  project is seen by administrators only.
- Removing a repository or a person takes effect from that person's next
  request.
- Making link codes and revoking a checkout stay with administrators.
- There may be 200 projects, and 200 repositories and 500 people in each. A
  project cannot be renamed or deleted.

Where the keys are in use, the administrator's key makes and changes projects
too, and both keys see every checkout whatever its project. A person with an
account of the server's own is limited to their projects there all the same.

## Runs across checkouts

`GET /api/runs` gives the runs of every checkout the caller may see, the one
received most recently first, and with each its `checkout` and `repository`
beside the fields a checkout's own list of runs gives. Anyone signed in may
ask, in any role. A member sees only the runs of checkouts whose repository is
in one of their projects; an administrator, and either key, sees all of them.

It gives at most 100 runs to a page. Where there are more, `next` marks where
the next page starts, in the form `<millis>.<checkout>.<run>`, and is sent back
as `?after=<next>`; on the last page `next` is null. An `after` that is not in
that form is refused with 400.

## One run

`GET /api/checkouts/{checkout}/runs/{run}` checks the stored record again and
gives what it holds, to anyone who may see the checkout; anybody else is
answered 404, as for a run that does not exist.

- `phases` are the phases the run entered, each with the checks of its latest
  judging. A check has a `name`, whether it `passed`, and whether it is
  `required`. One that is not only advises. A check is required unless the
  record says `enforced: false`.
- `acts` are what people approved or let through: `approval`, `waiver`,
  `break-glass` and `change-let-through`, in the record's order. It gives the
  latest 200, and `total` says how many there are. Each has when (`at`), who
  (`by`, the name in the record, which is matched to nobody here), the `phase`,
  the `check` a waiver was for, how the waiver stands (`standing`) and who
  settled it (`settled`), the time a break-glass held `until`, the `texts`
  written, of 2,000 characters at most, and the first 20 `paths`. What the
  record does not tell is null.
- Where the record can no longer be read, `acts` is null, which is not the same
  as none, and `phases` is empty.

A waiver that a person records for every run belongs to no run, so it is in no
record and not among the acts.

## Run documents

A checkout can send the documents a run wrote beside the run's record, where a
person switched that on in its repository. It posts them to `/api/documents` as
one set, signed as a record is, and the server answers with how many it kept. It
keeps the latest set of a run alone.

- **Who reads them.** Whoever may see the run, the reader's key included.
  `GET /api/checkouts/{checkout}/runs/{run}/documents` names them, each with its
  size, and those the checkout left out with why; `receivedAt` is null where no
  set came. `GET …/documents/text?file=<name>` gives the text of one. Anybody else
  is answered 404, as for a run that does not exist.
- **The limits.** A set is at most 16 MiB, with at most 80 documents of at most 512
  KiB each, and 1,000 names left out; a larger one is refused with 413. One that
  does not have the form of a set is refused with 400, and one of a run whose
  record the server does not hold with 409. A checkout may send 60 sets a minute,
  counted apart from its records.
- **What they count against.** A set counts with the checkout's records against
  `CLUBHOUSE_CHECKOUT_QUOTA`. One that would take it past is refused with 403 and
  the code `over-quota`, and the set held before stays. A refused set is not among
  the refusals on the checkout's page: `lilcaddie clubhouse sent` shows it, in the
  checkout that sent it.
- **What they prove.** Nothing: a run's mark is about its record alone. The
  documents are the files as they were when they were sent.

Switching documents off in a repository, and revoking a checkout, remove none that
the server holds. Nothing on the page removes them either. Whoever runs the server
can, in its database; for one run:

```sql
with gone as (
  delete from document_sets where checkout_id = '<checkout>' and run_id = '<run>'
  returning checkout_id, bytes
)
update checkouts set stored_bytes = stored_bytes - gone.bytes
from gone where checkouts.id = gone.checkout_id;
```

Where the repository still sends documents, they come back once one of the run's
documents changes: lilcaddie does not send a set again that the server took.

## Tickets

A ticket is a piece of work written down in one project: a title, a
description, a state, which is one of "open", "in progress" and "done", and at
most one assignee, by email address. Its key is `T-` and a whole number from 1
to 999,999,999 with no leading zero, such as `T-12`, for the server as for
lilcaddie: a key of any other form is answered 404, as a ticket that does not
exist. Keys are counted from 1 for the whole server, not for each project, so
that a checkout names a ticket without knowing its project. A new ticket is
"open" and has no assignee.

Who may do what:

| Signed in as                           | May                                                                                                                                                                                                                                                                    |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An administrator, by key or by account | Read every ticket and what was done to it; make one in any project; change and assign any, change its state, and add runs to it and remove them; delete any                                                                                                            |
| A member                               | Read, make, change and assign the tickets of the projects that name them, change their state, read what was done to them, and add runs to those and remove them. Any other ticket or project is answered 404, as one that does not exist. Deleting is refused with 403 |
| The reader's key                       | Read every ticket and what was done to it, and of its project the id, the name and whether it names the ticket's assignee, and nothing else. Making, changing, assigning, deleting, changing the state, adding or removing a run is refused, 403                       |

- **Reading.** `GET /api/tickets` gives the tickets the caller may read, the
  newest key first, 100 to a page, with `next` and `?after=<next>` as for
  [runs](#runs-across-checkouts); `?project=<id>` gives one project's only. Of
  each ticket it gives when its title, description or state was last changed
  (`changedAt`) and its latest run (`latestRun`): the first of
  [the runs on it](#the-runs-on-a-ticket), as a list of runs gives a run, or
  null where it has none. A list holds no description:
  `GET /api/tickets/<key>` gives one ticket with all a list gives of it, its
  description, who made it and when, and its runs.
- **Asking for some tickets only.** `?state=<state>` gives the tickets in that
  state, written as "open", "in progress" or "done": any other text is refused
  with 400. `?q=<text>` gives the tickets whose title holds the text, whatever
  the case of its letters, and beside them the ticket whose key is the text, in
  either case, such as `t-12`. The text is looked for as it is written: no
  character in it stands for another, and the spaces around it are part of it.
  A text of more than 200 characters is refused with 400, and one that is empty
  or only spaces asks for nothing. These go with `?project` and with
  `?after`: a page holds 100 of the tickets asked for.
- **Changing.** A change gives the title, the description and the state, with
  the `version` the ticket had when it was read. Where the ticket was changed
  since, the change is refused with 409 and changes nothing.
- **Changing the state alone.** `POST /api/tickets/<key>/state` with
  `{"state": "done"}` gives the ticket that state from whatever version it is
  at, and is answered 204: it needs no `version`. It counts as a change all the
  same: the version goes up by one, so that a change made from a reading older
  than it is refused with 409 and does not put the old state back. Giving a
  ticket the state it is in changes nothing, records nothing, and is answered 204. A body that names none of the three states is refused with 400.
- **What was done to a ticket.** `GET /api/tickets/<key>/activity` gives
  `{"activity": […]}`: the rows the [record of use](#what-is-kept-about-people-and-about-use)
  holds about the ticket, the newest first, and of those the 100 newest. Each
  row says when (`at`), who (`who`, an email address or the name of a key, or
  null where a run did it), which kind (`kind`: `ticket-made`,
  `ticket-changed`, `ticket-assigned`, `ticket-run-added` or
  `ticket-run-removed`) and what the record says (`what`: the key, and for a
  run the run and its checkout). Whoever may read the ticket may read this.
- **Assigning.** A ticket is given to an email address its project names, or to
  nobody. An address the project does not name is refused with 409. Assigning
  does not count as a change to the ticket: it makes nobody's unsaved text
  stale. A person taken out of the project stays the assignee of their tickets,
  given as no longer in the project (`assigneeInProject` is false), until
  somebody gives the ticket to another.
- **Deleting is an administrator's alone.** It takes the ticket out of the
  storage, and nothing brings it back. Every run that was on it is kept, with
  its record, and its key is given to no later ticket.

The limits, and how going past each is answered:

| Limit                                                                                                                                                                                                                                                                                                                                                                                      | Past it |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| A title has 1 to 200 characters, on one line, none of them a character a reader would not see, and is not only spaces. The spaces around it are not kept, of every kind Unicode calls a space separator (`Zs`), the no-break space and the ideographic space among them, and nothing else is taken away: a line break, a tab or a separator of lines at an end is refused as one inside is | 400     |
| A description has at most 10,000 characters and is kept as written. It may hold any character but a control character, with a line break, written with a carriage return directly before the line feed or without, and a tab allowed. A carriage return anywhere else and half a surrogate pair are refused                                                                                | 400     |
| A request that makes or changes a ticket is at most 64 KiB                                                                                                                                                                                                                                                                                                                                 | 413     |
| The text a list of tickets is searched for (`?q`) has at most 200 characters                                                                                                                                                                                                                                                                                                               | 400     |
| A project holds at most 5,000 tickets                                                                                                                                                                                                                                                                                                                                                      | 409     |
| A ticket has at most 200 runs of repositories its project lists now                                                                                                                                                                                                                                                                                                                        | 409     |

A title and a description are counted in characters as the storage counts
them, in code points: a character written as a surrogate pair counts once.

### The runs on a ticket

A ticket shows the runs on it whose checkout is of a repository its project
lists now, the one received most recently first, each as
[a list of runs](#runs-across-checkouts) gives it. The 200 runs a ticket has at
most are these: a run of a repository the project lists no longer does not
count. A run comes onto a ticket in two ways:

- **The run names the ticket when it starts.** At the command line that is
  `lilcaddie start <loop> --ticket T-12`; an agent gives `ticket`
  to `loop_start`. lilcaddie records the key with the run's start. When the
  first record of the run arrives, as the run starts, the server puts the run on that ticket,
  where the ticket's project lists the checkout's repository and the ticket has
  fewer than 200 runs of repositories its project lists now. A ticket that is
  "open" then is "in progress" from then on, at the next version, which is
  recorded as a change nobody made; one that is "in progress" or "done" stays
  as it is. Where the key is
  no ticket's, or either of those does not hold, the record is kept as any
  other and the run is put on no ticket: a record is never refused for the key
  it names. A later record of the run puts
  it on no ticket, so a run a person removed stays removed. A run names one
  ticket at most, and a ticket made after the run's first record arrived is not
  found by it.
- **A person adds it by hand.** On the ticket's page an administrator, or a
  person the project names, adds a run of a checkout of a repository the
  project lists, chosen from the 50 received most recently that are not on the
  ticket, and removes one. A run that is on the ticket already is refused with 409. Removing a run keeps the run and its record. One run may be on several tickets. A run added by hand changes no state.

The key a run names leaves the machine at the level `results` too, as at
`full`: it is a text of one fixed form that the person starting the run typed,
and holds nothing of the code. Without it, a checkout at `results` could never
put a run on its ticket.

Where a repository is taken out of a project, the runs of its checkouts are
given on that project's tickets no longer, and leave room for others; added
back, they are given again. A ticket may then have more than 200: it shows the
200 received most recently, and takes no further run until runs are removed and
fewer than 200 are left. A run, when opened, gives the key and title of each ticket it is on that the
caller may read, where the ticket's project lists the run's repository now.

### What a checkout reads of a ticket

A linked checkout may read the title and the description of a ticket whose
project lists the checkout's repository now, to start a run on it. It asks at
`POST /api/ticket-readings`, with no sign-in, as it sends its records:

- The body is a JSON object of a `message` and its `signature`, at most 4 KiB.
  The message names the server, the checkout, the ticket's key and the time, and
  is signed with the checkout's key. Its type is one of its own, so nothing
  signed to link a checkout or to send a record is taken for a reading.
- The answer is the ticket's `key`, `title` and `description`, and no more: not
  who made it, who oversees it or its runs.

| Asked by or for                                                                                    | Answer |
| -------------------------------------------------------------------------------------------------- | ------ |
| A checkout that is not linked, was revoked, or did not sign the message                            | 403    |
| A message signed for another server, or more than 5 minutes from this server's time                | 403    |
| A ticket of a project that does not list the checkout's repository, in the words for one not there | 404    |
| A body of another form, or a message that names no ticket's key                                    | 400    |
| A body over 4 KiB                                                                                  | 413    |
| More than 60 readings in a minute of one checkout, or of one address that did not prove who it is  | 429    |

A reading changes nothing, and is not in the record of use, which holds what
was changed. One that is refused is written to the server's log with the address
it came from.

## Telling a chat that a run waits

A run that comes to wait for a person waits until somebody looks. Given the
address of one incoming webhook in `CLUBHOUSE_WEBHOOK`, the server posts a
message there each time that happens, within about 15 seconds:

```text
A run of "feature" in "shop" waits for a person in its phase "ship", for T-12. https://clubhouse.example.com/checkouts/…/runs/…
```

Make the webhook in the chat first, for the one channel that is to be told, and
give its address as the chat shows it:

```sh
CLUBHOUSE_WEBHOOK='https://hooks.example.com/services/…'
```

- **What is posted** is a JSON object with one field, `text`, which is what the
  incoming webhooks of Slack, Mattermost and Google Chat say they take. A
  workflow of Microsoft Teams wants a card and does not take it: put something
  between that makes one. It is tested against a stand-in for a chat; no real
  one has been tried.
- **What it holds:** the names of the repository, the loop and the phase, the
  keys of at most five tickets the run is on, and the address of the run's page,
  where a reader signs in as ever. It never holds a goal, a reason, a ticket's
  title or anything else that somebody wrote.
- **Who reads it.** The waits of every repository go to the one address, those
  of repositories in no project too. So everybody in that channel learns these
  names, whichever projects they are in. Give the address of a channel where
  that is right.
- **Names are written plainly:** letters, digits, spaces and `.`, `_`, `/` and
  `-`, at most 100 characters of each. Anything else is a `?`, so that no name
  can call everybody in a channel. A script that writes vowels as marks of their
  own shows a `?` for each of them.
- **The address** begins with `https://`, or with `http://` where it is on this
  machine, and has at most 2,048 characters, with no name, password or `#` in
  it. With any other the server does not start. Whoever holds the address can
  post in that channel, so keep it as you keep the keys. The server writes no
  more of it in its log than the host.
- **One wait gives one message**, however often the run's record comes. A run
  that goes on and waits again gives another.

The server says in its log at the start which host it posts to. A message is
taken where the answer has a status from 200 to 299 and comes within 10
seconds; a redirect is not followed. One that is not taken is posted again
after 1, 5, 15, 60 and 240 minutes, and then given up. Each time the log names
the run and says why, and when it is posted again. Nothing is posted about a
wait that is over by then, or about a checkout that was revoked meanwhile.

Messages go one after another, at least a second apart, and no record and no
page ever waits for them. One that is due when the server stops is posted when
it starts again; one that was just being taken may then come twice. A server
started without the address drops what was due. Two servers on one storage
could each post the same message: run one.

## The page

The server serves the page's one document at `/`, `/index.html`,
`/board`, `/needs-you`, `/checkouts/…`, `/projects/…`, `/tickets`, `/tickets/…`, `/repositories`, `/runs`, `/people`,
`/set-password` and `/change-password`, to anyone, signed in or not: it holds no data, and the page's script shows what belongs at each.

## What is kept about people and about use

Of each person who signs in with a company account the server keeps the
identifier the identity provider gives for them, their name, their email
address, and the times of their first and latest sign-in. It keeps nothing
else of them, and no password or token of the identity provider. A project's
people are kept by email address.

Of each account of its own the server keeps the person's name and email address,
whether it is on, a hash of the password, a hash of the secret of its latest
setup link with who made that link, until it is used, replaced or ended, how
often its sign-ins were ended, and the times it was added, its setup link was
made and it was last signed in with. It keeps neither the password nor the
secret.

Of each ticket the server keeps its title, its description, its state, the
email address of its assignee, who made it, and the times it was made and last
changed; and of each run on a ticket, when it was added.

The server also keeps a record of use, which says when, who and what for each
of:

- a person's sign-in, with a company account or one of the server's own;
- a wrong password, key or setup link, where company sign-in is not set: which
  of these it was, and nothing of what was given. It names nobody, except that a
  wrong present password, given to change it, is recorded as that person's;
- the start of each time tries are held off: whether by email address or by
  network address. It too names nobody but a person changing their password. The
  tries refused meanwhile are not recorded;
- an account added, switched on or switched off, a further setup link made, and a
  password set by a link or changed: who did it, and the email address of the
  account;
- a return from the identity provider that was refused, where it answers a
  sign-in this server began, once for each: with why in a fixed phrase and
  nothing of what the identity provider sent;
- a change to a project, its repositories or its people;
- a ticket made, changed, assigned or deleted, and a run added to one or removed
  from it, in six kinds: `ticket-made`, `ticket-changed`, `ticket-assigned`,
  `ticket-deleted`, `ticket-run-added` and `ticket-run-removed`. Each says who
  did it and the ticket's key. A run put on the ticket it named when it started
  is a `ticket-run-added` that gives the key and the run, and names nobody, and
  so does the `ticket-changed` that follows it where the ticket was open. A
  change of the state alone is a `ticket-changed` as any other. The rows of a
  deleted ticket stay, and are given to nobody as what was done to a ticket;
- a request refused with 403 for the role of whoever is signed in.

A sign-in with a key is not recorded, nor a key or password offered where
company sign-in is set, nor a return that answers no sign-in this server began.
The browser keeps the cookie that names a sign-in for an hour, so a return that comes later than that names none
and is not recorded. The server itself forgets a sign-in under way only when
it is answered, or when more than 10,000 are under way, where it drops the one
begun longest ago; a return to one it dropped is not recorded either.

Names and email addresses are personal data, and a ticket's title and
description, and the documents of a run, hold whatever was written there. Nothing trims the people, the
accounts or the record of use yet: all stay, and the record of use grows. No
page shows the record of use.

## Changing a dependency

Versions come from Spring Boot's own list. `gradle.lockfile` holds the exact
ones; after a change to `build.gradle.kts`, write it again:

```sh
node scripts/gradle.mjs dependencies --write-locks
```
