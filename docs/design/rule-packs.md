# Rule packs: holding work to published standards, not to the agent's own tests

**Status: written down from a conversation with the owner on 2026-12-19, and
built on the branch `feature/rule-packs` the same day.** What was built, and
what was not, is under [What was built](#what-was-built).

## What it is for

An agent that writes the code and also the tests for it grades its own
homework. A password check it writes may accept seven characters, and the
test it writes beside it will agree. A proof that the code matches its
specification does not help when the agent wrote the specification too: it
proves the code does what the agent said, not that what it said was any good.

The bar has to come from outside the agent: OWASP's Application Security
Verification Standard (ASVS), NIST SP 800-63B, published architecture
patterns. The agent never writes the bar it is judged against.

## What must stay true

1. **The runner owns the verdict.** Rule packs are data. A plain runner, with
   no model in it, judges them: the same input gives the same verdict. An
   agent may read a pack and be told why a check failed; it cannot edit a
   pack that counts, skip a rule or mark one passed.
2. **It is invoked by the flow, not by the agent.** The gate sits in the loop
   file. lilcaddie judges it when the phase is judged. If it is optional, it
   is skipped.
3. **It fails closed.** A check that crashes, times out or cannot be run is a
   failure, never a skip.
4. **The obligations are fixed early.** When the specification is done, a
   plain resolver turns its tags into a list of obligations, and that list is
   recorded in the ledger. Later phases may add to it, never drop from it,
   unless a person signs the drop.
5. **Skipping is allowed, never silent.** A rule that fires but does not fit
   is marked not applicable by a person, with a reason, in the ledger.
6. **Everything a run was judged by is on the record**: which packs, which
   version of the library, which version of ASVS, and each result.

## The pieces

### Controls, with ids of our own

A control is one rule, with a stable lilcaddie id such as
`auth.password.min-length`. Packs only ever name controls by that id.

### One crosswalk table

The crosswalk maps each control to the outside world: ASVS 5.0.0 says 6.2.1;
NIST SP 800-63B revision 4 says 3.1.1.2; CWE says 521. When ASVS renumbers,
as version 5 did, the crosswalk gets new rows and no pack changes. It stays
one table: no translation engine.

### Packs

A pack groups controls and is pulled in by a capability tag. ASVS's chapters
are ready-made pack boundaries: authentication, session management, web
frontend security, file handling. There are three kinds:

| Kind           | Says                                      | Written by                                              |
| -------------- | ----------------------------------------- | ------------------------------------------------------- |
| `security`     | What the code must do (ASVS, NIST)        | lilcaddie's library                                     |
| `architecture` | How it is shaped (patterns)               | lilcaddie's library                                     |
| `business`     | Rules no standard knows: refunds, scoring | the project, and counted only once a person approved it |

### Patterns, written once and language-free

A pattern is a small JSON record in the style of a pattern language: the
problem, the context, the forces, the solution, what it requires, and which
patterns it leads to ("API gateway" leads to "circuit breaker"). It requires
**concepts** ("a reusable injectable unit", "a feature-level state store",
"configuration from the environment"), never framework terms. JSON is the
truth; Markdown is generated from it for people.

Patterns apply on real signals from the project's profile (how many
services, whether there is a front end), not because they exist: a small
CRUD application is not given a message bus.

### Bindings: what a concept means in this framework

A binding file says, for one framework, what each concept is
("reusable unit" is an `@Injectable()` provider in Nest, a `@Component` or
`@Service` in Spring), how to scaffold one, and the check that finds it. The
check lives on the checker's side: if it lived in the agent's own files, the
agent would be grading itself again.

The agent drafts bindings in a **bind** phase. Every check comes with
known-good and known-bad samples, and lilcaddie rejects a check that cannot
tell them apart. A person approves the file once; lilcaddie records its
hash. A binding that changes afterwards counts for nothing until a person
approves it again.

### The language-neutral checks

The rules never know which language they test. A check is one of:

| Check     | What the runner does                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `grep`    | Reads files for a pattern that must be present or absent: "no MD5 for passwords" reads the same everywhere                      |
| `cases`   | Sends cases as JSON lines to the project's **adapter**, a 50-line shim that calls the real function                             |
| `http`    | Sends a request to the running service and checks the status, headers and body                                                  |
| `concept` | Runs the check the approved binding gives for that concept                                                                      |
| `command` | Runs a command, in a binding or a project's own pack, each approved by a person: Semgrep, dependency-cruiser, ArchUnit, Konsist |

### The spec's tags, and a backstop

The specification lists its capabilities under a `## Capabilities` heading:
`handles-passwords`, `has-sessions`, `serves-http`, `accepts-uploads`,
`pattern:api-gateway`. The trigger is dumb on purpose: an explicit tag, not
a model guessing what applies.

Behind it, a scanner looks at the code the run changed for signals: a
bcrypt import, a password field, `multer`. If it finds a capability the
specification never tagged, that fails too, so nothing gets past by not
mentioning it.

