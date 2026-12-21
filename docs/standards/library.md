# lilcaddie-standards 0.3.0

lilcaddie's rule packs: controls with ids of their own, mapped to ASVS 5.0.0, NIST SP 800-63B revision 4 and CWE, grouped into packs that capability tags in a specification pull in, and language-free architecture patterns.

## Packs

### Password handling (`auth-passwords`)

ASVS chapter V6.2 and NIST SP 800-63B §3.1.1.2: how long a password may and must be, what is refused, how it is changed and stored.

Pulled in by: `handles-passwords`.

| Control | Level | Rule | Cites |
| --- | --- | --- | --- |
| `auth.password.min-length` | 1 | A password shorter than 8 characters is refused | ASVS 5.0.0 6.2.1, NIST SP 800-63B rev.4 §3.1.1.2, CWE-521 |
| `auth.password.single-factor-length` | 3 | A password that is the only factor is at least 15 characters | NIST SP 800-63B rev.4 §3.1.1.2 |
| `auth.password.long-allowed` | 2 | A password of 64 characters is accepted | ASVS 5.0.0 6.2.9, NIST SP 800-63B rev.4 §3.1.1.2 |
| `auth.password.no-composition-rules` | 1 | No mix of character classes is demanded | ASVS 5.0.0 6.2.5, NIST SP 800-63B rev.4 §3.1.1.2 |
| `auth.password.common-refused` | 1 | A commonly used password is refused, whatever its length | ASVS 5.0.0 6.2.4, NIST SP 800-63B rev.4 §3.1.1.2, CWE-521 |
| `auth.password.breached-refused` | 2 | A password known from breaches is refused | ASVS 5.0.0 6.2.12, NIST SP 800-63B rev.4 §3.1.1.2 |
| `auth.password.change-needs-current` | 1 | Changing a password asks for the current one | ASVS 5.0.0 6.2.2, ASVS 5.0.0 6.2.3 |
| `auth.password.no-forced-rotation` | 2 | Passwords do not expire on a schedule | ASVS 5.0.0 6.2.10, NIST SP 800-63B rev.4 §3.1.1.2 |
| `auth.password.paste-allowed` | 1 | Pasting into a password field and password managers are not blocked | ASVS 5.0.0 6.2.7 |
| `auth.password.hashed-with-kdf` | 2 | Passwords are stored with a slow, salted password-hashing function | ASVS 5.0.0 11.4.2, CWE-916, CWE-759 |
| `auth.brute-force-limited` | 1 | Repeated failed logins are slowed or stopped | ASVS 5.0.0 6.3.1, ASVS 5.0.0 6.1.1, CWE-307 |

### Session management (`sessions`)

ASVS chapters V7 and V3.3: where session tokens come from, when they end, and the cookie that carries them.

Pulled in by: `has-sessions`.

| Control | Level | Rule | Cites |
| --- | --- | --- | --- |
| `session.token-unpredictable` | 1 | Session tokens come from a secure random source | ASVS 5.0.0 7.2.3 |
| `session.renewed-on-login` | 1 | A new session is issued at login, and the old one ends | ASVS 5.0.0 7.2.4, CWE-384 |
| `session.ended-on-logout` | 1 | After logout the session no longer works | ASVS 5.0.0 7.4.1 |
| `session.ended-on-account-disabled` | 1 | Disabling or deleting an account ends its sessions | ASVS 5.0.0 7.4.2 |
| `session.timeouts` | 2 | Sessions end after inactivity and after a maximum lifetime | ASVS 5.0.0 7.3.1, ASVS 5.0.0 7.3.2 |
| `session.cookie-secure` | 1 | The session cookie is Secure and carries a __Host- or __Secure- prefix | ASVS 5.0.0 3.3.1, CWE-614 |
| `session.cookie-samesite` | 2 | The session cookie sets SameSite to Lax or Strict | ASVS 5.0.0 3.3.2, CWE-1275 |
| `session.cookie-host-prefix` | 2 | The session cookie carries the __Host- prefix | ASVS 5.0.0 3.3.3 |
| `session.cookie-httponly` | 2 | The session cookie is HttpOnly | ASVS 5.0.0 3.3.4, CWE-1004 |

### Web front end (`web-frontend`)

ASVS chapters V3.4 and V3.5, with 13.4.1 and 16.5.1: the headers a browser is given, forged requests, and what an error shows.

Pulled in by: `serves-http`.

