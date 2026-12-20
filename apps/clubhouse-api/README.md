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
[`docs/features/clubhouse-company-sign-in`](../../docs/features/clubhouse-company-sign-in/architecture.md).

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
`CLUBHOUSE_DATABASE_PASSWORD`, and the identity provider's client secret,
`CLUBHOUSE_SIGN_IN_CLIENT_SECRET`, where either holds `$`. That password must not hold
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
that the server counts each request by the client the proxy names in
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
behind the proxy comes from one address and shares its limit.

The proxy must write bare IP addresses in `X-Forwarded-For`: no port and no
`unknown`. Where a trusted proxy names anything else as the address a request
came from, the server refuses every request with 400, which lilcaddie takes as
refused for good.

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

Only the latest record of each run keeps its body. An earlier one keeps its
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

| Setting                           | What it is                                                                                      | Where it is not given, or given empty                                                   |
| --------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `CLUBHOUSE_ADDRESS`               | The public address: scheme, host, and port if not the usual one                                 | `http://localhost:8080`                                                                 |
| `CLUBHOUSE_ADMINISTRATOR_KEY`     | The key an administrator signs in with, 32 characters or more, where company sign-in is not set | The server does not start, unless company sign-in is set                                |
| `CLUBHOUSE_READER_KEY`            | The key a reader signs in with, 32 characters or more, where company sign-in is not set         | The server does not start, unless company sign-in is set                                |
| `CLUBHOUSE_SIGN_IN_ISSUER`        | The issuer address of the organisation's identity provider                                      | Company sign-in is not set; the three sign-in settings are given together or not at all |
| `CLUBHOUSE_SIGN_IN_CLIENT_ID`     | The client id the identity provider gave for this server                                        | As above                                                                                |
| `CLUBHOUSE_SIGN_IN_CLIENT_SECRET` | The client secret that goes with it                                                             | As above                                                                                |
| `CLUBHOUSE_ADMINISTRATORS`        | The email addresses of the administrators under company sign-in, separated by commas            | Nobody is named an administrator                                                        |
| `CLUBHOUSE_DATABASE_URL`          | The JDBC address of the PostgreSQL database                                                     | `jdbc:postgresql://localhost:5432/clubhouse` (`clubhouse.database-where-not-given.url`) |
| `CLUBHOUSE_DATABASE_USER`         | The database's user                                                                             | `clubhouse` (`clubhouse.database-where-not-given.user`)                                 |
| `CLUBHOUSE_DATABASE_PASSWORD`     | That user's password                                                                            | Empty                                                                                   |
| `CLUBHOUSE_PAGE`                  | The folder the page's build leaves                                                              | `../clubhouse-web/dist`                                                                 |
| `CLUBHOUSE_UPLOAD_IDLE_LIMIT`     | How long an upload may send nothing before it is ended                                          | `10s`                                                                                   |
| `CLUBHOUSE_LONGEST_UPLOAD`        | How long one upload may take before it is put off                                               | `30s`                                                                                   |
| `CLUBHOUSE_TRUSTED_PROXIES`       | The IP addresses of the proxies whose `X-Forwarded-For` is believed, separated by commas        | None                                                                                    |
| `CLUBHOUSE_CHECKOUT_QUOTA`        | The bytes of records each checkout may keep                                                     | `1GB`                                                                                   |

The database's defaults are the keys `clubhouse.database-where-not-given.url` and
`.user` in `application.yaml`; an empty `CLUBHOUSE_DATABASE_URL` or
`CLUBHOUSE_DATABASE_USER` takes them, as one not given does.

The session cookie is `Secure`, so signing in needs HTTPS, except on the
machine itself.

## Signing in

A server takes one of two ways of signing in, and refuses to start where it is
given neither, naming both.

**With the two keys.** Where company sign-in is not set, an administrator signs
in with `CLUBHOUSE_ADMINISTRATOR_KEY` and a reader with `CLUBHOUSE_READER_KEY`.
Both keys are then needed. A reader's key sees every checkout.

**With a company account.** Company sign-in is set where
`CLUBHOUSE_SIGN_IN_ISSUER`, `CLUBHOUSE_SIGN_IN_CLIENT_ID` and
`CLUBHOUSE_SIGN_IN_CLIENT_SECRET` are all given. Give all three or none: with
only some of them the server refuses to start and names each that is missing.
The page then shows "Sign in with your company account" in place of the field
for a key, and each person signs in as themselves through the organisation's
identity provider, which must speak OpenID Connect. One server takes one
identity provider.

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

Either way, a sign-in lasts at most 8 hours, a key's too, and one that is
left idle lasts as long; after that the person signs in again. How long a
session left unused lasts is the property `server.servlet.session.timeout`,
8 hours in `application.yaml`; the server rounds it down to whole minutes, one at
least, and takes 0 or less to mean no limit. A request made after that is refused with 401. "Sign out" ends the
Clubhouse session only: the person stays signed in at the identity provider.

A request from nobody signed in is refused with 401. One from somebody signed
in who is not allowed to make it is refused with 403.

## Projects

Under company sign-in, an administrator groups repositories into projects on
the page's projects page: they make a project, add repositories to it by name,
and add its people by email address. A person can be added before they first
sign in. Only an administrator may change a project: anyone else who asks is
refused with 403. Adding a person the project already names, in any letter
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
too, and both keys see every checkout whatever its project.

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

## The page

The server serves the page's one document at `/`, `/index.html`,
`/checkouts/…`, `/projects/…`, `/repositories` and `/runs`, to anyone, signed
in or not: it holds no data, and the page's script shows what belongs at each.

## What is kept about people and about use

Of each person who signs in with a company account the server keeps the
identifier the identity provider gives for them, their name, their email
address, and the times of their first and latest sign-in. It keeps nothing
else of them, and no password or token of the identity provider. A project's
people are kept by email address.

The server also keeps a record of use, which says when, who and what for each
of:

- a person's sign-in with a company account;
- a return from the identity provider that was refused, where it answers a
  sign-in this server began, once for each: with why in a fixed phrase and
  nothing of what the identity provider sent;
- a change to a project, its repositories or its people;
- a request refused with 403.

A sign-in with a key is not recorded, nor a key that was refused, nor a return
that answers no sign-in this server began. The browser keeps the cookie that
names a sign-in for an hour, so a return that comes later than that names none
and is not recorded. The server itself forgets a sign-in under way only when
it is answered, or when more than 10,000 are under way, where it drops the one
begun longest ago; a return to one it dropped is not recorded either.

Names and email addresses are personal data. Nothing trims either the people
or the record of use yet: both stay, and the record of use grows. No page
shows the record of use.

## Changing a dependency

Versions come from Spring Boot's own list. `gradle.lockfile` holds the exact
ones; after a change to `build.gradle.kts`, write it again:

```sh
node scripts/gradle.mjs dependencies --write-locks
```