### The risk profile

Set once, in `.lilcaddie/standards/profile.json`: `prototype`, `internal`,
`public` or `regulated`, the sensitive data held (money, health, identity),
and the signals patterns go by.

Security is held high by default: **ASVS level 2 everywhere, even behind a
VPN**, level 3 when the project is regulated or holds money, health or
identity data. A lower level counts only when a person has recorded it, with
a reason. Architecture scales with the signals instead.

### The data, seeded into the store

The library ships as a data-only package, `@lilcaddie/standards`, with ASVS
5.0.0's ids, levels and chapters as a pinned catalogue. When a gate first
uses a library version, lilcaddie copies it into SQLite, rows never edited,
and records its hash. A run is judged by the library version its
obligations were first resolved with, read back by hash, so an upgrade of
lilcaddie mid-run changes nothing, and an old run can be judged again with
the same answer.

Upgrading ASVS is deliberate: the library's own check refuses a crosswalk row
that names a requirement the catalogue does not have, or at another level.
A person can import OWASP's full JSON export with
`lilcaddie standards import-asvs <file>`, and the check runs against that.

## In a run

```
spec phase      standards gate, stage "resolve"
   │  read ## Capabilities, profile, library, approved project packs and bindings
   │  → obligations manifest, hashed into the gate's evidence (the ledger)
   ▼
plan            the agent reads the obligations (standards_obligations): the bar, up front
   ▼
architecture    the agent tags the patterns its design uses; standards gate, stage "resolve"
   │  resolve again: what the patterns require joins the manifest
   ▼
plan audit, tests, build     the obligations again: audited, tested, built to
   ▼
verify phase    standards gate, stage "enforce"
   │  resolve again: nothing dropped without a person's signature
   │  backstop over the run's changes
   │  run every obligation's checks; a failure names the control and its citations
   ▼
the ledger      which packs, which library hash, which ASVS, each result
```

What a person does, each from their own terminal (refused inside an agent's
process):

```sh
lilcaddie standards init --profile public --sensitive identity --services 2 --frontend
lilcaddie standards approve .lilcaddie/standards/bindings/nestjs.json --reason "Read each concept and its samples."
lilcaddie standards not-applicable files.type-checked --reason "No upload reaches a decision: files are stored, never read."
lilcaddie standards not-applicable capability:handles-passwords --reason "The word is in a log message; no password is handled."
lilcaddie standards drop auth.password.breached-refused --run r_... --reason "Passwords moved to the identity provider."
lilcaddie standards lower --level 1 --reason "A throwaway prototype that never holds real users' data."
lilcaddie standards revoke s_...
```

## What was considered and left out

- **A live database rules are added to.** A database you keep editing is
  where determinism dies: same run, different day, different verdict. The
  package is the source of truth; the store holds copies by hash.
- **Rule packs per framework.** Too many to write. Patterns are written once;
  a binding per framework is a page, drafted by the agent and approved by a
  person.
- **Waivers for standards findings.** One way to set a rule aside is enough:
  `not-applicable`, per control, with a reason.
- **Running an agent-written command before approval.** In the sandbox, gate
  commands run on the host. A binding's `command` checks and its adapter run
  only once a person has approved its hash; before that, only its `grep`
  checks are tried against their samples.

## What was built

Everything above, with these limits, each said where it applies:

- The library's ASVS references were read from OWASP's repository at tag
  `v5.0.0` on 2026-12-19, and its NIST references from SP 800-63B revision 4
  §3.1.1.2. The shipped catalogue holds only the requirements the library
  cites, by id, level and chapter: not their text, which is CC BY-SA 4.0.
- No CWE is cited where MITRE marks the entry deprecated or discouraged for
  mapping (CWE-613, 20, 693, 400).
- Example bindings ship for Angular, Ionic, React and Vue on the front end; NestJS, Express, FastAPI, Django, Spring Boot, Quarkus, ASP.NET Core, Axum (Rust) and Go's net/http on the back end; and for clap (Rust), cobra (Go), picocli (Java), CLI11 (C++), System.CommandLine (.NET), Typer (Python) and commander (Node) for command-line programs. Each was drafted
  from the framework's current documentation and proven on its own good and
  bad samples; a concept that no line-by-line check could honestly find was
  left out of that framework's binding rather than checked weakly. No
  example defines `auth-at-edge`, `session-timeouts`,
  `sessions-ended-on-disable`, `idempotent-consumer` or `private-datastore`
  yet; a project that
  needs one drafts it in a `bind` run. `docs/standards/library.md` lists
  which example defines what.
- `detect` in a binding says how to recognise its framework; nothing reads
  it yet. Go's matches any module on Go 1.22 or later, since `net/http` is
  in the standard library.
- The file walk skips `.git`, `.hg`, `.svn`, `node_modules`, `.turbo`,
  lilcaddie's own state and any folder that is another checkout, and nothing
  else, so bindings for
  Python, .NET and Go exclude their own virtual environments and build
  folders (`.venv`, `bin`, `obj`, `vendor`) in each check.