| Control | Level | Rule | Cites |
| --- | --- | --- | --- |
| `web.hsts` | 1 | Responses carry Strict-Transport-Security with a max-age of a year or more | ASVS 5.0.0 3.4.1, CWE-319 |
| `web.csp` | 2 | A Content-Security-Policy sets object-src and base-uri to 'none' | ASVS 5.0.0 3.4.3 |
| `web.nosniff` | 2 | Responses carry X-Content-Type-Options: nosniff | ASVS 5.0.0 3.4.4 |
| `web.referrer-policy` | 2 | Responses set a Referrer-Policy | ASVS 5.0.0 3.4.5 |
| `web.frame-ancestors` | 2 | The Content-Security-Policy sets frame-ancestors | ASVS 5.0.0 3.4.6, CWE-1021 |
| `web.csrf-refused` | 1 | A state-changing request without an anti-forgery token is refused | ASVS 5.0.0 3.5.1, CWE-352 |
| `web.state-change-not-get` | 1 | A state-changing function is not reachable with GET | ASVS 5.0.0 3.5.3, CWE-352 |
| `web.generic-errors` | 2 | An error answer shows no stack trace or internals | ASVS 5.0.0 16.5.1, CWE-209 |
| `web.source-control-hidden` | 1 | The .git folder is not served | ASVS 5.0.0 13.4.1 |

### File uploads (`uploads`)

ASVS chapter V5: how large an upload may be, what it may contain, and where it may land.

Pulled in by: `accepts-uploads`.

| Control | Level | Rule | Cites |
| --- | --- | --- | --- |
| `files.size-limited` | 1 | An upload larger than the application can handle is refused | ASVS 5.0.0 5.2.1 |
| `files.type-checked` | 1 | An upload's extension and contents must match a type that is allowed | ASVS 5.0.0 5.2.2, CWE-434 |
| `files.name-cannot-escape` | 1 | An uploaded file's name cannot place it outside its folder | ASVS 5.0.0 5.3.2, CWE-22 |

### Input validation (`input-validation`)

ASVS chapter V2: input is checked against what is expected, on the server, and automation is limited.

Pulled in by: `parses-user-input`.

| Control | Level | Rule | Cites |
| --- | --- | --- | --- |
| `input.validated-server-side` | 1 | Input is validated against what is expected, on the server | ASVS 5.0.0 2.2.1, ASVS 5.0.0 2.2.2 |
| `input.anti-automation` | 2 | Calls that could be automated are limited | ASVS 5.0.0 2.4.1 |

### Security logging (`security-logging`)

ASVS chapter V16: what is logged about authentication, and what never is.

Pulled in by: `handles-passwords` or `has-sessions`.

| Control | Level | Rule | Cites |
| --- | --- | --- | --- |
| `auth.events-logged` | 2 | Every login, successful or not, is logged | ASVS 5.0.0 16.3.1, CWE-778 |
| `log.no-credentials` | 2 | No password or secret is written to a log | ASVS 5.0.0 16.2.5, CWE-532 |

### Secrets (`secrets`)

ASVS 13.3.1: no credential in the source. It applies to every project.

Applies to every project.

| Control | Level | Rule | Cites |
| --- | --- | --- | --- |
| `secrets.not-in-source` | 2 | No credential, key or token is written in the source | ASVS 5.0.0 13.3.1, CWE-798 |

## Patterns

A pattern is taken only where the project’s signals, in `.lilcaddie/standards/profile.json`, bear it out: a small application is not given what a large one needs.

### Configuration from the environment (`config-from-environment`)

**Applies** to every project with services at least 1.

**Problem.** Settings that differ between deployments (addresses, credentials, switches) end up written into the code.

**Context.** Any service that is deployed to more than one place.

**Forces.**

- The same build should run in every environment.
- A credential in the code is a credential in every copy of the repository.

**Solution.** Read each such setting from the environment at start-up, in one place, and fail at start-up when one is missing.

Requires: `arch.config-from-environment`. Leads to: `layered-boundaries`.

### Layered boundaries (`layered-boundaries`)

**Applies** to every project with services at least 1.

**Problem.** Request handlers that talk to the database directly mix transport, rules and storage, so none can change alone.

**Context.** A service with request handlers and a store.

**Forces.**

- Handlers are easiest to write by reaching for the database.
- Rules buried in handlers cannot be tested without the transport.

**Solution.** Handlers call services; only a data-access layer touches the store.

Requires: `arch.layered-boundaries`. Leads to: `reusable-injectable-unit`.

### Reusable injectable unit (`reusable-injectable-unit`)

**Applies** to every project with services at least 1.

**Problem.** Logic used in more than one place is copied, or reached through globals.

**Context.** A framework with dependency injection: Nest, Spring, Angular, ASP.NET.

**Forces.**

- A copy is quick and drifts.
- A global is quick and cannot be replaced in a test.

**Solution.** Put the logic in a unit the framework creates and injects: a provider in Nest, a @Component or @Service in Spring.

Requires: `arch.injectable-unit`.

### Feature-level state store (`feature-state-store`)

**Applies** to every project with a front end, scale medium or large.

**Problem.** State several components share is passed down through each of them, or kept in two places that disagree.

**Context.** A front end with features of more than a page or two.

**Forces.**

- A small screen does not need a store.
- A large one without a store has no single place where its state changes.

**Solution.** Keep a feature's shared state in a store (NgRx or a signal store in Angular, Redux or Zustand in React) and change it only through its actions.

Requires: `arch.feature-state-store`. Leads to: `reusable-ui-component`.

### Reusable interface component (`reusable-ui-component`)

**Applies** to every project with a front end.

**Problem.** The same piece of interface is written again on each screen.

**Context.** A front end.

**Forces.**

- Each copy is changed on its own, and they drift.

**Solution.** Make the repeated part a component that takes its data as inputs.

Requires: `arch.reusable-ui-component`.

### Health check API (`health-check-api`)

**Applies** to every project with services at least 2.

**Problem.** A service that is running but cannot work goes on receiving requests.

**Context.** More than one service, behind something that routes to them.

**Forces.**

- A process that is up is not the same as a service that can answer.

**Solution.** Each service answers a health endpoint that checks what it depends on.

Requires: `arch.health-endpoint`.

### API gateway (`api-gateway`)

**Applies** only when a specification tags `pattern:api-gateway`, and the project has services at least 3.

**Problem.** Clients call many services directly, and each service authenticates and limits on its own.

**Context.** Several services that clients outside reach.

**Forces.**

- One more hop costs latency and is one more thing to run.
- Without it, every service repeats authentication and rate limiting.

**Solution.** One entry point authenticates requests and limits their rate before routing them to a service.

Requires: `arch.auth-at-edge`, `arch.rate-limit-at-edge`. Leads to: `circuit-breaker`.

### Circuit breaker (`circuit-breaker`)

**Applies** only when a specification tags `pattern:circuit-breaker`, and the project has services at least 2.

**Problem.** A service that is failing slowly takes the services that call it down with it.

**Context.** A service that calls another over the network.

**Forces.**

- Retrying a failing service adds to its load.

**Solution.** Calls to another service go through a breaker that stops calling for a while after repeated failures.

Requires: `arch.circuit-breaker`.

### Timeouts on outbound calls (`outbound-call-timeout`)

**Applies** to every project with services at least 2.

**Problem.** A call to another service with no time limit can hold a request open for as long as the other side hangs.

**Context.** A process that calls another service over the network.

**Forces.**

- A limit too short fails calls that were only slow.
- A limit too long ties up threads and connections while a dependency is down.

**Solution.** Give every network client an explicit time limit, read from configuration, and treat running out of it as a failure.

Requires: `arch.outbound-call-timeout`. Leads to: `retry-with-backoff`.

### Retry with exponential backoff (`retry-with-backoff`)

**Applies** to every project with services at least 2.

**Problem.** A brief network fault or throttling makes a call fail that would succeed if made again shortly after.

**Context.** Calls to other services or outside APIs whose failures are often transient.

**Forces.**

- Retrying at once and without limit adds load to a service that is already struggling.
- A retried request that is not idempotent can take effect twice.

**Solution.** Retry only transient failures of idempotent operations, a bounded number of times, waiting longer each time.

Requires: `arch.retry-backoff`.

### Structured logs to standard output (`structured-logging`)

**Applies** to every project with services at least 1.

**Problem.** Free-text messages printed from anywhere in the code cannot be searched, filtered or followed reliably.

**Context.** Any deployed back end.

**Forces.**

- People want logs they can read; the tools that collect them want fields.
- A print bypasses log levels and whatever collects the logs.

**Solution.** Write one machine-readable record per event to standard output through the framework's logger, and never print directly.

Requires: `arch.structured-logging`. Leads to: `correlation-id-tracing`.

### Graceful shutdown (`graceful-shutdown`)

**Applies** to every project with services at least 1.

**Problem.** A process stopped in the middle of a request drops the work and the connection, at every deploy.

**Context.** A back end run by a platform that stops it with a signal.

**Forces.**

- Work in progress should finish.
- The platform waits only so long before it kills the process.