- Command-line programs have a pattern family of their own, taken when the
  profile says `cli` (`lilcaddie standards init --cli`): parsed arguments
  with help and version, a meaningful exit status, diagnostics on stderr and
  no secrets in arguments for every one; machine-readable output, colour
  only for terminals, no prompts without one, layered configuration and a
  clean interrupt only when tagged. They cite the Command Line Interface
  Guidelines (CC BY-SA 4.0, paraphrased), POSIX.1-2024's utility
  conventions, the GNU Coding Standards, NO_COLOR, the XDG Base Directory
  Specification and CWE-214. Existing service concepts such as
  `no-raw-print` are wrong for a program whose job is to print, so the CLI
  patterns have concepts of their own.
- Beside the command-line family, the library has twenty-nine patterns. Eleven were added after a survey of
  microservices.io, the Azure and AWS pattern catalogues, Fowler's
  enterprise patterns, The Twelve-Factor App and the IETF's Idempotency-Key
  draft: timeouts on outbound calls, retry with backoff, structured logs,
  graceful shutdown, distributed tracing, repository, idempotency keys,
  transactional outbox, idempotent consumer, API versions and cache-aside.
- Ten more were first left out and then added, all tagged and none
  automatic, since each is a decision to build something large: saga, CQRS,
  event sourcing, database per service, backends for frontends, bulkhead,
  strangler fig, paged collections, queue-based load levelling and sharding
  (large scale only). Saga leads to the transactional outbox, and
  queue-based load levelling to the idempotent consumer, as their sources
  say they need. Their bindings show the mechanism, not that it is used
  everywhere: a saga step with a compensation, a query handler beside the
  command handlers, an event-sourcing handler, a concurrency limit, a
  forwarding facade, a consumer, a routing data source. Paged collections
  is the exception, refusing Spring Data's `findAll()` and Panache's
  `listAll()` with no page. Database per service has no example binding: no
  line of one service can show that another does not share its database,
  so a project that tags it states how in a `bind` run. Backends for
  frontends is bound for React, Angular and Vue (no absolute service URL in
  the front end's code) but not for Ionic, whose apps have no origin of
  their own to call.
- Checks read one line at a time, so a binding's check looks for a mark that
  fits on one line: a setting, an annotation, a call. Some are weak by
  nature. React's retry check only refuses a fixed delay or endless
  retries, and an idempotent consumer can only be proven by a project's own
  `command` check that delivers a message twice.
- The adapters shipped are for Node (JavaScript and TypeScript) and Python.
  For Rust, Java, Kotlin and Go the protocol is described, not shipped.
- `http` checks need the service to be running; lilcaddie does not start it.
  A service that cannot be reached fails the check.
- A check that cannot be judged (no approved binding, no adapter, an endpoint
  the binding does not name) fails the gate as well, saying what it needs.
- The flows that change what an application does have standards gates:
  `feature`, `task`, `quick`, `bug`, `migration`, `tech-debt`, `incident` and
  `security`. `perf` and `testing` have none, though a faster algorithm or a
  test can break a rule too: the next run that changes the code finds it.
- A rule the code broke before a run began holds that run up at its last
  gate. The agent is told to look before it changes code, so that a person
  can decide early; nothing checks that it looked.
- Patterns are tagged at the architecture phase, not in the specification
  phase: a specification says what, never how, so the design is where a
  pattern is chosen. `migration` and `tech-debt` tag them in their plan. The other flows have no such phase and are not told to tag any.
- Those flows' standards gates take a project up only when it has
  `.lilcaddie/standards/profile.json`; without one they pass and say so. A
  loop of a project's own can require it (`requireSetup`, the default).
- The profile is a file in the repository, and it counts only as a person
  approved it, by its hash: `standards init` records that approval, and an
  edited profile needs approving again, since an agent could otherwise lower
  the level or drop the signals by editing it. Once a person has approved a
  profile, or a run has resolved under one, removing it fails the gates
  instead of taking the project out of rule packs. A level lower than the
  risk calls for still needs its own sign-off.
- A binding's approval covers the files its adapter runs, listed under
  `adapter.files`: an adapter rewritten after the approval could answer the
  library's cases with whatever they expect.
- An `absent` check that matches no file is not judged, rather than passed:
  a binding whose paths do not fit the project's layout would otherwise pass
  every "must not appear" rule having read nothing. A good sample made only
  of a file its check excludes proves nothing, and the examples have none.
- A check reads at most 50,000 files, the tree walked once for each judging.
- A project's own pack may hold `command` checks; they run at verification
  only once a person has approved the pack's hash, and on the host, as a
  `command` gate does.
- The backstop's signals are fixed patterns, and can be wrong. A person
  clears a wrong one with `not-applicable capability:<tag>`.
- It has not been tried in a real harness session.