**Solution.** On the stop signal, take no new work, finish what is in progress within a bounded time, release resources, then exit.

Requires: `arch.graceful-shutdown`.

### Distributed tracing (`correlation-id-tracing`)

**Applies** to every project with services at least 2.

**Problem.** When one request passes through several services, a failure cannot be followed from end to end.

**Context.** Two or more services, each writing its own logs.

**Forces.**

- Every hop must pass the trace on, and one client built by hand breaks the chain.
- Recording every request costs more than sampling some.

**Solution.** Start a trace at the edge, pass its context on every outgoing call, and put its ids in every log record.

Requires: `arch.trace-propagation`.

### Repository (`repository`)

**Applies** to every project with services at least 1, scale medium or large.

**Problem.** Queries written throughout the business logic tie its rules to the storage, and make both hard to test.

**Context.** A back end of some size that keeps domain data.

**Forces.**

- Most data libraries already offer repositories, and another layer can be ceremony.
- A raw query is sometimes needed for speed.

**Solution.** Put all data access for a kind of record behind one repository that services depend on, and keep queries inside it.

Requires: `arch.repository`.

### Idempotency keys on unsafe requests (`idempotency-key`)

**Applies** only when a specification tags `pattern:idempotency-key`, and the project has services at least 1.

**Problem.** A client that retries a create or a payment after a timeout may make the server do it twice.

**Context.** Requests that are not idempotent and whose repetition costs money or corrupts data.

**Forces.**

- Clients must be able to retry when they do not know whether a request arrived.
- The server has to remember keys for a while, and refuse a key reused for a different request.

**Solution.** The client sends a unique key with each operation; the server records the key with the result and returns that result for a repeat.

Requires: `arch.idempotency-key`.

### Transactional outbox (`transactional-outbox`)

**Applies** only when a specification tags `pattern:transactional-outbox`, and the project has services at least 2.

**Problem.** Saving a change and publishing a message about it as two steps can leave one done and the other lost.

**Context.** A service that publishes events about changes to its own data.

**Forces.**

- A transaction across the database and the message broker is not available, or not wanted.
- Consumers will then see some messages more than once.

**Solution.** Write the outgoing message to a table in the same transaction as the change, and have a separate relay publish it.

Requires: `arch.transactional-outbox`. Leads to: `idempotent-consumer`.

### Idempotent consumer (`idempotent-consumer`)

**Applies** only when a specification tags `pattern:idempotent-consumer`, and the project has services at least 2.

**Problem.** A message delivered at least once reaches its consumer more than once.

**Context.** A consumer of messages or jobs.

**Forces.**

- The record of what was handled grows.
- That record must be saved together with the change the message caused.

**Solution.** Record the id of each message handled, in the same transaction as its effect, and skip an id already recorded.

Requires: `arch.idempotent-consumer`.

### Explicit API versions (`api-versioning`)

**Applies** only when a specification tags `pattern:api-versioning`, and the project has services at least 1.

**Problem.** Changing a published API breaks the clients that cannot change at the same time.

**Context.** An API with clients outside the team's own releases.

**Forces.**

- Each version kept is a version to maintain.
- Clients need warning before a version goes away.

**Solution.** Choose one way of naming versions, give every route a version, and retire old versions only after announcing it.

Requires: `arch.api-versioning`.

### Cache-aside (`cache-aside`)

**Applies** only when a specification tags `pattern:cache-aside`, and the project has services at least 1.

**Problem.** Reading the same slowly changing data again and again loads the database and slows responses.

**Context.** Data read far more often than it changes, which may be briefly out of date.

**Forces.**

- A longer life in the cache means more hits and older data.
- A write must remove the cached copy, or readers keep seeing the old one.

**Solution.** Read from the cache and, on a miss, load from the store and cache the result with an expiry; on a write, update the store and evict the entry.

Requires: `arch.cache-expiry`.

### Arguments through a parser, with help and version (`cli-standard-arguments`)

**Applies** to every project with a command-line program.

**Problem.** Arguments read from the raw argument list by position break on the first unexpected order, give no help and no useful error, and every command does it a little differently.

**Context.** Any program people or scripts start from a shell.

**Forces.**

- Reading argv[1] is quicker to write than declaring an option.
- People expect short and long options, a -- that ends options, --help and --version, and they get them for free from a parser.

**Solution.** Declare every option, argument and subcommand to a well-established argument-parsing library, let it produce --help and --version, and never index the argument list by hand.

Requires: `arch.cli-parsed-arguments`, `arch.cli-help-and-version`. Leads to: `cli-exit-status`, `cli-output-streams`.

### Exit status that tells success from failure (`cli-exit-status`)

**Applies** to every project with a command-line program.

**Problem.** A program that prints an error and still exits with status zero tells every script, pipeline and CI job that it succeeded.

**Context.** Any command-line program, since a script or another program may run it.

**Forces.**

- The error message is visible to a person, so the missing status goes unnoticed until a script relies on it.
- Many distinct codes are more than most programs need; zero and non-zero are not.

**Solution.** Decide the exit status in one place, at the top of the program: zero on success, non-zero on any failure, with usage errors given the parser's own code.

Requires: `arch.cli-exit-status`.

### Results on standard output, diagnostics on standard error (`cli-output-streams`)

**Applies** to every project with a command-line program.

**Problem.** Errors and warnings printed to standard output end up inside the data a pipe or a redirect was meant to carry, and are hidden from the person at the terminal.

**Context.** Any command-line program whose output may be piped or redirected.

**Forces.**

- Printing everything one way is simplest.
- A consumer of the output cannot tell an error line from a result line.

**Solution.** Write the program's result to standard output and every error, warning and progress message to standard error.

Requires: `arch.cli-diagnostics-to-stderr`.

### No secrets as argument values (`cli-secrets-not-in-arguments`)

**Applies** to every project with a command-line program.

**Problem.** A password or token given as a flag value is visible to other users in the process list and is kept in shell history.

**Context.** A command-line program that needs a credential.

**Forces.**

- A --token flag is the obvious way to pass one.
- Process listings and shell history are readable long after the command ran.

**Solution.** Take no secret as the value of a flag; read it from a file named by a flag, from standard input, or from a prompt that does not echo.

Requires: `arch.cli-no-secret-arguments`.

### Machine-readable output on request (`cli-machine-readable-output`)

**Applies** only when a specification tags `pattern:cli-machine-readable-output`, and the project has a command-line program.

**Problem.** Scripts parse text written for people, and break whenever its wording or layout changes.

**Context.** A command whose output other programs consume.

**Forces.**

- People want readable output by default.
- Programs want a stable structure that does not change with the wording.

**Solution.** Keep human output as the default and offer a --json (or --format) option that prints the same result as structured data on standard output.

Requires: `arch.cli-json-output`.

### Colour only for a terminal, and never against NO_COLOR (`cli-colour-for-terminals-only`)

**Applies** only when a specification tags `pattern:cli-colour-for-terminals-only`, and the project has a command-line program.

**Problem.** Colour escape codes written into a file, a pipe or a log make it unreadable, and some people cannot or do not want to read colour at all.

**Context.** A command-line program that colours its output.

**Forces.**

- Colour helps a person scan output at a terminal.
- The same bytes are noise anywhere else.

**Solution.** Decide colour in one place: off when NO_COLOR is set to a non-empty value or the stream is not a terminal, with a flag that chooses explicitly.

Requires: `arch.cli-no-color`, `arch.cli-terminal-check`.

### Never wait for an answer that cannot come (`cli-safe-without-a-terminal`)

**Applies** only when a specification tags `pattern:cli-safe-without-a-terminal`, and the project has a command-line program.

**Problem.** A program that asks a question when no one is at a terminal hangs a script or a CI job until it is killed.

**Context.** A command-line program that prompts or asks for confirmation.

**Forces.**

- A prompt is friendly to a person.
- In a pipeline nothing will ever answer it.

**Solution.** Prompt only when standard input is a terminal; otherwise fail with a message naming the flag to pass, and offer a flag (--yes, --no-input or --force) that answers or skips every prompt.

Requires: `arch.cli-terminal-check`, `arch.cli-non-interactive-flag`.

### Layered configuration: flags over environment over config file (`cli-layered-configuration`)

**Applies** only when a specification tags `pattern:cli-layered-configuration`, and the project has a command-line program.

**Problem.** Settings scattered between ad hoc dotfiles, environment variables read anywhere and flags have no clear order, so no one can tell which value wins.

**Context.** A command-line program with settings a person wants to keep between runs.

**Forces.**

- A setting typed on the command line should win for that run.
- Dotfiles in the home folder pile up and are hard to find.

**Solution.** Resolve each setting in one order (flag, then environment variable, then the user's config file, then the default), binding environment variables through the parser and finding the config file in the user's config directory (XDG_CONFIG_HOME on Unix-like systems).

Requires: `arch.cli-env-binding`, `arch.cli-xdg-config`.

### Clean exit on Ctrl-C (`cli-clean-interrupt`)

**Applies** only when a specification tags `pattern:cli-clean-interrupt`, and the project has a command-line program.

**Problem.** A program interrupted part-way leaves temporary files, locks or half-written output behind, and the next run trips over them.

**Context.** A command-line program that writes files, holds locks or starts child processes.

**Forces.**

- The default on Ctrl-C is to die at once, which is right when there is nothing to undo.
- Cleanup that can hang makes Ctrl-C useless.

**Solution.** Handle the interrupt: stop promptly, tidy up within a time limit, let a second Ctrl-C force the exit, and exit with a status above 128 (130 for SIGINT by shell convention).

Requires: `arch.cli-interrupt-handler`.

### Saga (`saga`)

**Applies** only when a specification tags `pattern:saga`, and the project has services at least 2.

**Problem.** An operation that changes data in several services cannot use one database transaction, so a failure part-way leaves the services disagreeing.

**Context.** A business operation that spans two or more services, each owning its own data.

**Forces.**

- A distributed transaction across the services is unavailable, or too slow and fragile to use.
- Steps already done cannot simply be rolled back; they have to be undone by another action.
- Other requests can see the data between steps.

**Solution.** Run the operation as a sequence of local transactions, each publishing the event or command that starts the next, and give every step a compensating action that undoes it when a later step fails.

Requires: `arch.saga`. Leads to: `transactional-outbox`.

### Command and query responsibility segregation (`cqrs`)

**Applies** only when a specification tags `pattern:cqrs`, and the project has services at least 1.

**Problem.** One model that serves both reads and writes grows awkward for both when reads and writes need very different shapes or loads.

**Context.** A domain whose reads and writes differ greatly in shape, volume or rules.

**Forces.**

- Separate models are more code, and a read model may lag behind the writes.
- For simple data, a single model is easier and enough.

**Solution.** Handle requests that change state as commands, and requests that read it as queries, each with handlers of its own, so each side can be shaped and scaled for its job.

Requires: `arch.cqrs`.

### Event sourcing (`event-sourcing`)

**Applies** only when a specification tags `pattern:event-sourcing`, and the project has services at least 1.

**Problem.** Storing only the current state loses how it came to be, which some domains must be able to show or replay.

**Context.** A domain that needs a full history of changes: audit, rebuilding past states, or new views of old data.

**Forces.**

- Events once stored cannot be changed, so their shape must be versioned with care.
- Rebuilding state from many events is slow without snapshots.
- Reads usually need a separate, eventually consistent view.

**Solution.** Record every change to an entity as an event appended to its stream, never updated or deleted, and derive the current state by applying the events in order.

Requires: `arch.event-sourcing`.

### Database per service (`database-per-service`)

**Applies** only when a specification tags `pattern:database-per-service`, and the project has services at least 2.

**Problem.** Services that share a database are coupled through its tables: one cannot change its schema or scale its storage without the others.

**Context.** Two or more services, each meant to be built and released on its own.

**Forces.**

- Queries and transactions that span services become harder.
- More data stores are more to run.

**Solution.** Give each service a data store, or at least a schema, that only it reads and writes, and have other services reach that data only through the owning service's API or events.

Requires: `arch.database-per-service`.

### Backends for frontends (`backends-for-frontends`)

**Applies** only when a specification tags `pattern:backends-for-frontends`, and the project has services at least 1, a front end.

**Problem.** A front end that calls many services directly takes on their addresses, their formats and their authentication, and every change to them breaks it.

**Context.** A front end, often one of several kinds of client, served by several back-end services.

**Forces.**

- A backend per kind of client is another thing to build and run.
- Logic copied between those backends drifts apart.

**Solution.** Give each kind of front end a backend of its own that it alone calls, which gathers what that client needs from the services and holds its tokens.

Requires: `arch.backends-for-frontends`.

### Bulkhead (`bulkhead`)

**Applies** only when a specification tags `pattern:bulkhead`, and the project has services at least 2.

**Problem.** One slow dependency can take every thread or connection a service has, so calls that do not need it fail too.

**Context.** A service that calls several dependencies with different reliability.

**Forces.**

- Separate limits leave some capacity idle.
- Limits too small refuse work that would have succeeded.

**Solution.** Give calls to each dependency a limit of their own on how many may run at once, and refuse or queue calls beyond it, so a failing dependency uses up only its own share.

Requires: `arch.bulkhead`.

### Strangler fig (`strangler-fig`)

**Applies** only when a specification tags `pattern:strangler-fig`, and the project has services at least 1.

**Problem.** Replacing an old system all at once is risky, and its users cannot wait for a rewrite to finish.

**Context.** An existing system being replaced a piece at a time.

**Forces.**

- The facade must not become a bottleneck or a single point of failure.
- Old and new parts may have to share data while both run.

**Solution.** Put a facade in front of the old system that sends each migrated route to the new code and forwards everything else to the old system, until nothing is left to forward.

Requires: `arch.strangler-fig`.

### Paged collections (`pagination`)

**Applies** only when a specification tags `pattern:pagination`, and the project has services at least 1.

**Problem.** An endpoint that returns a whole collection gets slower and larger as the data grows, until it fails or exhausts memory.

**Context.** An API that returns lists whose length grows with use.

**Forces.**

- Clients that want everything must make more requests.
- Offset paging is simple but slow and unstable on large or changing data; cursors are harder to build.

**Solution.** Return every collection in pages of a bounded size, with a link or token for the next page, and never load a whole table to answer a request.

Requires: `arch.pagination`.

### Queue-based load levelling (`queue-based-load-levelling`)

**Applies** only when a specification tags `pattern:queue-based-load-levelling`, and the project has services at least 1.

**Problem.** Bursts of work sent straight to a service or a store can overload it, so requests fail or time out while it catches up.

**Context.** Work that can be done a little later than it is asked for, arriving in bursts.

**Forces.**

- The caller no longer gets the result in the same request.
- A queue that grows without limit only moves the overload.

**Solution.** Put the work on a durable queue and have consumers take it at the rate the service can bear, so bursts wait in the queue instead of reaching the service.

Requires: `arch.queue-based-load-levelling`. Leads to: `idempotent-consumer`.

### Sharding (`sharding`)

**Applies** only when a specification tags `pattern:sharding`, and the project has services at least 1, scale large.

**Problem.** One data store eventually runs out of room, throughput or connections for all of the data.

**Context.** Data and load too large for a single store, at large scale.

**Forces.**

- Queries across shards are slow and hard to keep consistent.
- A poor shard key leaves some shards hot and others idle, and is costly to change.

**Solution.** Split the data across several stores by a shard key, and route every read and write through one place that picks the shard from that key.

Requires: `arch.sharding`.

## Concepts

A pattern’s checks name concepts, never a framework. A binding, approved by a person, says what each concept is in one framework and how it is found; a concept no approved binding defines fails its check.

| Concept | Means | Example bindings |
| --- | --- | --- |
| `config-from-environment` | Settings that differ between deployments are read from environment variables, in one place. | angular, aspnet-core, axum, django, express, fastapi, go-http, ionic, nestjs, quarkus, react, spring-boot, vue |
| `layering` | Request handlers (controllers, routes) do not import the database client or repositories directly. | angular, aspnet-core, express, fastapi, go-http, ionic, nestjs, quarkus, spring-boot, vue |
| `injectable-unit` | Reusable logic is a unit the framework creates and injects. | angular, aspnet-core, fastapi, ionic, nestjs, quarkus, spring-boot |
| `state-store` | A feature's shared state lives in a store and changes only through its actions. | angular, ionic, react, vue |
| `ui-component` | A repeated piece of interface is a component that takes its data as inputs. | angular, ionic, react, vue |
| `health-endpoint` | The service answers a health check that looks at what it depends on. | aspnet-core, axum, django, express, fastapi, go-http, nestjs, quarkus, spring-boot |
| `auth-at-edge` | The gateway authenticates a request before routing it to a service. | none yet |
| `rate-limiting` | Requests are limited per client over time. | aspnet-core, axum, django, express, fastapi, nestjs |
| `circuit-breaker` | Calls to another service go through a breaker that opens after repeated failures. | aspnet-core, go-http, quarkus |
| `request-validation` | Every request body and parameter is validated against a schema on the server before use. | aspnet-core, axum, django, express, fastapi, nestjs, spring-boot |
| `session-renewed-on-login` | Logging in issues a new session identifier and ends the one used before it. | django, express, spring-boot |
| `session-timeouts` | Sessions end after a period of inactivity and after an absolute lifetime. | none yet |
| `sessions-ended-on-disable` | Disabling or deleting an account ends every session it holds. | none yet |
| `auth-event-logging` | Each login attempt, successful or failed, is logged with what kind of authentication it was. | django, express, fastapi, nestjs |
| `client-timeout` | Every client that calls another service over the network has a time limit. | angular, aspnet-core, axum, django, express, fastapi, go-http, ionic, nestjs, quarkus, react, spring-boot, vue |
| `retry-backoff` | Transient failures are retried a bounded number of times, with a wait that grows each time. | angular, aspnet-core, fastapi, go-http, ionic, quarkus, react, spring-boot, vue |
| `structured-logs` | Logs are written as machine-readable records to standard output, through a configured logger. | aspnet-core, axum, django, express, fastapi, go-http, nestjs, quarkus, spring-boot |
| `no-raw-print` | Application code logs through the logger, never by printing to the console directly. | angular, aspnet-core, axum, django, express, fastapi, go-http, ionic, nestjs, quarkus, spring-boot, vue |
| `graceful-shutdown` | On the stop signal the process finishes the work in progress before it exits. | aspnet-core, axum, express, go-http, nestjs, quarkus, spring-boot |
| `trace-propagation` | A trace context is started for each request and passed on every outgoing call. | aspnet-core, axum, django, express, fastapi, go-http, nestjs, quarkus, spring-boot |
| `idempotency-key` | An unsafe request carries a key the server uses to recognise and answer a repeat once. | angular, aspnet-core, axum, django, express, fastapi, go-http, ionic, nestjs, quarkus, react, spring-boot, vue |
| `repository` | Data access lives in repositories; no other code queries the store directly. | aspnet-core, express, fastapi, go-http, nestjs, quarkus, spring-boot |
| `outbox` | Outgoing messages are written in the same transaction as the change, and a relay publishes them. | aspnet-core, spring-boot |
| `idempotent-consumer` | A consumer records each message it has handled and skips a message it has seen. | none yet |
| `api-version` | Every route of the API carries a version. | aspnet-core, axum, django, express, fastapi, go-http, nestjs, quarkus, spring-boot |
| `cache-expiry` | Every cached entry expires. | aspnet-core, django, nestjs, quarkus, spring-boot |
| `cli-arg-parser` | Command-line arguments are declared to an argument-parsing library; no code reads the raw argument list by position. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-help-version` | The program answers --help and --version through its argument parser. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-exit-status` | The exit status is set explicitly in one place: zero on success, non-zero on failure. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-diagnostics-to-stderr` | Errors and warnings are written to standard error, never to standard output. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-secret-not-in-flag` | No flag or option takes a password, token or other secret as its value. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-json-output` | The program offers a --json or --format option that prints its result as structured data. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-no-color` | Coloured output honours the NO_COLOR environment variable or a flag that turns colour off. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-terminal-check` | Before prompting or styling, the program checks whether the stream is a terminal. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-non-interactive-flag` | A flag such as --yes, --no-input or --force answers or skips every prompt. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-env-binding` | Options can be set from environment variables through the parser, and a flag on the command line wins over them. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-xdg-config` | The config file is looked up in the user's config directory (XDG_CONFIG_HOME on Unix-like systems), not a hard-coded dotfile. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `cli-interrupt-handler` | The program handles Ctrl-C (SIGINT) to stop and clean up rather than dying mid-write. | clap, cli11, cobra, commander, picocli, system-commandline, typer |
| `saga-compensation` | Each step of an operation spanning services has a compensating action that undoes it if a later step fails. | aspnet-core, quarkus, spring-boot |
| `command-handlers` | Requests that change state are handled as commands, by command handlers. | nestjs, spring-boot |
| `query-handlers` | Requests that read state are handled as queries, by query handlers apart from the command handlers. | nestjs, spring-boot |
| `event-sourced-state` | State changes are appended as events to a stream, and current state is rebuilt by applying them. | aspnet-core, spring-boot |
| `private-datastore` | Each service reads and writes a data store, or schema, of its own, and no service queries another's. | none yet |
| `frontend-calls-own-backend` | The front end sends its requests only to its own backend, on its own origin; no absolute service URL is written in its code. | angular, react, vue |
| `concurrency-limit` | Calls to a dependency run within a limit of their own on how many may run at once. | aspnet-core, go-http, quarkus, spring-boot |
| `migration-facade` | A facade routes migrated paths to the new code and forwards every other request to the old system. | aspnet-core, express |
| `paged-collections` | An endpoint that returns a collection returns one page of bounded size, never the whole collection. | django, quarkus, spring-boot |
| `queued-work` | Work that may wait is put on a durable queue and taken by consumers at their own rate. | aspnet-core, django, express, fastapi, nestjs, quarkus, spring-boot |
| `shard-routing` | Every read and write reaches the data through one routing point that picks the shard from the shard key. | spring-boot |

