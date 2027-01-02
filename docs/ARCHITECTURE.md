# lilcaddie architecture

This document describes the whole design and is explicit about how much of it
exists. Every section carries one of three labels:

| Label        | Meaning                                                              |
| ------------ | -------------------------------------------------------------------- |
| **BUILT**    | TypeScript in `packages/` or `apps/`, passing build, lint and tests. |
| **DESIGNED** | Described here; no code implements it.                               |
| **PLANNED**  | Decided in outline only. No code, not even a draft.                  |

Only **BUILT** sections describe behaviour you can rely on today.

## 1. The idea

An agent harness runs a loop: prompt, act, stop. "Loop engineering" is deciding
what happens around that loop — what the agent is told on entry, what must be
true before it may stop, what happens when it is not, and what comes next.

Harnesses keep that state inside themselves, so it dies with the session and
cannot be shared between tools. lilcaddie keeps it in one SQLite file next to the
repository instead. The harness becomes a replaceable worker; the loop, its
gates, its memory and its history live outside it.

Four properties drive every decision below:

1. **External** — state is in SQLite, not in a harness. Any harness can resume it.
2. **Deterministic where it counts** — gates, routing and artifacts are computed
   from recorded facts. No model is asked whether work is finished or what comes
   next.
3. **Bounded** — autonomy is real but every loop has budgets, and irreversible
   choices wait for a human.
4. **Auditable** — every state change is an event in a hash-chained ledger built to show an edit.

## 2. The state store — BUILT

`packages/core/src/store`. One SQLite file, by default `.lilcaddie/state/lilcaddie.db`.

**The ledger.** `events` is an append-only log. Each row stores the hash of the
previous row:

```
hash(n) = sha256(hash(n-1) + "\n" + canonical({seq, run_id, kind, actor, payload, created_at}))
```

- Append-only is enforced by the database: `BEFORE UPDATE` and `BEFORE DELETE`
  triggers abort any change to `events`, whatever process issues it.
- `verifyChain` walks the log and reports the first edited row or sequence gap,
  so tampering that bypasses the triggers is still detected.
- The chain shows its events agree with each other, not that they are the
  events there used to be: whoever can write the file can rebuild it whole.
  `ledgerTip` gives the head hash and `findAnchor` finds one kept earlier, so
  a head stored where the store's writers cannot reach — a commit, a report —
  anchors the history up to it.
- What only a person may do can be signed (`engine/signing.ts`). With a key
  under their home directory, `approve`, `reject`, `break-glass`, `repin`,
  `waive`, `waiver` and the rule-pack sign-offs of `standards` carry an Ed25519 signature in the event's payload, made over the action and
  the hash of the event before it, which is meant to keep it from being altered or moved. The
  `events` table is unchanged. Verification trusts only the public keys in
  `.lilcaddie/approvers.json`, which is in git and is part of what a run pins.
  Such an action on a run also records `runHistory` in its payload
  (`withRunHistory`): the SHA-256 of the hashes, in order, of every event of
  the run before it, activity aside. It is recorded signed or not, and
  inside what a signature covers, so an earlier event of the run cannot be
  left out or changed without the action no longer standing where it was
  made. Events recorded before this carry none, and are read as before.
  Signing is opt-in, and a key that exists but cannot be used stops the
  action rather than letting it go unsigned. The key file is readable by
  any process running as that user, an agent included, so what a signature
  shows depends on the passphrase. With one, the file is encrypted, and
  the passphrase is taken only from a terminal (`CliIo.secret`, never an
  option or a variable): a signature shows someone typed it. Without one,
  it shows only that the key was used. Neither holds against an agent that
  can watch the terminal or replace the program; that needs the agent kept
  off the machine, in the sandbox (§9).
- The bytes that are hashed come from `canonicalJson`, pinned by golden
  vectors. It refuses a value JSON would silently change (`NaN`, `Infinity`,
  a `Map`, a `Set`) instead of hashing it as something else.
- An optional idempotency key makes a replayed append a no-op.
- `appendEvent` only accepts a transaction handle, so it cannot be called
  outside one. (A compile-time test proves the database handle is rejected.)

**Projections.** `cursors`, `runs`, `gate_results`, `decisions`, `approvals`,
`evidence`, `break_glass`, `outputs`, `memories`, `artifacts`, `waivers`,
`standard_signoffs`, `standard_documents`, `work_items`, `checkout_claims`,
`file_reservations`, `would_be_refusals` and `run_sessions` are current-state views of the
ledger. The rule: a mutation writes its event and its projection in the same
transaction. The engine (§4) is what writes them.

**Schema management.** The Drizzle schema (`schema.ts`) is the source of truth;
row types are inferred from it and migrations are generated from it. The
triggers and the FTS5 index are a hand-written custom migration, applied by the
same migrator.

**Journal mode: DELETE, not WAL.** WAL keeps a shared-memory file that every
process using the database must map, which SQLite documents as unsupported
across machines and network filesystems. A repository bind-mounted into a
Docker Desktop container is exactly that situation, and the sandbox (§9) is a
requirement. lilcaddie writes tens of times a minute, so it does not need WAL's
concurrency. `LILCADDIE_JOURNAL=wal` opts in for native-only use. _This reverses
the WAL recommendation in the earlier cutlery research, for that reason. The
cross-container behaviour itself has not been tested here._

**Sandbox exclusivity.** While a sandbox owns the store it writes a marker
file. A host process that finds a marker with a live owner refuses to open the
store (`E_SANDBOX_OWNED`); a stale or malformed marker is cleared.
`lilcaddie sandbox run` writes it (`claimStoreForSandbox`) and removes it on
every path. Built and tested. The marker guards against accidents, not
against the agent: inside the container the owner's process id means
nothing, so a lilcaddie run there without `LILCADDIE_SANDBOX` set clears it.

**Trust follows a worktree, from the trusted side.** What a person agrees
to with `lilcaddie trust` is kept by repository path, so a new worktree would
be asked about again although nothing in it differs. It is not: a checkout
that a trusted repository's own `git worktree list` names is taken as agreed to
(`vouchedFor` in `project/trust.ts`). The checkout's own git is asked first,
and only says which trusted repositories to ask, at most 20: the paths it
gives are compared as text and never opened. The trusted repository's answer
decides, so a clone that calls itself a worktree of something is not believed.
Two agreements follow a worktree this way, each kept apart. The one to the
definitions follows only where they have the digest that was agreed to. The one
to the project's own lint and typecheck commands follows whatever the commands
say there. A checkout with an agreement of its own is judged by that one.

**What is run is what was agreed to.** `takeDefinitions` (`project/trust.ts`)
opens each file of the definitions once and gives its bytes with the digest of
them all, and `loadProject` makes the loops, settings, templates and gates from
those bytes alone. Before a definition is used, `loadedProblem` asks two
things: that a person agreed to the digest that was loaded, and that the disk
still holds it. `recordTrust` refuses, and keeps no agreement, where a file
cannot be read or where the files are no longer the ones the person was shown.
It also refuses where any of the definitions is a link, or one of the six folders
that hold them: `loops/`, `gates/`, `artifacts/`, `skills/`, `commands/` and
`gate-tests/`. `.lilcaddie` itself is not looked at for being a link; what changes
behind it is noticed all the same, for the digest is of what is read there. It
refuses too where a folder inside `skills/`, `commands/` or `gate-tests/` holds a
`.git` or is one the walk never enters: the person was not shown what is in
there. One of those folders, or a file of settings such as `config.json`, that is a
link itself is named alone, and what it leads to is not read. Skills, commands and
the cases of `gate test` are taken from the same reading (`definitions.text`), never from the disk again.
`loadProject` refuses a project, naming the link, where `loops/`, `gates/`,
`artifacts/` or a file of settings is one, which would else count as empty or
missing, and where a loop, an artifact's definition, its template or a gate is one,
because its target is not among the files agreed to. A link at or below `skills/` or
`commands/` stops `lilcaddie sync` instead, and one in place of `approvers.json` also
stops the enrolling of a key (`loadApprovers`), which loads no project.

A phase's documents are rendered before its gates are judged (`judge` in
`engine/advance.ts`), because a gate may read them. So where a gate's command is
refused after that, no gate result is recorded and the run does not move, but the
documents and their `artifact.rendered` events stay. Where nobody has agreed when
the judging begins, nothing is rendered either.

**The work queue** (`packages/core/src/work`) is a projection like the
others: `work_items`, written with its `work.*` event. It stands before
runs. Work an agent files is a proposal until a person accepts it, because
its goal is what the next session is told to do; a claim is a lease taken by
compare-and-swap that runs out; and work is marked done on a completed run
of the same store, or by a person. BUILT; no agent has yet taken work from
it.

**A run's record can leave its store** (`engine/bundle.ts`). A bundle is
the ledger events of one run, each with its hash and the one before it,
without the activity record. `verifyBundle` recomputes every hash with the
ledger's own `eventHash`, checks the order and the run's outcome, and checks
each human action's signature against the approvers of the project that is
reading, never the bundle's. A human action is an event of a kind in
`HUMAN_EVENT_KINDS` (`engine/signing.ts`, the only kinds `emitHuman`
writes); `waiver.recorded`, which an agent records too, is one unless its
payload says `agent: true`, so one that says neither is asked for a
signature. Of that payload only `agent` is looked at, not its state: one
that says `agent: true` is asked for no signature in any state, also a
state the engine never writes for an agent. It holds the run's loop, loop hash, goal
and start time to the run's first event (the start may be up to a minute
before it, never after), and the ledger head the bundle names to its last
event where the two share a number. The run's status is checked in one
respect, that it is `completed` exactly when a `run.completed` event is
there; its end time is not checked. For each human action that carries
`runHistory` it compares the digest with a running one of the hashes of the
bundle's events before it (`runningHistory`), which are the same events,
since a bundle leaves out only activity: a difference means an event before
it is missing or changed. An action from before `runHistory` carries none
and is not a problem by that alone.

A bundle may carry `origin`, a seal (`engine/origin.ts`): the id and public
key of the checkout that exported it, and that key's Ed25519 signature over
a labelled message: the canonical JSON of `{seals: "lilcaddie.bundle",
digest}`, where the digest is the SHA-256 of the canonical JSON of the
bundle without `origin`, so the signature stands for nothing else. A
checkout's key is made on first use and kept beside its store, in the
folder the store's file is in (`state/checkout.key`, written with mode
0600; Windows ignores the mode, so there the folder's own permissions are
what protect it). `Engine.exportBundle`
seals only when asked, as the `bundle export` command does; a record kept in
git (`attachRun`) is not sealed, so its bytes are what they were. A seal
that does not verify is always a problem. One that verifies is reported in
the verdict as `origin`: the checkout's id, and the name this project
enrolled its key under in `.lilcaddie/origins.json`, or null.
`Engine.verifyBundle` reads that file only for a bundle that is sealed or
where `requireOrigin` is set, so a malformed one is refused
(`E_INVALID_DEFINITION`) and one that cannot be read is refused (`E_STORE`)
there, and neither stops any other verification; a missing file is no
checkouts known. The seal
covers what `runHistory` cannot: events after the last human action, and a
bundle with none. Those are covered by nothing else, and only where the
reader requires the seal: taking a bundle in (`importBundle`,
`finishWorkOnBundle`, `takeDrivenBundle`) verifies with no requirement. It
is the checkout's word, made by whatever runs there, and not a person's. `bundleSchema` is strict, so a lilcaddie from before
`origin` refuses a sealed bundle.

The verdict says what holding proved (`proved`): `approvals` when this
project enrolls an approver, the bundle holds at least one human action and
an enrolled key signed every one; otherwise `consistency`, which anyone can
produce. Where the bundle does not hold, `proved` is null. An unsigned bundle still holds where no approver is enrolled;
`verifyBundle` takes `requireSigned`, which makes each human action no
enrolled key signed a problem there too, and `requireOrigin`, which makes a
bundle with no seal, or one sealed by a checkout this project does not
know, a problem. `parseBundle` refuses, as `E_INVALID_INPUT`, text larger
than `MAX_BUNDLE_BYTES` (33,554,432 bytes as UTF-8), and, by a walk that
does not recurse, made before anything that does reads the value: a value
more than 64 levels deep, any object with a `__proto__` key, and a number
that is not finite (JSON's `1e400` is read as infinity).

An import is one `run.imported` event with the bundle's digest; the run's
events are not copied into this chain, which could not hold them. A bundle shows its events agree with each other, not
that they happened: that is why work is closed on one by an agent only
where an enrolled person's signature is in it. BUILT; no bundle has crossed
machines, and no seal has been checked on a machine other than the one that
made it.

**A run's record can travel in git** (`orchestrator/git_record.ts`,
`engine/attach.ts`, `engine/claims.ts`). Three parts, each behind a command
a person runs:

- _The claim._ A commit names its run with one line in its message,
  `LilCaddie-Run: <run-id>`. It is added by a step in git's own
  `prepare-commit-msg` hook (`packages/harness/src/git_claim.ts`), written
  only by `lilcaddie claim on`, which is human-only. The step runs a hook
  that was there first, then `lilcaddie claim add "$1"` by this
  lilcaddie's full path, and exits 0 whatever happens: a hook of lilcaddie's
  fails open. `claim add` takes the file's name as outside data and touches
  only a file inside the repository's git folder, of at most a megabyte.
  The line itself is added by `git interpret-trailers`. A hooks folder
  outside the git folder (`core.hooksPath` at a tracked folder) is refused.
  This is the one place lilcaddie writes inside `.git`, and its own git
  calls still run with hooks switched off.
- _The record._ `attachRun` takes a completed run, appends one event,
  `run.attached`, naming the commits from the run's starting commit to
  `HEAD` (at most 500), exports the bundle in the format it already has,
  and stores its canonical JSON with `git hash-object -w --stdin`, pointing
  `refs/lilcaddie/runs/<run-id>` at the blob with `git update-ref`. These
  are the second and third git writes lilcaddie makes; like the first
  (`git worktree add`) they are refused behind the sandbox's runner, and
  the ref's name is built only from a parsed run id. No branch moves and
  no file is added to one. If the git write fails after the event was
  appended, the store is whole and the attach is run again; a second
  attach appends a second event and the last one is the one read.
- _The check._ `verifyClaims` reads the commits of a range (refused past
  1,000, and where git cannot resolve it; the range is passed after
  `--end-of-options` and never reaches a shell), takes the run ids each
  message claims, and judges each claimed run's record once: `missing`
  with no ref; `invalid` where the blob is over 32 megabytes (asked of git
  before it is read), is not a bundle, is of another run, does not pass
  `verifyBundle`, is of a run that is not completed, or holds a person's
  action no enrolled approver signed; otherwise `verified` for a commit the
  last `run.attached` names and `unnamed` for one it does not. It writes
  nothing, and `bundle check` leaves no line in the activity record.

A claim is the commit's own word; the record naming the commit is what
binds the two. `unnamed` fails only with `--strict`, because a rebase or a
squash changes a commit's id. `lilcaddie ci` is unchanged: it judges a
change with gates and reads no record, and a CI job calls both. BUILT;
tried with real repositories on one machine, never pushed to a remote.

## 2a. The activity record — BUILT

The ledger above records what **changed**. The activity record is what was
**attempted**: every MCP tool call and every CLI command, including the ones
that failed and the ones that changed nothing. It is the only place a refused,
rejected or failed call appears at all.

Each call is a ledger event (`activity.recorded`), so the record is
append-only and hash-chained, with an `activity` table beside it for
querying. A record holds the source (`mcp`, `cli` or `harness`), the tool or command
name, its arguments (bounded), who made it, how long it took, the run that was
live at the time, and — if it failed — the error code and message.

- **MCP calls are recorded at the transport, not in the handlers.** The SDK
  rejects arguments that do not fit a tool's schema, and calls to tools that
  do not exist, before any handler runs. Watching the transport records those
  too.
- **A call is recorded even when the project cannot be loaded.** Recording
  opens the store on its own, so a broken definition — exactly when an error
  most needs recording — does not prevent it.
- **Recording never changes the outcome of the call.** If it fails, the call
  is still answered, and the failure is reported: on stderr by the MCP server,
  and to the user by the CLI. The record can have a gap; it cannot have a
  silent one.
- **"Not yet" is not an error.** Gates failing is an answer. Only a call
  that could not do what was asked is recorded as failed.
- `--help` is not recorded, and nothing is recorded where there is no
  project.

Read it with `lilcaddie activity` (`--errors`, `--tool`, `--source`, `--run`)
and `lilcaddie activity summary`, or through the `ledger_query` tool with kind
`activity.*`.

**A harness's own tool calls** — the agent's shell commands, file reads and
edits — never pass through lilcaddie's tools. They are recorded, with source
`harness`, only when that harness's post-tool hooks are installed (§8).
Without the hooks the record holds lilcaddie's own tools and commands and
nothing else. A harness does not report how long a tool took, so those
records carry a duration of 0.

## 2b. Records sent to a Clubhouse server — BUILT, THE SERVER TESTED AGAINST POSTGRESQL, NOT RELEASED

A checkout can send the records of its runs to its organisation's Clubhouse
server (`apps/clubhouse-api`, with the page in `apps/clubhouse-web`). The two
sides share no code. They share examples that lilcaddie generates, in
`packages/testing/records`, and both suites are held to them.

- _What leaves._ `packages/core/src/forward` makes a `lilcaddie.record/1` from
  a run's events at one of two levels. `full` is every event as the ledger has
  it, and the goal. `results` cuts each payload to the fields `KEPT_FIELDS`
  names; a field without an entry stays on the machine. Both carry each
  event's actor, time and ledger hash, and neither carries the activity log.
  The hash is over the withheld text too, so a guess at a short one can be
  confirmed with it.
- _A run's documents._ They are no part of a record, which stays as it is. Where
  a person switched them on, `document_set.ts` makes a `lilcaddie.documents/1`
  of the files `runDocuments` names, the rule the local viewer lists them by, and
  `send.ts` posts it once the server took the record, signed as the record is.
  A set the server took already is not sent again. The server keeps the latest
  set of a run in tables of its own, within the same quota, and gives it to
  whoever may see the run
  ([`docs/features/clubhouse-run-documents/architecture.md`](features/clubhouse-run-documents/architecture.md)).
- _Who allows it._ `.lilcaddie/clubhouse.json` holds the level, whether
  documents are sent and the server's address. Nothing is sent, and sending reads no key, unless the
  level is not `off`, the file names the server this checkout is linked to,
  and a person agreed to the files with `lilcaddie trust`. Two other commands
  use the checkout's key without that: linking reads it, making it on first
  use, to sign the request, and `lilcaddie clubhouse preview` of a linked
  checkout reads it to seal the text it shows, which it does not send.
  Linking, choosing the level or documents and sending by hand are human-only.
- _When._ The transaction that starts a run, moves it to another phase, changes
  its status or ends it queues its record, unless one of the run already waits
  at that level that no sender has: a record is made from the run when it is
  sent, so one stands for every change since it was queued. The process that
  made the change sends after the commit, within 2 seconds, or 5 at a run's
  end, so the run goes on or ends the same whatever the server does. What was
  not delivered waits (`record_deliveries`).
- _What the server says._ It checks the record and keeps the bytes as they
  came, for the latest record of each run only: an earlier record of the same
  run is replaced, and keeps only its digest. `verified` is a `full` record
  whose every event was recomputed; `signed` is a `results` record whose events
  follow one another; both are sealed by the linked checkout. `not verified`
  is a stored record that no longer agrees with itself. None of them shows
  that a checkout left nothing out.

**Who may look, on the server.** Whoever installs the server chooses how a
session of its page is opened. Where the settings of an identity provider are
given, it is with a company account and nothing else. Where they are not, it is
with an account of the server's own, by email address and password, or with one
of two shared keys, an administrator's and a reader's. Whichever way it was
made, a sign-in lasts at most 8 hours.

- _Who a caller is._ The session's principal is one type, `Caller`
  (`access/Caller.kt`), whichever way the session was opened. It carries a
  role, which is administrator, member or reader, and for a person who they
  are, with the account they signed in with where the server keeps it; a key's
  session is a `Caller` with a role and no person. A person is an administrator
  where their email address is in the server's list of administrators
  (`access/Administrators.kt`), whichever kind of account they sign in with, and
  a member otherwise; the role is decided once, at signing in.
- _Company sign-in._ The trip to the organisation's identity provider is
  Spring Security's OAuth 2 client, as an OpenID Connect login. That client is
  the one place that checks what comes back: the state, and the identity
  token's signature, issuer, audience, expiry and nonce. The server then takes
  from the checked token the subject, the name and the email address, and
  refuses an address the provider does not say is verified. A sign-in under
  way is kept in the server's memory and found by a cookie of its own, so the
  session's cookie stays `SameSite=Strict`. The provider's configuration is
  read when the server starts, and the server refuses to start where it cannot
  be read.
- _The server's own accounts._ An administrator adds a person, and sends them by
  hand the setup link the server gives, by which they set their password. The
  server keeps a salted hash of the password and a hash of the link's secret,
  and neither text. An account counts how often its sign-ins were ended, and a
  session holds the count it was opened at. `AccountStanding` compares the two on
  every request and lets one with an earlier count go on as nobody's, so switching
  an account off, or setting its password by a link, has its sessions refused
  from the next request on; changing the password spares only the session it was
  changed in.
- _Wrong attempts._ Every attempt at a password, a key or a setup link passes
  through `SignInAttempts`, which counts it before anything is compared: by the
  network address it comes from, all of one IPv6 network of 64 bits together,
  and one at a password by the email address too. Only a wrong one stays counted.
  Once a limit is reached, further ones are refused for 15 minutes with 429,
  right or wrong. The counts are kept in the server's memory, for a bounded
  number of addresses.
- _Projects._ An administrator groups repositories into projects and names
  each project's people by email address (`project/`). A repository is in one
  project at most. The people who came with a company account and the server's
  own accounts are kept in tables of their own, so a person can be named before
  they first sign in or have an account.
- _What a caller sees._ `AccessRules` is the one place that judges whether a
  role may call an address: nobody signed in is answered 401, and a caller who
  is signed in and may not is answered 403. The accounts are an administrator's
  alone, and where company sign-in is set the server answers that it has none.
  For a list or a lookup the route
  passes a member's email address to `CheckoutStore`, and the query itself
  joins the project's repositories and people, so a checkout of no project of
  theirs is not found and is answered as an id that does not exist. No route
  filters rows it has already read. For an administrator or a key nothing is
  left out. The join is read on every request, so removing a person or a
  repository takes effect on the next one.
- _The record of use._ A person's sign-in, a refused sign-in, a change to a
  project or an account, and a request refused with 403 for the role of whoever
  is signed in each add a row saying when, who and what (`access/UseRecord.kt`).
  A sign-in with a key adds none, and neither does another kind of 403: one to a
  checkout, or to a key that asks to change a password. A sign-in's row, and that
  of a change to a project or an account, are written in the same transaction as
  what they record. A sign-in counts as refused where the identity provider's
  answer did not complete it, where a password, a key or a setup link was wrong,
  and where further attempts begin to be held off. Its row holds a fixed phrase,
  and nothing of the provider's answer or of what was offered. Nothing trims the
  record yet.
- _Telling a chat._ Where the server is given the address of a webhook
  (`wait/Webhook.kt`), the transaction that keeps a record also writes a row in
  `waits_to_tell` where the record shows a new wait for a person: one whose
  `run.escalated` is not among the events held before. There is one row to a
  run, known by the number of that event. One thread (`wait/WaitTeller.kt`)
  looks every two seconds for the row due first, posts its message, and deletes
  the row or puts it off, five times at most. So a record never waits for the
  chat, a stop of the server loses no message, and a wait is told twice only
  where the server stops between the chat's answer and the row's end. A wait
  that is over, or whose checkout was revoked, is dropped when it is due. The
  message is names in plain characters, keys of tickets and the address of the
  run's page.
- _What may import what._ The server's folders point one way. `access` imports
  nothing of `project`, `record` or `checkout`; `project` imports nothing of
  `record`, `checkout` or `install`; `record` imports `wait`, never the reverse.
  The record of use sits in `access`
  because both `access` and `project` write to it.

The design and its reasons are in
[`docs/features/clubhouse-company-sign-in/architecture.md`](features/clubhouse-company-sign-in/architecture.md)
and, for the server's own accounts, in
[`docs/features/clubhouse-accounts/architecture.md`](features/clubhouse-accounts/architecture.md);
the settings, the limits and what is kept about a person are in
[`apps/clubhouse-api/README.md`](../apps/clubhouse-api/README.md#signing-in).
Company sign-in is tested against a stand-in for an identity provider served in
the test; no real identity provider has been tried.

A run a sandbox kept on a record of its own, taken in with `--own-record`, is
queued like any other, where the checkout is linked; its bundle is kept in
`.lilcaddie/state/imported/` until its record is sent, or until no record can
be made from it, which drops that bundle alone. A run's own records are
sent strictly in the order queued, and none is claimed while an earlier record
of its run waits; across runs, the one with the fewest attempts goes first.
Once a record of a run is sent, the run's other kept bundles whose records do
not wait are dropped. Until then a record the server refused for good keeps
its bundle, and `lilcaddie clubhouse send <run-id>` queues and sends it again
from that bundle; the bundle of a record that was sent is removed, and sending
that run is refused, saying it was sent.

The server is tested against PostgreSQL and has been started from the supplied
containers on one Windows machine; nothing of it is released. The design and its
reasons are in
[`docs/features/clubhouse-record-link/architecture.md`](features/clubhouse-record-link/architecture.md);
the folder's rules are in `packages/core/src/forward/README.md`. As built, the
server and lilcaddie depart from three of that design's statements: the server
keeps the bytes of the latest record of a run only, and an earlier record keeps
its digest, so records are changed, not only added; and `isNotifyAddress` is now
`isServerAddress`.

## 3. Concepts

| Concept              | What it is                                                                                   | Status |
| -------------------- | -------------------------------------------------------------------------------------------- | ------ |
| **Ledger**           | Append-only, hash-chained event log. The system of record.                                   | BUILT  |
| **Loop**             | A named, versioned, content-hashed sequence of phases.                                       | BUILT  |
| **Phase**            | One step: instructions, exit gates, declared outputs, protected paths.                       | BUILT  |
| **Gate**             | A deterministic exit check. Returns pass/fail plus a message written as a prompt.            | BUILT  |
| **Run**              | One execution of a loop. Advances a phase only when every gate passes.                       | BUILT  |
| **Policy**           | Pure function: gate results + budgets → advance, retry, goto, escalate, abort.               | BUILT  |
| **Decision**         | A recorded choice. Two-way doors apply autonomously; one-way doors wait.                     | BUILT  |
| **Orchestrator**     | Routes between loops from recorded facts. Does nothing else.                                 | BUILT  |
| **Cursor**           | The single pointer to "where are we", moved by compare-and-swap.                             | BUILT  |
| **Output**           | A typed value a phase must record; what the orchestrator routes on.                          | BUILT  |
| **Artifact**         | A file rendered from ledger data. Same data, same bytes.                                     | BUILT  |
| **Memory**           | Scoped lessons with supersession and full-text recall.                                       | BUILT  |
| **Code map**         | An index of the source tree: definitions, references, resolved imports.                      | BUILT  |
| **Architecture map** | A view over the code map: parts, connections, advice and rules, with text a person approved. | BUILT  |
| **Harness adapter**  | Translates one lifecycle to each harness's hooks, skills and MCP config.                     | BUILT  |
| **Sandbox**          | Docker image and runner: lilcaddie's server and record, or a whole harness, in a container.  | BUILT  |

## 4. Loops, phases and gates — BUILT

`packages/core/src/loop`. Definitions are parsed, gates are evaluated and the
policy decides — each tested on its own. The engine (`packages/core/src/engine`) runs them against the store: it
evaluates a phase's gates outside any transaction, then commits the results
and the policy's decision atomically, guarded by a compare-and-swap on the
run's iteration so two processes advancing one run cannot both win. A run
refuses to advance if its loop definition changed after it started.

A loop is pure data — JSON-serializable, with no functions in it — so it can be
written by hand or generated, and hashes stably. It is parsed against a schema,
never trusted: unknown keys are rejected, so a typo such as `gate` for `gates`
is an error rather than a phase with no exit checks.

```js
({
  name: 'bugfix',
  phases: [
    {
      id: 'reproduce',
      instructions: 'Write a failing test that reproduces the bug.',
      gates: [
        {type: 'command', run: 'npm test', expectExit: 1},
        {type: 'evidence', kind: 'reproduction'},
      ],
    },
    {
      id: 'fix',
      protect: ['test/**'], // the reproduction may not be edited to pass
      gates: [{type: 'command', run: 'npm test'}],
      onFail: {retry: 3, then: 'escalate'},
    },
  ],
});
```

The definition is normalized and hashed. A run records the hash, so the ledger
shows exactly which version of a loop executed.

**Gate types:** `command` (exit code), `file` (glob exists or is
absent), `grep`, `evidence` (a record of a given kind exists for this phase),
`output` (a declared output is set and valid), `unchanged` (protected paths
match their hashes at phase entry), `scope` (no file outside the phase's
`allow` globs changed since entry), `approval` (a human approved),
`artifact` (rendered and unedited), `instructed` (the phase's reviewer was
given instructions lilcaddie issued in this visit, still true of the
specification and change, and named in the reviewer's document), `standards` (the rule packs: what the
specification's capability tags owe to published standards, resolved, recorded by hash and later run as fixed checks;
`packages/core/src/standards`, designed in [`design/rule-packs.md`](design/rule-packs.md)), and `custom` (a named gate
registered with the engine; its return value is validated, so a gate that forgets to return a result fails).

**Two rules for gates:**

- **A gate fails closed.** A gate that throws, times out, or returns something
  malformed is a failed gate. An unevaluated gate never counts as passed. A
  missing entry snapshot fails `unchanged`, because "nothing changed" cannot be
  proven without a baseline.
- **Failing and not being judgeable are told apart.** A gate may report that
  it could not be judged at all (`evaluated: false`): a scanner is not
  installed, there is no git repository to compare with. It still fails. But
  the agent cannot change that by doing the work again, so the policy spends
  no attempt on it and escalates, exactly as it does for a missing approval.
- **A gate can be observed before it is enforced.** With `"mode": "observe"`
  a gate is evaluated and recorded and never blocks, so its false-positive
  rate can be seen before it is allowed to stop work.
- **A crashed command is a failed gate.** The runner reports the exit code it
  was given and never retries on its own; a test suite that really segfaults
  must fail. A transient crash is absorbed by the phase's retry allowance,
  which is what it is for.
- **A timed-out command is killed with everything it started.** Commands run
  under a shell; killing only the shell would orphan the real process.
- **A failure message is a prompt.** It is sent to the agent verbatim, so it
  says what is wrong and what to do — `"Remove these matches of /TODO/: …"`,
  not `"grep gate failed"`.

## 5. Bounded autonomy — BUILT

The policy functions, decision recording and human approval are built and
tested. A human approves and rejects with the `lilcaddie` command line; those
commands, with `abort`, `resume`, `reset`, `break-glass`, `repin`, the
waiver and `standards` sign-offs and the `key` commands, refuse to run
inside an agent process. A person who is away can answer from an enrolled phone
instead: an agent hands in the code (`device answer`), and it is recorded only
with the proof the phone made ([design](design/device-approval.md)).

Autonomy is a pure function, so every autonomous choice can be replayed from
the ledger and explained.

**After gates are evaluated**, the policy returns exactly one of:

| Outcome    | When                                                                                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `advance`  | All gates pass, more phases remain.                                                                                                                                                         |
| `complete` | All gates pass on the final phase.                                                                                                                                                          |
| `retry`    | Gates failed and attempts remain. The failures become the next prompt.                                                                                                                      |
| `goto`     | Attempts exhausted and the phase names a phase to return to.                                                                                                                                |
| `escalate` | Attempts or the iteration budget exhausted, a decision awaits approval, or the only failing gates are `approval` gates (no attempt is spent: retrying cannot open a gate only a human can). |
| `abort`    | Attempts exhausted and the phase's policy is to abort.                                                                                                                                      |

**When an agent records a decision**, it states reversibility and confidence.
A two-way door at adequate confidence is applied at once. A one-way door, or a
low-confidence call, is recorded as pending and blocks completion until a human
approves. Approval commands refuse to run inside an agent process. That refusal
is a guardrail, not a security boundary: an agent with a shell can unset an
environment variable.

**A run is bounded.** Every refusal to stop spends attempt and
iteration budget; when either runs out the run escalates and the agent is
allowed to stop. An optional breaker (`policy.stallAfter`) escalates sooner:
when a phase has failed that many times running with the same gates and the
same messages, nothing is changing and another attempt will not help. A
token budget (`policy.maxTokens`) escalates a failing phase once the run has
used that many tokens by the hooks' own readings; it is a brake on cost, and
since the readings come from a file the agent can write, no more than that.

### The method of a review — BUILT

`packages/core/src/engine/residue.ts`, `addEvidence` in `records.ts`,
`evidenceGate` in `loop/gates.ts`. A piece of evidence may state how it was
made: `separate`, by a session that did not write the work, or `author`, by
the one that did. The word is in the `evidence.added` event and in the row,
and a gate counts a reported row only when its method and its caveat are the
event's. An `author` record carries a caveat, the same one an observed run
that proves little carries, so `"rejectWeak": true` refuses it and a passing
gate states it. `"needsMethod": true` counts only records that state a method.

A record of kind `review` that states a method is answered with the checks'
residue: the waivers the run's gate results name as used, and the caveats on
its evidence, at most 50. Only its size is kept, in the same event, with
whether an earlier review of the same visit had already been answered.

**What this does not do.** The method is stated, not observed: nothing here
shows that a review marked `separate` was written by another session, and the
session that records a review in the shipped flows is the one that built the
work. Nor can lilcaddie know what a session read before it recorded; the order
it reports is only that of its own answers. The viewer does not show the
method yet.

### Review findings that keep their ids — BUILT

`packages/core/src/loop/kept_review.ts`, `packages/core/src/engine/review_findings.ts`,
and the shipped gate `findings-answered.mjs`. A custom gate may return, with
its verdict, what it read of a review document: the review's verdict, whether
that approves, its findings (id, severity, 300 characters of the problem, at
most 200) and its answers to earlier findings. `recordGateResults` writes it
into that gate's entry of the `gates.evaluated` event, so it is under the
ledger's chain; no table, no event kind and no migration was added, and an
older event reads as keeping nothing. The row in `gate_results` is not used
for it: a row can be edited and its evidence is cut. (Where a gate's evidence
is too long to keep whole and names the waivers it used, the row keeps those
ids and their count in place of the cut text, since the list of waivers and a
review's residue read them from the row.)

Reading back groups a run's `gates.evaluated` and `phase.entered` events by
visit to a phase (the newest 5,000), each visit standing as the last review
kept in it. A gate is given the findings of every visit before the current
one, each id once as first kept; the status and the reviewer's instructions
list them; the report gives each finding of a visit that did not approve with
the answer of the last later visit that answered it. The engine never reads
the review document and the gate never reads the ledger.

**What this does not do.** Nothing verifies that a finding answered `closed`
is closed. A reviewer may reword a finding or reuse an id for another; only
the id and its first severity are held. A finding written outside the table
is not seen, which is why a review that sends work back with no row fails.
Findings of other phases and of other runs are not kept. The viewer does not
show them yet.

### Measures against passing a gate without the work — BUILT

`packages/core/src/engine/observe.ts`, `invariants.ts`, and `currentPins` in
`context.ts`. Each is aimed at a way of passing a gate without doing the work. They are made with best effort and none is a guarantee.
[`THREAT_MODEL.md`](THREAT_MODEL.md) lists what a passed run guarantees,
what is trusted, and the holes known today, each marked open or closed.

**Observed evidence.** An `evidence` gate counts records, and a record made
with `evidence_add` is the agent's own sentence. With `"observed": true` the
gate counts only a command lilcaddie ran itself (`lilcaddie observe`,
`evidence_observe`): it saw the exit code, and it recorded the working
tree's fingerprint when the command finished. A run counts while the tree
still has that fingerprint, so a run made before the last edit is stale. The
fingerprint leaves out the artifacts lilcaddie renders itself for this run;
otherwise the report rendered just before the gates are judged would make
every run stale. Another run's artifacts count like any other file.
It needs git: outside a repository freshness cannot be judged, and the gate
says so rather than passing or failing the work. Heuristics flag a run that
tested nothing or only part of a suite; they add a caveat and block only
where the gate asks, because a hint is not proof. `observe` reads the state
of the tree before the command and compares it afterwards with
`movedBetween`, the comparison `advance.ts` makes around the judging of
gates. A file that differs, other than an artifact lilcaddie wrote for this
run that is still as it wrote it, refuses the call with `E_CONCURRENT` and
records no event: the result would stand for files the command did not run
on. So does a change to the fingerprint of what git holds, taken leaving out
the files lilcaddie wrote for this run, and the refusal names the files whose
state in git may have changed: those that differed from `HEAD` before or
after the command, other than the files lilcaddie wrote for this run.
The only files a command may change are those its gate's `writes` names, in
the loop file: they are left out of the fingerprints before and after the
command, and kept in the one recorded. A command that writes any other file
git does not ignore is refused too, and its hint says to ignore the file or
name it in `writes`.

**Basis.** Every gate built into the engine writes what its verdict rests on
under `basis` in its evidence: `observed`, `reported`, `exit-code`, `files`
or `approval` (`GATE_BASES` in `loop/gates.ts`). It is a key in the evidence
and not a column, so stored rows and custom gates are unchanged; a custom
gate states its own, any word. A gate that could not judge states
`not-judged`. `residue.ts` reads it back for the report, and in `runResidue`
for every place a run is approved and for `lilcaddie residue`; where it
cannot be read, `approveRun` in `engine.ts` refuses with `E_STORE` and
records nothing, so no place approves the run. A word a gate
states is shown as stated, and a pass on any word but `files`, `observed` or
`approval` is in the residue. A result that states none is given its built-in
gate's basis only while the loop held is the one the run started with
(`loopOfRun`: the same hash); otherwise, and for a custom gate, it is given
as `files`. Evidence cut to the
stored length keeps the key.

**Scope.** `allow` on a phase is the inverse of `protect`: a `scope` gate
fails when a file outside the globs changed since the phase was entered. At
entry the engine records the commit and the content hash of every file that
differed from it; at the gate it compares, so work that was already
uncommitted when the phase began is not blamed on it, and a change committed
during the phase is still seen.

**Pins.** A run already recorded its loop's hash. It now also records the
hash of the policy with the invariants, and of every file under
`.lilcaddie/gates/` when its loop uses a custom gate, and each
`gates.evaluated` event records the run's stored pins, those it was checked
against before its gates ran, not a fresh read, since a gate's command may
change a file; null where the run has none. `positionOf` compares them on
every step and refuses with `E_DRIFT`, because the shortest way past a
failing gate is to edit the gate or the retry count. The hashes are read
from disk when asked, not when the engine was built: an MCP server holds one
engine across many edits. `lilcaddie repin`, human-only and recorded, accepts
a change for one run. The loop itself cannot be re-pinned: a run's position
means nothing in another definition.

A loop may also name `meaning` files: project files, such as
`package.json`, that decide what a gate's command does. Their hashes are a
fourth field of the pins, taken by `meaningHashes` in `engine/context.ts`
when the run starts, so a change to one is the same drift, named by its
file, and `repin` accepts it. A plain path is read where it is; a wildcard
is matched by the file walk. More than 500 files, or one that cannot be
read, refuse the start; in a run under way they are drift that `repin`
cannot accept.
They are not under `.lilcaddie/`, and are in neither the digest
`lilcaddie trust` agrees to nor the paths `lilcaddie ci` compares with the
base branch: a project's own files change in ordinary work.

**Invariants.** `invariants.protect` in `config.json` names files no run may
touch. They are not a gate of any loop, so no loop can omit them: the engine
judges them after every phase's own gates, against hashes taken when the run
**started** and kept in its `run.started` event, so moving to another phase
launders nothing. The only way past is `lilcaddie break-glass`: human-only,
with a reason, for one run, for named paths, expiring. A change made while
one is in force is accepted by an `invariant.accepted` event carrying the
new hashes, which becomes what the invariant expects from then on; that is
why an accepted change still stands after the override expires and a later
change does not.

**Conformance.** `lilcaddie conformance` asks eleven questions of the store —
is the chain intact, did anything advance past a failing gate, did an agent
record what only a person may, do the tables agree with the ledger, is each
human action signed by an enrolled approver, does each row hold what its
events state — and answers each pass or fail. It reads; it never repairs.
The last, in `rebuild.ts`, works out from the events alone the rows of seven
tables (evidence, outputs, approvals, waivers, gate results, break-glasses
and rule-pack sign-offs) and names those that differ; columns no event carries (a gate
result's `attempt`, `message` and `evidence`) are reported as not
comparable, and no field is added to an event to make them so.

**The policy against a model.** `loop/policy_model.ts` states the loop policy
a second time, as an ordered table of rules, and a test compares
`decideAfterGates` with it for 1,000 generated cases, reduced to the
smallest failing one where they differ.

### A person's choice in an approval

A held decision may be approved with a choice of the person's own: one of
the options the agent named, by number, or other words. The choice travels
in the same signed event as any approval, `decision.approved`, whose payload
then also holds `chosen` and `recommended`; the row's `chosen` becomes the
person's, and the memory the decision turns into says a person chose it. No
new record or event kind exists for this. A choice answers one decision an
agent recorded: it is refused when a whole run is approved, with a
rejection, and for a lesson or a retirement, which are yes or no. What a
person is shown to decide from is built by `catchUp`, and its commands never
contain an agent's words.

## 6. The orchestrator and the cursor — BUILT

`packages/core/src/orchestrator` holds the routing rules; `Engine.route` applies
them. Routes are parsed against a schema like loops are: a route to a loop that
does not exist, or a condition on one, is an error at load rather than a route
that silently never matches.

**The orchestrator's sole purpose is routing.** It never does work, never calls
a model, and never guesses. Between runs it reads recorded facts and moves the
cursor to the next sequence.

**What it may read — and nothing else:**

| Fact              | Example condition                                 |
| ----------------- | ------------------------------------------------- |
| A recorded output | `{output: 'triage.kind', equals: 'bug'}`          |
| An artifact       | `{artifact: 'run-report'}` (present and unedited) |
| A file            | `{file: 'docs/adr/*.md'}`                         |
| A run's outcome   | `{run: 'bugfix', status: 'completed'}`            |
| The previous run  | `{last: 'bugfix', status: 'failed'}`              |
| A stateless gate  | `{gate: {type: 'command', run: 'npm test'}}`      |
| Combinators       | `all`, `any`, `not`                               |

**Routes are data.** An ordered list; the first route whose condition holds
wins. A route goes to a loop, to `$done`, or to `$halt`:

```js
({
  routes: [
    {id: 'triage', when: {not: {run: 'triage'}}, to: 'triage'},
    {id: 'bug', when: {output: 'triage.kind', equals: 'bug'}, to: 'bugfix'},
    {id: 'done', when: {artifact: 'run-report'}, to: '$done'},
  ],
});
```

Because conditions are data and their inputs are recorded facts, the same state
always selects the same route, and a dry run can explain a decision without
making it.

**The cursor** is the one pointer to "where are we": loop, run, phase, plus:

- **`version`** — every move is a compare-and-swap on it. Two agents racing to
  advance cannot both win; the loser gets `E_CURSOR_CONFLICT` and re-reads.
- **`epoch`** — one end-to-end piece of work. Routing facts are scoped to the
  current epoch, so last week's outputs cannot steer today's run.
- **`hops`** — how many times the orchestrator has routed this epoch, against a
  budget.

**Every move is a ledger event** carrying the full evaluation trace: each route
considered, whether it matched, and why. "Why did it go to bugfix?" is answered
from the ledger.

**It halts rather than loops.** Before taking a route the orchestrator
fingerprints the routable state (outputs, artifacts, working tree). Taking the
same route from the same fingerprint twice means nothing changed in between, so
the cursor moves to `halted` with that reason. The hop budget is the backstop.

The working-tree part of the fingerprint comes from git (staged content,
unstaged changes, and the content of untracked files; not HEAD, so it works
before the first commit). **Outside a git repository it cannot be taken**, and
the fingerprint then covers outputs and artifacts only. That errs toward
halting: a loop that changes files but records no output will look like no
progress. Use git, or have phases record an output.

**Finished branches are landed together, by a person.** `lilcaddie land`
(`packages/core/src/project/landing.ts`) combines branches that finished
work came back on in a detached scratch worktree of the base, judges the
combination with one loop's repository-only gates (`judgeFolder`, the
evaluation `lilcaddie ci` uses, with the gates of the person's own trusted
checkout, refused unless they are the base's and no candidate changes
them; `definitionsUnlikeBase` compares them as they were loaded), and splits a
combination that fails in halves to find which
candidate the failure follows (`holdingCandidates`, at most `2N - 1`
judgements for `N` candidates, 12 at most). The only ref it writes is a new
branch `landing/<time>` at the commit whose judgement passed; the base and
the candidates are never moved, and the scratch worktree is removed on
every path the process survives. BUILT; it has landed test repositories
only, and a landing is not kept in the ledger.

**A stale decision is refused.** Choosing a route takes time — a condition may
run a command. If the cursor moves in the meantime, the decision is discarded
with `E_CURSOR_CONFLICT` instead of starting a loop on facts that no longer
hold, even when the other run has already finished.

## 7. Deterministic artifacts and memory — BUILT

`packages/core/src/artifact` and `packages/core/src/memory`, used through the
engine. Templates are loaded from `.lilcaddie/artifacts/` by
`packages/core/src/project` and handed to the engine already compiled.

**Artifacts** are rendered from a template and a snapshot of ledger data with a
deliberately small template language: no clock, no randomness, no I/O. Each
render records the hash of the output, the template and the data. Verification
re-renders from the stored snapshot and compares, which proves an artifact is
both reproducible and unedited. An `artifact` gate fails if someone hand-edits
the file.

Details that matter in practice:

- An artifact is never written into `.git`, into `state`, `loops`,
  `artifacts`, `gates`, `skills`, `commands` or `schema` under `.lilcaddie`, or
  directly into `.lilcaddie`, and two artifacts may not
  share an output path. `.lilcaddie/reports/` and anywhere else in the
  repository is fine.
- "Unedited" ignores line endings: artifacts are rendered with LF, and git on
  Windows checks them out as CRLF by default.

- A phase's declared artifacts are rendered **just before** its gates are
  judged, and once more when the run ends, so a report records how its own
  run finished rather than freezing at "in progress". An agent that edits a report to say the work passed has its edit
  overwritten before the gate reads the file.
- A reviewer's instructions are an artifact too, rendered on request
  (`instructions_issue`) in a phase whose loop names a `reviewer`. Their data is
  the specification's text and git's text of the change since the run's
  starting commit, with the reviewer's excluded paths, its own document, the
  specification, every file lilcaddie wrote for this run that is still as it
  wrote it (another run's reports in the same checkout show, as any other
  change would), and
  this reviewer's earlier instructions (even once edited) left out, and nothing else from
  the record. The change's text is gathered only up to 200,000 characters;
  past that the data holds the first 2,000 changed files and a count of the
  rest. A fingerprint of the template, phase, specification, changed files and
  a digest of the change goes in the data, and the material sits inside tags
  that carry it. The `instructed` gate recomputes it, so a review made before
  the work changed does not pass; when it cannot, it says why
  (`packages/core/src/engine/instructions.ts`).
- Template errors — an unknown block or filter, an unclosed block — are
  reported when the template is loaded, so a render cannot fail mid-run.
- An output path is built from data, so it is checked after rendering: a path
  that is empty, absolute or escapes the repository is refused.

**Memory** is scoped (`repo`, `loop:<name>`, `path:<glob>`) and typed (fact,
correction, decision, learning, preference, warning). Writing with a key
supersedes the previous memory with that key without deleting history. Recall
is full-text, ranked by BM25, with query text treated as plain words. A
memory attached to files records the hash the code map held for each when it
was written, and a recall marks it stale once any of them has changed: it is
still shown, with the caution. An
agent decision becomes a memory when it takes effect: at once if applied
autonomously, on approval if it was held, never if it was rejected. A
`path:<glob>` memory is recalled for the files its glob covers.

**What a session is shown is tuned from the record, within limits**
(`engine/track_record.ts`, `engine/learning.ts`). The memories chosen for a
status are moved a few places by how the phases they were shown in came
out, never more, and a warning or a correction never moves down. A check
that fails repeatedly in a phase and then passes drafts a lesson from its
own results; the draft is a decision waiting for a person, belongs to no
run, and is shown to no session until it is approved. Nothing here edits a
skill, a loop or a gate: `lilcaddie tune report` names what the counts put
forward and a person decides. BUILT; on the four real runs it has seen,
no gate failed, so it had nothing to move or draft (ROADMAP.md §4).

**A change to that text is measured before it is kept**
(`project/tune.ts`, the `tune` flow). `measureCase` does the work of a
frozen case again on a copy of the repository in a temporary folder: at
the commit the case began at, with the definitions as they are now laid
over it, a candidate's one file over those, and approval gates taken out
of the copy's loops, since nobody is there to approve. That tree becomes
the copy's one commit (`restartHistory`): the clone's `.git` is thrown
away, so the commits that did the work the first time are not there to
read. It starts the case's run in the copy's own record, starts the agent
command in the copy as a driver would, and judges the gates itself after
each round. A replay scores 1/(1 + failed evaluations) when the run
completes and 0 when it does not; an evaluation counts where an advance
made it (its decision is the next event) and a gate where it blocks. A
round whose command exits with neither 0 nor 2, or runs out of time, in a
run that does not complete, marks the replay as measuring nothing. `readCandidate` is the rule for what a candidate
may be: one file under `skills/` or `loops/` that is already there, at
most 40 lines changed, and in a loop nothing but the `instructions` of its
phases, which is checked by comparing the two files with those blanked.
So the gates that grade a candidate are never the candidate's own. The
clone is not trusted on this machine, and need not be: lilcaddie judges
with an engine of its own, and an agent's `lilcaddie advance` there is
refused outside the sandbox. `applyCandidate` is human-only, and
`tune apply` first asks the record (`tuningWon`) for a completed run of
that slug whose last `tune-won` result passed with that candidate's
digest: `results.json` is a file an agent can write. BUILT; run
with a real agent once, where nothing could win (ROADMAP.md §4).

**The code map** (`packages/core/src/codemap`) indexes the source tree so an
agent can ask where something is defined and what depends on a file without
reading the tree. tree-sitter parses TypeScript, JavaScript, Java, Kotlin, C#,
Rust, Zig, HTML, Python and Go locally. It is a cache, not a projection of the ledger: a refresh skips a
file whose size and modification time are unchanged, parses only files whose
hash changed, and writes one `index.refreshed` event. A link is either an
import resolved to a file, which is reliable, or a call or supertype matched
by name, which is reported as a guess.

**Notes checked against the code** (`packages/core/src/memory/drift.ts`) is
a question `lilcaddie doctor` asks through `ProjectRecord`: which
memories in force name a path that is not on disk, a file name no mapped
file has, or a backticked name the map does not define (for a dotted name,
only when the map holds other members of its first part). `namedIn` takes
the names from a note's scope and text and looks nothing up; `noteDrift`
asks the disk, the map's two tables and, for a missing path, git
(`check-ignore`, the one question added to those the git helper may ask).
It writes nothing and does not refresh the map; it says instead when the
map was never built or mapped files differ on disk. It is a note in the
health check, never a failure. BUILT. Not built: marking a drifted note
where a session is shown it, and seeing a name written without backticks.

**The application context** (`packages/core/src/profile`) is what a session
is told about the application before it reads a file. Two kinds of fact are
kept apart. Derived facts — packages, entry points, the commands that build
and test, which package imports which — are read from the manifests and the
code map, and rebuilt with the map; the manifest part is cached in
`app_profile` and announced by a `profile.refreshed` event. Judged facts —
purpose, architecture, conventions, workflow, pitfalls — are written by an
agent in the `onboard` flow as memories keyed `app-*`, and approved by a
person. When the packages or commands change after a note was written, the
note is reported as stale; lilcaddie never rewrites one itself. Every status
carries a few lines of it, the `app_context` tool gives the whole, and
`setup` and `update` keep a marked block in each harness's context file
that points the agent at both.

## 8. Harness compatibility — BUILT (MCP server, hooks, sync, setup, flows)

**The portable layer needs no adapter.** All four harnesses support MCP, Agent
Skills (`SKILL.md`) and a context file. The MCP server (`apps/mcp`, built on
the official SDK) is therefore the universal interface: an agent reads and
writes loop state, evidence, outputs, decisions, memory and the work queue through thirty-eight
workflow-shaped tools, and the state lands in SQLite rather than in the
harness.

What is established about it, and what is not:

- A whole run — route, record, advance, report, done — has been driven
  through the tools by a real MCP client, and the built binary has been driven
  over stdio.
- **Claude Code connects to it** (`claude mcp list` reports the server
  connected, using this repository's `.mcp.json`), and a model has driven this
  repository's `change` loop from start to completion through the tools
  there. Codex, Gemini CLI and OpenCode have not been tried at all;
  compatibility with them is expected from the protocol, not observed.
- This repository is worked on as a lilcaddie project: a `change` loop gates a
  change on `pnpm verify` and renders a report. What lilcaddie installs and
  writes for that (`.lilcaddie/`, `.claude/`, `.mcp.json`) is each person's
  own and is not in git.
- The project is opened per tool call, never held. A broken definition is
  reported to the agent on its next call, and fixing the file fixes the next
  call; the store is never left open between calls.
- A tool never throws to the client. An error is a result whose text says
  what to do, including the root cause behind any wrapped error.
- **A server refuses once lilcaddie is rebuilt under it** (`apps/mcp/src/build.ts`).
  A harness keeps the server for a whole session and Node never reloads
  code, so a server started before an upgrade goes on without whatever the
  upgrade added. That was seen here: a server older than `lilcaddie trust`
  ran gates for an agent while the command line beside it refused. The
  server now hashes its own built code when it starts and again when
  called, at most every two seconds, and answers every tool with
  `E_STALE_SERVER` once they differ, saying to reconnect. It compares
  content, so building again without a change does nothing.
- There is no tool for approving anything. Approval is human-only, and an MCP
  server runs inside the agent's process tree.

To try it in a harness, point its MCP configuration at the built binary with
the repository as the working directory, for example in Claude Code's
`.mcp.json`: `{"mcpServers": {"lilcaddie": {"command": "node", "args":
["<path-to>/apps/mcp/dist/bin.js"]}}}`. It is published to npm as
`@lilcaddie/mcp`, and `lilcaddie` brings it as `lilcaddie-mcp`.

### Project files

A project is the directory containing `.lilcaddie/`. Everything in it is JSON —
data, never code — so loading a project never executes anything from the
repository:

```
.lilcaddie/
  config.json             optional: policy overrides
  loops/<name>.json       loop definitions
  orchestrator.json       optional: routing rules
  artifacts/<name>.json   { "output": "…", "template": "<file>" }
  artifacts/<file>        the template body that JSON names
  gates/<name>.mjs        custom gates: code, run only when judged
  skills/<name>/SKILL.md  skills, written out per harness by sync
  commands/<name>.md      commands, written out per harness by sync
    standards/              optional: the risk profile, and the bindings/, packs/ and
                          catalogues/ of the rule packs
  gate-tests/             optional: case files for `lilcaddie gate test`
  approvers.json          optional: the public keys whose approvals count
  origins.json            optional: the checkouts whose sealed bundles this project knows by name
  clubhouse.json          optional: how much of a run's record may be sent, and to which server (§2b)
  sandbox.json            optional: keep this repository's record in the sandbox (§9)
  schema/*.schema.json    JSON Schemas for editors (generated)
  sync.lock.json          what sync wrote (generated)
  commands.lock.json      what commands install fetched (generated)
  state/lilcaddie.db        the store, created on first use
  state/checkout.key      this checkout's own key, which seals the bundles it exports; made on first use
```

**Custom gates are the one place a project holds code.** A gate is a file,
`.lilcaddie/gates/<name>.mjs`, whose default export returns `{pass, message}`.
Loading a project lists those files and imports none of them; a gate's module
is imported when that gate is judged. That is the same moment, and the same
trust, as a `command` gate running a shell command from the same repository,
so the property that matters is kept: reading a project — `status`,
`validate`, a route's dry run — executes nothing from it. A gate and all it
imports come from the bytes that were loaded, not from the disk
(`project/gate_modules.ts`, through Node's `registerHooks`). It may import Node's
own modules, and the `.mjs`, `.js` and `.json` files under `.lilcaddie/gates/`
that a person agreed to. Any other import is refused and the gate is not judged.
This stops an ordinary import, not a gate that sets out to load other code, with
`createRequire` for a path outside `gates/` for example: that stays open
([`THREAT_MODEL.md`](THREAT_MODEL.md)).
The module URL is keyed on the content of that whole folder, so an edit to a
gate or to a file it imports takes effect in a server that already imported the
old version. A gate that cannot be imported, has no default
function or returns anything else is a failed gate.

Each definition file may carry a `$schema` key. lilcaddie ignores it, and it
does not affect a loop's hash; the schemas an editor reads are generated from
the ones lilcaddie parses with (`lilcaddie schema`).

**Hooks are the non-portable layer**, kept thin. One normalized lifecycle —
`session-start`, `prompt`, `stop`, `pre-tool`, `pre-search`, `post-tool`,
`post-tool-failure` — is translated per harness (the table shows the main
ones):

|                       | Claude Code                           | Codex CLI                                    | Gemini CLI                            | OpenCode                                               |
| --------------------- | ------------------------------------- | -------------------------------------------- | ------------------------------------- | ------------------------------------------------------ |
| Hook config           | `.claude/settings.json`               | `.codex/hooks.json`                          | `.gemini/settings.json`               | plugin in `.opencode/plugins/`                         |
| Agent finished a turn | `Stop`                                | `Stop`                                       | `AfterAgent`                          | `session.idle` event                                   |
| Keep it working       | `decision: "block"` + `reason`        | `decision: "block"` + `reason`               | `decision: "deny"` + `reason`         | re-prompt from the plugin                              |
| Before a tool call    | `PreToolUse`                          | `PreToolUse`                                 | `BeforeTool`                          | `tool.execute.before` (throw)                          |
| Skills read from      | `.claude/skills`                      | `.agents/skills`                             | `.gemini/skills`, `.agents/skills`    | `.opencode/skills`, `.claude/skills`, `.agents/skills` |
| Commands              | `.claude/commands/*.md`, `$ARGUMENTS` | —                                            | `.gemini/commands/*.toml`, `{{args}}` | `.opencode/commands/*.md`, `$ARGUMENTS`                |
| MCP config            | `.mcp.json`                           | `[mcp_servers.<id>]` in `.codex/config.toml` | `mcpServers` in settings              | `mcp` in `opencode.json`                               |
| Context file          | `CLAUDE.md`                           | `AGENTS.md`                                  | `GEMINI.md` (configurable)            | `AGENTS.md`                                            |

**Copilot CLI** (`copilot`), from GitHub's documentation read on 2026-12-05
and run nowhere:

|                       | Copilot CLI                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| Hook config           | `.github/hooks/lilcaddie.json`, or `~/.copilot/hooks/lilcaddie.json`: `version: 1`, the command on each entry |
| Agent finished a turn | `agentStop`                                                                                                   |
| Keep it working       | `decision: "block"` + `reason`                                                                                |
| Before a tool call    | `preToolUse`, answered with `permissionDecision: "deny"` + `permissionDecisionReason`                         |
| Skills read from      | `.agents/skills`, `.github/skills`, `.claude/skills`                                                          |
| Commands              | — (a skill is its slash command)                                                                              |
| MCP config            | `mcpServers` in `.github/mcp.json` or `~/.copilot/mcp-config.json`; it reads `.mcp.json` too                  |
| Context file          | `AGENTS.md`                                                                                                   |

Its payloads name things in camel case (`toolName`, `toolArgs`, `sessionId`,
`transcriptPath`), which `parsePayload` reads as the names the other
harnesses use. It takes no added context before a tool call and drops what a
prompt hook prints, so it has no `pre-search` entry, a prompt is recorded
and answered with nothing, and in monitor mode the would-be refusal is kept
but not told to the model. Four things are not established: that the file
is read as written; what its file tools call the path they write (`path` is
assumed); that a session's tokens can be read from its transcript (they are
not: `readTranscriptUsage` knows Claude Code's lines only); and what happens
where a repository's `.claude/settings.json` holds lilcaddie's hooks, which
its documentation says it also runs, so each would run twice.

**How much to trust this table.** The Codex, Gemini and OpenCode columns come
from vendor documentation read on 2026-11-27. None of it has been exercised
against a real CLI. Three points are known to be uncertain:

- **OpenCode re-prompting.** The plugin docs show the `session.idle` event but
  not the call that sends a follow-up prompt into that session. Until that is
  confirmed, OpenCode's stop gate may have to be advisory.
- **OpenCode MCP shape.** Two documentation versions disagree
  (`mcp.<name>` versus `mcp.servers.<name>`). Check the installed version.
- **Codex project hooks** only load after the project is trusted, and the
  custom-command format was not stated in the pages read.

**One useful consequence:** writing skills to `.agents/skills/` and
`.claude/skills/` covers all four harnesses from two locations.

### Hooks — BUILT

`packages/harness` handles seven events; a harness runs
`lilcaddie hook <harness> <event>` with its payload on stdin.

| Event                            | What lilcaddie does                                                                                                                                                                                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `session-start`                  | Injects the current phase, its gates and relevant memory as context.                                                                                                                                                                                                                    |
| `prompt`                         | Records what the person typed, and how many tokens the session has used so far. Adds what the record holds that bears on the prompt, and any new messages. Never refuses the prompt.                                                                                                    |
| `stop`                           | Evaluates the gates. Not done: sends the agent back with the reason. Phase passed: sends it on to the next. Run ended: lets the orchestrator route, and keeps the agent working only if a loop started.                                                                                 |
| `pre-search`                     | Before a search tool runs, adds what the code map knows: where a searched-for name is defined and used, or that the map exists. Never refuses the search. Claude Code and Gemini CLI only: Codex searches through its shell, and Copilot CLI takes no added context before a tool call. |
| `pre-tool`                       | Refuses an edit to a path under a project invariant (unless a break-glass covers it), or one the current phase protects. In monitor mode (`guard.mode`) it lets the call through, tells the agent, and keeps a would-be refusal.                                                        |
| `post-tool`, `post-tool-failure` | Records the harness's own tool call in the activity record.                                                                                                                                                                                                                             |

- **A hook always exits 0 and fails open.** No project, a broken definition, a
  payload it cannot read, an unknown harness or event: the hook does nothing,
  says why on stderr, and where there is a project records the failure. The
  exception is `pre-tool` where a link keeps the project from loading
  (`isLinkRefusal`), or where the project loads and the guard then fails
  (`refusalWithoutGuard` in `packages/harness/src/hooks.ts`). It then refuses a
  write to a file of the repository, also through a link that leads out of it,
  and a git command that throws changes away; in monitor mode those go through.
  In both modes it still refuses a write to `.lilcaddie/config.json` or
  `.lilcaddie/sandbox.json` and a command that changes the session's name or the
  marks of an agent's process.
  Any other shell command goes through.
- **With the record in the sandbox, hooks run there** (`runInItsSandbox` in
  `apps/cli/src/cli.ts`), once a person has agreed to the definitions as they
  are now. `pre-tool` answers on the host instead where a link keeps the project
  from loading, since refusing needs no record. Such a refusal leaves no row in
  the activity record: no store is opened on the host, so only the reply and
  a line on stderr say it. Otherwise, where that agreement is missing (a linked
  skill rules it out too) or the sandbox does not start, no hook runs and nothing
  is guarded, with a line on stderr. The same holds, with such a link too, where
  `.lilcaddie/sandbox.json` is broken, also in a project that never used the
  sandbox: that file alone decides where hooks run. A valid one that no person put
  there sends them to a sandbox whose record is empty.
- **The stop hook cannot hold an agent forever.** It holds a session's stop
  once while the gates fail, and lets the next through until the run is
  judged again. It spends none of the run's attempts or gate evaluations:
  a stop is a pause, and only `loop_advance` counts a failure.
- **The stop hook judges a run only for a session that works on it.** A
  session joins a run when it calls one of lilcaddie's tools that change the
  run or have it judged (`loop_start`, `loop_advance`, `evidence_add`,
  `output_set` and the like), or the command line's equivalents from a shell:
  the post-tool hook writes one `run.session-joined` event and one row in
  `run_sessions`, together (`packages/core/src/engine/run_sessions.ts`).
  Reading where a run stands does not join. When a session ends its turn and
  other sessions have joined the run and it has not, the hook lets it go and
  spends no attempt. A run nobody has joined is judged at a session's stop
  only while no other session has been heard from in the last 30 minutes
  (a prompt or a token reading, which the hooks that are always installed
  record): with several sessions at work and none seen working on the run,
  whose it is is not known, and the hook lets each of them go. That is also
  what happens where nothing records a join. In Claude Code the post-tool
  hook is always installed for lilcaddie's own run tools, so a join is
  recorded; in the other harnesses that needs `hooks install --all`; a lone session is judged as before, and so is
  a session whose harness gives no session id. `loop_advance` judges the run
  whoever calls it.
- **Session start gives the phase unless the run may be another session's.**
  A session that starts is given a notice in place of the phase where another
  session holds the checkout or the run's current phase, or where it has not
  worked on the run and another session has been heard from in the last 30
  minutes. The notice says a run is in progress, why it may be another
  session's, and that the session calls `loop_status` and carries on if the
  person asks it to; the application's summary and the memory follow as
  usual. A run others worked on, with none of them at work now, is given in
  full: the session that starts is taking it up.
- **A session id does not say whether its session is still open.** A session
  that was restarted, and one working on another run that records to the
  same store, count as another session for 30 minutes after they were last
  heard from. In that time, where nothing records who works on the run, a
  restarted session gets the notice at its start and its stops are not held.
- **One session holds a run's phase.** The first session to work on the run
  in a phase takes its lease (`runs.lease_owner`, `lease_expires`, with a
  `lease.acquired` event); anything it does keeps it, renewed at most every
  five minutes (`lease.renewed`); entering the next phase lets go of it. Only
  the holder's stop hook has the run judged, even where other sessions have
  worked on it too. A holder that does nothing for 30 minutes has gone
  quiet, and the next session to work on the run takes the lease, recorded
  as a handover from it (`keepRunLease` in
  `packages/core/src/engine/run_sessions.ts`). Calling `loop_advance`
  directly is not held back by the lease: roles (`by`) decide that.
- **A pass stands for the files it judged.** The advance notes the changed
  files of the working tree before its gates run and again after; where a
  file differs that neither lilcaddie rendered for this run nor a gate said it wrote
  (`context.wrote`), a pass is not recorded, and the advance answers
  `concurrent` naming the files. A gate whose command writes files git does
  not ignore will therefore never pass; outside git there is no check.
- **Prompts and token counts are kept in the append-only record.** A prompt
  is stored cut to 1,500 characters and cannot be removed afterwards. So
  what looks like a secret is taken out before it is written
  (`packages/shared/src/redact.ts`), as it is from every recorded call's
  arguments, from memories, goals and evidence: tokens of known shape,
  private keys, a URL's password, a value assigned to a secret's name, and
  the exact values of the process's own secret-named environment
  variables. It goes by shape, not by randomness, so a hash in a gate's
  evidence survives and a shapeless secret does too: it lowers the risk and
  proves nothing. Text that cannot be checked is not kept. `record.prompts:
false` in `config.json` keeps a prompt's length and none of its text. Token counts are
  read from the transcript file the harness names in its hook payload — only
  Claude Code's form is known — at each prompt and each stop, and only from
  inside the user's home directory. lilcaddie does not see the model's traffic,
  so a harness that names no transcript has no token counts.
- **The code map does not need hooks.** Every status the orchestrator hands
  an agent for an active run — `loop_status`, `loop_start`, `loop_route`,
  `loop_advance`, the session-start and stop hooks, `lilcaddie status` — first
  refreshes the map and adds where the names in the goal and instructions are
  defined, and what depends on the files changed so far. `pre-search` adds to
  that where hooks are installed; nothing is lost where they are not.
- **The pre-tool guard reads only tool inputs that name files.** A shell
  command that edits a protected file is not parsed; the phase's
  `unchanged` gate catches it when the agent stops.
- **A run's decisions fade from later runs** (`memory.decisionRuns` in
  `.lilcaddie/config.json`, `packages/core/src/memory/decay.ts`). Where
  memories are chosen for a status (`shownMemories`) and for a prompt's
  briefing, the candidates pass through `Engine.stillShown` before they are
  ranked: a memory of kind `decision` that came from another run is set
  aside once more runs of the loop its scope names have started after it
  than the setting allows (3 unless set; `"always"` sets none aside). One
  query reads the loop and start time of the newest 200 runs. Nothing is
  written: recall and the list are separate paths and return it as before,
  and the exposure record names only what was shown. The status carries the
  number set aside in one line.
- **The guard has two modes** (`guard.mode` in `.lilcaddie/config.json`,
  `GUARD_MODES` in `packages/core/src/project/project.ts`). `enforce`, the
  default, refuses. `monitor` refuses nothing: each of the pre-tool hook's
  refusals (a second writer, a reserved file, a command to observe, an
  invariant, a protected path) answers with its reason, and one place in
  `handleHook` turns a reason into a refusal or, in monitor mode, into
  advice to the agent and a **would-be refusal**: one `guard.would-refuse`
  event and one row in `would_be_refusals`, written together
  (`packages/core/src/guard/would_refuse.ts`). A refusal that is enforced
  is not recorded. In both modes the hook refuses a file-tool write to
  `.lilcaddie/config.json`, so an agent cannot switch the mode, and to
  `.lilcaddie/sandbox.json` (`settingsWrite`). A shell command that writes either
  is not seen. After one to `config.json` the trust check stops every later call;
  it does not cover `sandbox.json`. Gates are untouched by the mode.
- **Waivers** are records too: a row in `waivers` with a `waiver.recorded`
  event, and `waiver.confirmed`, `waiver.refused` or `waiver.revoked` when a
  person settles one, each written together
  (`packages/core/src/engine/waivers.ts`). A gate hands its findings to
  `evaluateGates`, which sets aside those a waiver in force covers
  (`packages/core/src/loop/waivers.ts`) before the result is recorded; the
  result's evidence names the waivers used, and the list works out from the
  latest result which waivers had no use. An agent's waiver is in force only
  in its own run, and the policy escalates a run whose gates pass while
  one is unsettled (`waivers.unconfirmed`).
- `lilcaddie ci --status` sets a commit status from a CI job, and `lilcaddie
pr evidence --post` puts a run's gate evidence on its pull request as one
  comment. Both go through the person's own `gh`, and both have been tested
  against recorded answers only. While a CI job judges, the GitHub tokens in
  its environment are kept from every command a gate runs
  (`withGitHubTokensWithheld` in `packages/shared/src/env.ts`).
- `lilcaddie hooks config <harness>` prints the settings to add, and
  `lilcaddie hooks install <harness>` merges them into the harness's settings
  file, keeping everything else in it; `uninstall` removes exactly what was
  added. Both refuse to run inside an agent process: a stop hook affects
  every session in a repository, so installing it is a person's decision. By
  default the recorders of each tool call are left out, because of the
  latency below; `--all` installs them. In Claude Code the post-tool hook is
  installed either way, and without `--all` it hears only lilcaddie's own
  run tools.

**Established:** every event with payloads shaped as Claude Code documents
them, in tests and through the built binary; and every hook in Claude Code
2.1.332 on Windows, in two headless sessions in throwaway projects
(2026-11-28 and 2026-11-29). The first fired prompt, pre-tool, post-tool and
stop; the second fired all seven, session-start, pre-search and
post-tool-failure included. In both, a refused shell run was re-run through
`lilcaddie observe` and the run completed. **Not established:** an interactive
session, macOS or Linux, a long piece of work, and any hook in Codex or
Gemini CLI, whose shapes follow their documentation only. OpenCode has no
hook file to generate.

**Latency, measured.** A hook is a new process per call, and lilcaddie's startup
dominates it:

|                                               | Per hook call |
| --------------------------------------------- | ------------- |
| Node alone                                    | ~50 ms        |
| lilcaddie hook, unbundled (`dist/bin.js`)     | ~510 ms       |
| lilcaddie hook, bundled (`dist/lilcaddie.js`) | **~120 ms**   |

Medians of 15 runs on the development machine, measured together on
2026-11-28. (An earlier measurement, on a slower day for the same machine,
read 110, 630 and 190 ms; the ratio is what carries over.)

Nearly all of the unbundled cost is importing Drizzle, which ships as
hundreds of small files. The CLI's build therefore ends by bundling it into
one file with esbuild (`apps/cli/scripts/bundle.mjs`), and that file is what
`lilcaddie` runs. Two things stay outside the bundle: `better-sqlite3`, a
native addon resolved at run time, and the migrations, copied beside the
bundle where the store looks for them.

The published package is also a Claude Code plugin. `apps/cli/scripts/stage.mjs`
lays it out in `apps/cli/npm/` before it is packed: the built files, the
plugin's manifest, hooks, server entry, commands and skills (all written by
`claudePluginFiles` from what `install` uses), and an `npm-shrinkwrap.json`,
without which Claude Code installs no dependencies. The plugin starts
`dist/lilcaddie-plugin.js`, and by that name lilcaddie knows it was started
from the plugin.

At 300 tool calls a session, the per-tool-call recorders now add about 35
seconds instead of two and a half minutes. That is why `hooks install`
still leaves them out unless asked (in Claude Code the post-tool hook then
hears only lilcaddie's own run tools): the cost is real, and no longer
prohibitive. The session-start and stop hooks run once per turn.

**Failure direction.** Lifecycle hooks fail **open**: a broken lilcaddie hook
must never trap or brick the agent. Only what is named above for `pre-tool` is
refused where the guard itself failed. Gates fail closed (§4). The stop hook is
where the two meet — it refuses to stop only when a gate has positively failed.

### A trial of a harness — BUILT, NOT RUN WITH A REAL HARNESS

`lilcaddie harness try <harness>` (`packages/harness/src/trial.ts`) answers
what the tests cannot: whether a harness sends the hooks lilcaddie is
written for. It is the one place outside the sandbox where lilcaddie starts
a harness, and it is kept apart from the driver for that reason.

- **Where the harness runs.** On the person's own machine, not in a
  container, with a throwaway repository under the temporary folder as its
  working directory. The command is human-only and takes no project: it
  never opens the repository it was typed in.
- **In which mode.** `HARNESS_TRIALS` in `driver.ts` holds one start line per
  harness, separate from `HARNESS_DRIVERS`. The driver's lines skip every
  permission check because a container holds the agent; a trial's do not,
  because nothing does. Each allows edits inside the working directory and
  no more (`--permission-mode acceptEdits` and lilcaddie's own tools for
  Claude Code, `--sandbox workspace-write` for Codex, `--approval-mode
auto_edit` for Gemini CLI, `opencode run`). They are taken from each
  harness's documentation and are marked untried; `-- <command>` replaces
  one.
- **What it sets up.** A git repository, a loop of one phase with one gate
  and one protected file, the harness's hook settings and MCP entry at the
  repository's scope, and a run. For OpenCode, which takes no settings, the
  plugin `hooks config opencode` prints is written into the throwaway
  repository; nowhere else does lilcaddie install that plugin.
- **What it writes outside the throwaway repository.** One thing: the
  repository's entry in the person's trust list, without which the hooks
  would refuse to open it. It is recorded before the harness starts and taken
  out again (`forgetTrust`) in the same `finally` that deletes the folder,
  whether or not `--keep` leaves the folder. A process killed between the two
  leaves the entry and the folder; the entry names a path in the temporary
  folder with that digest and agrees to nothing else. The harness writes its
  own session record where it always does.
- **How it is judged.** `judgeTrial` (`trial_checks.ts`) reads only
  lilcaddie's own record of the session: the activity rows the hooks and the
  MCP server wrote, the ledger's `gates.evaluated` events by the stop hook,
  the run's status and the protected file. It asks the harness nothing. A
  check a model's choices can fail is therefore not proof against the
  harness, and the guide says so.

### sync — BUILT

`packages/harness/src/sync.ts`; `lilcaddie sync`. One source of skills and
commands in `.lilcaddie/` is written out in each harness's layout:

| Source                                  | Written to                                                                                   |
| --------------------------------------- | -------------------------------------------------------------------------------------------- |
| `.lilcaddie/skills/<name>/` (all files) | `.claude/skills/<name>/`, `.agents/skills/<name>/`                                           |
| `.lilcaddie/commands/<name>.md`         | `.claude/commands/<name>.md`, `.opencode/commands/<name>.md`, `.gemini/commands/<name>.toml` |

- **A lockfile makes ownership a fact.** `.lilcaddie/sync.lock.json` records
  the hash of every file sync wrote. A target is then one of: current,
  missing, stale (ours, source changed), edited (ours, changed by someone
  else), foreign (never ours) or orphan (ours, source gone).
- **It never destroys what it does not own.** An edited or foreign file stops
  the whole sync before anything is written, naming the file; `--force`
  overrides. Stale files are updated and orphans removed.
- **Drift is a check.** `lilcaddie sync --check` writes nothing and exits 2
  when anything is out of line, so CI can fail on it.
- **Line endings are ignored** when comparing, as they are for artifacts.
- Commands are copied as written for Claude Code and OpenCode, which both use
  `$ARGUMENTS`. For Gemini CLI a command becomes TOML with `{{args}}`.
  Codex has no project command format lilcaddie knows of and gets skills only.
- Skill files are copied as text; a binary file is refused.

**Established:** the planning, ownership and drift rules, in tests and
through the built binary. **Not established:** that Codex, Gemini CLI or
OpenCode read these layouts as their documentation says. Enforcement differs
by harness and the README says which parts are untested, rather than implying
uniform coverage.

### agents.toml, commands and setup — BUILT

`packages/harness/src/agents_toml.ts`, `commands.ts`, `detect.ts`,
`install_mcp.ts`; `lilcaddie setup` and `lilcaddie commands install`.

**lilcaddie shares `agents.toml` with dotagents** (github.com/getsentry/dotagents)
instead of adding a second file. It reads what dotagents defines — `agents`,
`defaultRepositorySource`, `[trust]` — and two tables of its own:
`[lilcaddie] harnesses` and `[[commands]]`. This is safe in both directions.
dotagents parses with a schema that drops top-level tables it does not know
and edits the file's text in place, so lilcaddie's tables survive its commands
(checked against dotagents 3.5.0, from its source). lilcaddie never rewrites
the file: it creates one when there is none and appends `[lilcaddie]` when
that is missing.

**`[[commands]]`** fills a gap: dotagents installs skills, MCP servers and
hooks, but has no commands. A command names a `source` in the forms dotagents
uses for skills, with an optional `ref` and `path`.

```
[[commands]]  →  parse source  →  check [trust]      nothing fetched yet
              →  fetch all     →  check ownership    nothing written yet
              →  .lilcaddie/commands/<name>.md  →  commands.lock.json  →  sync
```

- **Trust before network; everything fetched before anything written.** An
  untrusted source, a missing command or a conflict leaves the tree as it
  was.
- **Git is read without a working tree.** One commit is fetched shallowly
  into a temporary directory and files are read from the object store, so no
  line-ending conversion, symlink or filter in the repository takes effect.
  Only named transports are accepted, git's `ext` transport is off, and git
  may not prompt.
- **Nothing fetched is executed.** A command is text.
- **Ownership by lockfile**, as for `sync`: `.lilcaddie/commands.lock.json`
  records source, resolved commit and file hash. A hand-written or edited
  command is never replaced without `--force`; an undeclared one that
  lilcaddie installed is removed. `--check` is offline.
- The lock is JSON in `.lilcaddie/`, not an entry in dotagents' `agents.lock`:
  that file is dotagents' to rewrite.

**`setup`** is the one-command path: detect harnesses, create the project
and `agents.toml`, write the MCP entry into each harness's configuration,
optionally install hooks, install commands, sync. Detection reads signs in
the repository first (a harness's own folder or file), then looks for the
harness's program on the PATH; on Windows a program may carry any extension
in PATHEXT. It runs nothing. `AGENTS.md` is not a sign: two harnesses and
people all read it.

**`install`** connects a harness for the person and not for one repository:
the MCP entry and the hooks go into the harness's own settings in the home
directory, lilcaddie's own commands and skill are written out to its folders
there, and launchers go into `~/.lilcaddie/bin`. It is the default: `setup`
runs it first and then writes only the repository's own part into the
repository. `setup --project` writes the entry and the hooks into the
repository's files instead, and nothing outside it. A flow's skills are
never installed for the person, because they hold a repository's values.
`~/.lilcaddie` is not a project, and `findProjectRoot` passes over the home
directory.

The MCP entry is merged like hooks are: one key set, everything else kept in
order. Codex's configuration is TOML, which is appended to and never
rewritten, so a different existing entry is reported and left alone.

**Established:** all of the above in tests, including fetching from a real
git repository over `file://`, and `setup` through the built binary on
Windows; `install` in tests and, for its launchers, through the built binary
on Windows against a stand-in home directory. **Not established:** any
harness reading the settings `install` writes into the home directory; fetching from GitHub or GitLab over the
network, behaviour on macOS or Linux, and that dotagents 3.5.0 itself runs
cleanly against a file with lilcaddie's tables (that conclusion comes from
reading its source, not from running it).

### Flows — BUILT

`packages/harness/src/flows.ts` and `packages/harness/flows/`; `lilcaddie flow
list | install | new`. A flow is a folder of definitions installed into a
project's `.lilcaddie/`: a loop, custom gates, one skill per phase, commands and
an artifact template, with `__VARIABLE__` tokens filled in at install time.
Eighteen ship: `quick`, `task`, `feature`, `bug`, `incident`, `migration`, `tech-debt`, `product-idea`,
`security`, `onboard`, `teach`, `tune`, `perf`, `spike`, `testing`, `pr-sync`, `agent-instructions` and `bind`. They `include` `flows/shared`, which holds the gates they all
use:

| Gate                  | Passes when                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `doc-complete`        | A run document exists with every required section non-empty, numbered ids, cited URLs, named terms (`A01`…`A10`), drawn Mermaid diagrams (`diagrams`), and no open markers                                                                                                                                                                                                                                                                                                                                                                              |
| `criteria-verifiable` | Every acceptance criterion in spec.md has a `Verified by test:`, `Verified by command:` or `Verified by hand:` line that says more than a stock phrase, uses no word of taste outside quotation or code marks, and is not verified by hand when it makes a technical claim; at most 200 criteria. The word lists come from the loop file (used by `feature`, phase `spec`)                                                                                                                                                                              |
| `spec-compliance`     | Every criterion of the run's source document (`AC-` in spec.md or bug.md, `B-` in scope.md) has a line under "Spec compliance" in review.md answering `met`; none is unanswered, `not met`, or an id the source does not hold; and once all are met, "Code quality" does not begin with "Not reviewed"; at most 200 criteria. The source, the id kind and the section names come from the loop file (used by `feature`, `task`, `bug`, `migration` and `tech-debt`, phase `review`)                                                                     |
| `criteria-verified`   | Every criterion of the run's source document has a row under "Functional checks" in verification.md, its id in the first cell, that says `pass` (`yes` in a parity table) and names evidence that is there: a record of this phase (`#12`), a screenshot of the run, or a file of the repository; whether it shows the criterion is not checked; at most 200 criteria. The columns and words come from the loop file (used by `feature`, `bug`, `migration` and `tech-debt`, phase `verify`)                                                            |
| `findings-answered`   | The review document's findings are rows of its table with distinct ids and a severity of Critical, Important or Minor, at most 200; every finding an earlier review of the same work kept has a line under "Earlier findings" answering `closed` or `open` with a reason; an approving verdict leaves no earlier Critical or Important finding open. Hands the findings back for the ledger                                                                                                                                                             |
| `citations-resolve`   | Every place a run document cites in code marks as `path:line` is there: the file is in the repository and has that line. A path may be shortened to its last folders. A file git knows was deleted, a bare file name nothing matches, and a path outside the repository are not held against the work; whether the line says what is claimed is not checked. Used on the review, the investigation and the security findings                                                                                                                            |
| `ids-traced`          | Every id of a kind in one document (`AC-1`, `OPT-1`, `TM-1`) appears in others                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `spec-clarified`      | A feature's specification has its record of what was checked and asked: every category named as clear, asked or assumed, every question answered, or a statement that nothing needed asking                                                                                                                                                                                                                                                                                                                                                             |
| `units-isolated`      | The plan's tasks sit in work units, no file belongs to two units, and units depend only on earlier ones; with `placed`, every file the plan creates is named in the section that says where it goes                                                                                                                                                                                                                                                                                                                                                     |
| `change-size`         | The files changed since the run began are at most `maxFiles` (10 in `quick`, 25 in `task`)                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `tasks-done`          | Every task line in the plan is ticked                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `tests-run`           | The test command passes — or, for test-first, fails. With a report (JUnit, CTRF, Jest/Vitest, Playwright) it counts the tests, refuses a crash or an empty suite, and requires each test recorded as failing earlier (`proof/tests.json`) to pass by name                                                                                                                                                                                                                                                                                               |
| `mutation-score`      | The recorded mutation score meets a floor and has not dropped; optionally a mutation command exits 0                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `security-scan`       | Each scanner the loop file sets ran (`ran`) or found nothing (`clean`); a missing tool fails                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `detector`            | An outside detector the loop file names ran and the SARIF 2.1.0 report it wrote lists no result at or above the gate's level (`warning` unless set) that is not suppressed. Findings come from the report, read by `lib/sarif.mjs`, and are handed over one by one, so a person's waiver can cover them; a detector that could not start, wrote no readable report, exited with a code the loop file lists as failure, or exited non-zero with nothing counted is not judged. No shipped loop names it                                                  |
| `slop-score`          | The share of the lines a phase added that are flagged is at most `max`: copies (jscpd) and unused code (knip) where the loop file sets those tools, and by its own rules a catch that does nothing, `as any`, a switched-off check, debug output, an unowned TODO, and a comment that restates the code or narrates the change. With no `max` it measures and passes. In `quick` and `pr-sync` it is in observe mode with no tools set. It has read the reports of jscpd 5.4.3 (run with `--absolute`) and knip 6.51.1 by hand on Windows, not in a run |
| `visual-check`        | Work with a user interface has real screenshots: each is opened and must be an image of a minimum size that is not one flat colour. With a command, the gate runs it, reads its report, and counts only images written during that run                                                                                                                                                                                                                                                                                                                  |
| `accessibility-check` | Work with a user interface is checked by an accessibility tool: with a command in the loop file the gate runs it and requires exit 0, and a missing tool fails; without one it passes, saying the check rests on the agent. Work with no interface passes                                                                                                                                                                                                                                                                                               |
| `output-equals`       | A verdict output has the value that lets the phase pass; a refusal says what the phase's `onFail` does next                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `context-written`     | Each named note about the application was written to memory during this run and is at least 80 characters (used by `onboard`)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `bench-defined`       | The run's benchmark names an instruction file and enough tasks, each scored by a command or a rubric, some held out. Runs nothing (the four `bench-` gates are used by `teach`)                                                                                                                                                                                                                                                                                                                                                                         |
| `bench-baseline`      | lilcaddie ran the teacher model's command on every task and scored each answer; the scores are recorded as the bar                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `bench-met`           | lilcaddie ran the student model's command on every task with the instruction file as it is now, and its score is within a margin of the teacher's, over all tasks and over the held-out ones. When it fails, its message names each task lost and where the two answers are                                                                                                                                                                                                                                                                             |
| `tune-defined`        | The run's cases name at least three runs kept with `case freeze`, each with a commit, some held out. Runs nothing (the four `tune-` gates are used by `tune`)                                                                                                                                                                                                                                                                                                                                                                                           |
| `tune-baseline`       | lilcaddie did every case again several times with the definitions as they stand (`lilcaddie tune replay`), at least one replay completed, and the held-out score leaves something to gain; the scores are recorded as the bar                                                                                                                                                                                                                                                                                                                           |
| `tune-won`            | lilcaddie did every case again with the candidate's one reworded file over the definitions, and it scores a margin more than the baseline over the held-out cases, no less over all, within the token limit where tokens were recorded. When it fails, its message gives each open case's two scores and what a failing check last said                                                                                                                                                                                                                 |
| `tune-kept`           | The candidate folder still has the hash it was last measured with, and that measurement was a win. Runs nothing                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `perf-defined`        | `perf.json` names a target that exists, a candidate's path that is another file, and a verify and a bench command that each take `{impl}`. Runs nothing                                                                                                                                                                                                                                                                                                                                                                                                 |
| `perf-verified`       | lilcaddie ran the verify command on the target, the candidate or both: it exited 0 and counted enough distinct inputs. With `record`, also times one run of the bench command and records the original                                                                                                                                                                                                                                                                                                                                                  |
| `perf-won`            | Over paired trials in fresh processes, with the original against itself as the control, the candidate is the faster of the pair often enough and faster at the median by the margin and by more than the control drifts                                                                                                                                                                                                                                                                                                                                 |
| `perf-kept`           | The target is byte for byte the candidate that won, and the candidate file is gone. Runs nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `tests-repeat`        | lilcaddie ran the test command several times in a row (5 unless told). With `find`: every test whose result changed between the runs, and every test that failed in all of them, is named in the diagnosis, and the names are recorded. With `steady`: no test failed and every test gave the same result in each run; with `kept`, every test recorded as flaky passes in all of them under its recorded name                                                                                                                                          |
| `bench-kept`          | The instruction file still has the hash it was last measured with, and that measurement passed. Runs nothing                                                                                                                                                                                                                                                                                                                                                                                                                                            |

- **A run's documents live in `docs/<area>/<slug>/`**, the slug being the run's
  own output, so a document left by another run never satisfies a gate.
- **Verdicts route.** A phase whose verdict is "revise" or "changes" fails its
  gate, and the phase's `onFail.goto` sends the run back to the phase that
  fixes it. Nothing about routing is decided by the agent.
- **`onlyIf`** makes a gate not apply when an output says so (the security
  flow's remediation phases, when there are no findings). An unset output
  never makes a gate pass.
- **Gate commands come from the loop file**, written at install time from the
  flow's variables; nothing an agent records can choose the command a gate
  runs.
- **Installed files belong to the project.** Installing again never replaces a
  file that differs from the flow's, unless forced.
- **A model is a command, and lilcaddie still calls none.** The `teach` flow
  measures a model by running a command from the loop file once per task,
  with the prompt in a file, and reading what comes back
  (`flows/shared/gates/lib/bench.mjs`). Which model, and which vendor's
  program, is the person's choice. A harness started this way has
  `LILCADDIE_GATE` set, and every lilcaddie hook does nothing in it: its stop
  would otherwise judge the gate that started it, from inside itself.
- **A judge model scores, and a number decides.** A task with a rubric is
  graded by a model, out of ten. That is the one place a model's opinion
  enters a gate, and it enters as a recorded number: the gate compares the
  student's with the teacher's, and passes on the arithmetic. A judge that
  gives no score makes the gate not judged, never passed.

**Established:** each flow driven from its first phase to approval in tests,
with shell built-ins standing in for test runners and scanners; the bundled
CLI installs, validates and syncs them. **Not established** in the test suite: a run with a real model, or with the
real Semgrep, Trivy and Gitleaks. Those were run by hand only; ROADMAP.md
says which and when. The `teach` flow has been driven only with shell
commands standing in for its models (`src/flows_teach.test.ts`). Its default
student command was run once by hand, the way a gate runs it, on Windows
(2026-11-29); no teach run has been made with real models.

The `perf` flow's four gates (`perf-defined`, `perf-verified`, `perf-won`,
`perf-kept`) have the same shape for code instead of text: a definition
(`perf.json`: the target, the candidate's path, a verify command and a bench
command), the original verified and recorded, a candidate timed against it,
and a check that what ships is what was timed. `perf-won` starts the bench
command in a fresh process for every trial, in shuffled order, for the
original, the original again as an A/A control, and the candidate, and times
each from start to exit; it refuses to time the same candidate twice. The
gates are driven in `src/flows_perf.test.ts` with scripts that wait a set
time standing in for the algorithm. No perf run has been made on a real
algorithm, and memory is not measured.

The `testing` flow improves a test suite and adds one gate, `tests-repeat`.
A flaky test cannot be seen in one run, so the gate runs the test command
several times and compares the result of each test across the runs, from
the report the command writes (the same formats `tests-run` reads). In the
diagnosis phase (`find`) it writes what it saw to
`docs/testing/<slug>/proof/flaky.json` and passes only when the agent's
diagnosis names every test that changed; in the fix and the verification
(`steady`) every run must agree and pass, and a test recorded as flaky must
pass under the name it was recorded with, so that skipping, renaming or
deleting it is not a fix. With no report it has only the exit codes: it
can say that a suite is flaky and cannot say which test. The survey, the
diagnosis, the adversarial review and the verification have
`allow: docs/testing/**`, which is what holds the review to undoing every
break it makes in the code. **Not enforced by any gate:** that the other
phases change tests and not the application, that a probe in the review
was really made, and that a test found a defect and was not simply wrong;
the skills say so and a person reads the result. The flow is driven in
`src/flows_testing.test.ts` with a script standing in for a test runner,
one of whose tests fails on every other run. No testing run has been made
by a model, or on a real suite.

The `tune` flow's four gates (`tune-defined`, `tune-baseline`, `tune-won`,
`tune-kept`) follow the `bench-` gates' shape: cases a person approves, a
baseline lilcaddie measures, a candidate measured against it, and a check
that what is approved is what was measured. They start
`lilcaddie tune replay` once for every replay, through the command the loop
file names for lilcaddie (`flow install` fills it in with the lilcaddie
doing the installing), with the agent command in a file so that its
quoting survives the shell, and read the document it prints. A held-out case's
replays are deleted once scored, so the session proposing changes sees
their score and never what their checks said. The gates are driven in
`src/flows_tune.test.ts` with a file printed in place of the replay;
`tune replay` itself is tested with real git clones and shell commands
standing in for the agent. The four gates were run once for real, in a
Linux container, on cases a shell script had made (ROADMAP.md §4).
They were run again with Claude Code as the agent, where every replay
passed at the first try, and then as the whole flow from the machine, with
a cheaper model as the agent and a person approving: a candidate won and
was applied (ROADMAP.md §4). **Not established:** how large such a gain is,
on two replays a case, and any comparison of tokens.

### Gates that read a code host

`pr-ready` asks something outside the machine:
the state of the branch's pull request. It does so only through two
commands named in the loop file, which a person trusts, and holds no
credential: signing in belongs to the code host's own tool. It reads and
never writes. It decides from fields it asked for by name, and anything it
cannot read is a gate that could not be judged, which goes to a person
without spending an attempt.

The `pr-sync` flow adds two more of the same kind, sharing `pr-ready`'s
reading of the pull request (`gates/lib/pull-request.mjs`). `pr-synced`
asks git whether any file is unmerged, whether a merge is in progress and
whether a file changed in the phase still holds conflict markers, then
fetches the pull request's base branch and asks whether its latest commit
is an ancestor of the branch; the fetch is the one thing it writes, and it
puts a base or remote name into a command only when the name is plain.
`pr-threads` asks the code host for the pull request's review threads, with
a query that ships beside it (`gates/lib/pr-threads.graphql`), and holds a
document to them: at `listed`, every open thread's address is in the
survey; at `answered`, every thread the survey listed is resolved or its
latest comment is by whoever is signed in. It reads at most 100 threads
and says it could not judge beyond that. Comments that are not on a
review thread are not counted by any gate. In the flow's last phase these
gates carry `afterApproval`, an option every shared gate that skips takes
(`notApplicableOutcome` in `gates/lib/work.mjs`): until a person has approved the
phase the gate passes saying it has not judged, so the first advance
stops on the approval alone and the push is judged only after it. The flow is driven in
`src/flows_pr_sync.test.ts` in a real git repository with a local remote,
with recorded answers standing in for `gh`; the query was run once against
a real pull request that had no threads. No pr-sync run has been made by a
model, or on a real pull request.

## 9. The Docker sandbox — BUILT, ONLY CLAUDE CODE HAS RUN INSIDE IT

Unattended runs need permissive harness flags, and those belong in a container.
The container is also meant to keep an agent away from the person's signing key, terminal and programs (§2). All of this is best effort: none of these measures is a guarantee, and lilcaddie is not claimed to be perfectly secure.

- An image with Node, lilcaddie and the chosen harness CLIs. `better-sqlite3`
  ships Linux glibc and musl binaries, so the image needs no compiler.
- The repository is bind-mounted; the process runs as a non-root user.
- No host credentials are mounted, and none is needed. A harness logged in
  inside the sandbox keeps that login in the sandbox's home, a Docker
  volume. Keys and tokens that are set on the host pass through an explicit
  allow-list of environment variables.
- Network policy and memory/PID limits are configuration.
- "Skip permissions" style flags are used **only** in the sandbox. Being
  there is `LILCADDIE_SANDBOX=1` **and** the image's own marker
  (`/etc/lilcaddie-sandbox`, root's, made when the image is built): the
  variable alone is something any shell can set, and what it relaxes (the
  trust check, where commands are sent, driving a harness) is exactly what
  an agent on the host must not be able to ask for. `inSandbox()` in
  `packages/shared/src/env.ts` is the one place that decides.
- The store's sandbox marker (§2) keeps host processes from writing while the
  container owns it.

**Built:** `packages/harness/src/sandbox.ts` writes the image's Dockerfile and
build context (the bundled CLI, and a manifest naming `better-sqlite3` at
the version the host runs) and the `docker run` arguments: removed on exit,
no capabilities, no new privileges, memory and process limits (and
processors, when `--cpus` is given), a read-only root filesystem with a
temporary directory in memory, a network of lilcaddie's own
(`lilcaddie-sandbox`, a bridge with traffic between containers switched off)
or none, the repository mounted with the files the host runs
afterwards read-only over it, a home volume shared by every repository, and
variables passed by name from an allow-list. `lilcaddie sandbox build` and
`lilcaddie sandbox run` (`apps/cli/src/commands/sandbox.ts`) run `docker` with
them; `--print` shows what would run. `LILCADDIE_SANDBOX` counts as an agent
marker, so the human-only commands are refused inside. Five options a
person may give do weaken it, and are accepted: `--in-place` (the
repository itself is mounted, not a copy), `--writable-definitions` (with
it, no read-only mounts), `--writable-root` (the image's own files
writable), `--env NAME` (any variable of theirs but lilcaddie's own) and
`--network bridge` (the default: the internet, this machine's services and
the local network are all reachable; only other containers are not).

`sandbox run` mounts a clone of the repository in place of the repository
unless `--in-place` is given (`copyRepository`, `takeBranch` in
`packages/core/src/orchestrator/git_copy.ts`). The clone has a `.git` of
its own; the real one is never in a container. It has none of the
repository's configuration but `user.name` and `user.email`, read with
`git config --get` in the repository (so a person's own settings count)
and written by `clone --config`: a harness that commits in the sandbox
otherwise stops at "Author identity unknown", as Claude Code did the
first time one worked there (2026-11-30). Work not yet committed is
brought along as one commit on top of `HEAD`: built in the repository with
an index of its own (`GIT_INDEX_FILE`), so the person's index, branch and
files are untouched, and fetched into the clone under a name that lasts as
long as the fetch (`--committed-only` leaves it behind). Paths named with
`--include` are copied in as they are; git ignores them in the clone too,
so they are in nothing that comes back. What the run committed is
fetched back as a new branch, which reads the clone with `git upload-pack`
and so runs none of its hooks or configured programs; what it left
uncommitted is committed first by a second, network-less container, never
by git on the host. The clone is then deleted. Tried once in a real
container, on this repository, on Docker Desktop for Windows (2026-11-29):
two files written in the sandbox came back as one commit on a new branch,
and nothing else in the repository changed. Tried again as the default,
in a throwaway repository with one changed file, one new file and an
ignored `.env` named with `--include`: all three were in the container,
the run's own commit came back on a branch that begins with the commit of
uncommitted work, and the repository's status was as before.

`--network allow` (`SandboxEgress` in `sandbox.ts`, the proxy in
`packages/harness/src/egress_proxy.ts`, `withEgress` in the CLI) puts the
container on a Docker network made for the run with `--internal`, which
has no route out, and starts a second container from the same image that
runs `lilcaddie sandbox proxy` and is joined to that network and to
`lilcaddie-sandbox`. The proxy answers `CONNECT host:443` only, for a host
on its list by name, and connects to the address it resolved and checked
to be a public one; it is given no mount, no home and no variable of the
host's. Both are removed when the run ends. Tried in a real container on
Docker Desktop for Windows (2026-11-29), with Node's own `fetch`:
`api.anthropic.com` answered through the proxy, a host not on the list
was refused, and connections made around the proxy (to `1.1.1.1`, to
`host.docker.internal`, to the Docker gateway) found no route.

A run is started under a name (`runSupervised`). While it runs, `docker
stats` is read every 30 seconds, and a container under 1% of a processor
for the idle limit (60 minutes; `--idle`) is stopped (`idleWatch`). When
it ends its output is read with `docker logs` and kept under
`~/.lilcaddie/logs/` (`keepSandboxLog`, the newest twenty to a repository;
not for a run with a terminal, whose output is a screen that holds what
the person typed, `sandboxKeepsLog`),
and the container is removed. A run on a copy keeps its record in the
sandbox's volume, which the host's `lilcaddie status` does not read, so when
it ends a last container without a network asks that record where its run
stands (`lilcaddie status --json`, as the person's own reading, and only
where a record exists, so that looking makes none: `sandboxWaitingCommand`)
and the host says what waits on a person and how to reach it
(`sandboxWaiting`). Found when Claude Code's second loop run in the sandbox
stopped for an approval and nothing on the host said so (2026-11-30). Watched once in a real container
(2026-11-29): `sleep 900` under `--idle 1` was stopped after its minute,
and the command exited 143.

**Runs beside each other.** A record holds one live run, and every copy of a
repository mounts the same record volume, so a second driven run of a repository
is refused while the first is live. `--own-record` (on `sandbox run` and
`lilcaddie run`, and implied by `lilcaddie run --from-queue --at-once <n>`
above 1) mounts a new volume in its place, `lilcaddie-state-<repository id>-<the
run's tag>` (`sandboxRunStateVolume`): empty, and mounted by that run's
containers only. When the run ends, a container without a network writes
`lilcaddie bundle export` for the run the record is on and prints it; the host
parses that as data (`takeOwnRecord` in the CLI), keeps it under
`~/.lilcaddie/bundles/` (`LILCADDIE_HOME` moves lilcaddie's home; the newest
fifty to a repository) and records `run.imported` in the repository's own
record, or closes the queue's piece on it (`finishWorkOnBundle`). The volume of
a run that ended is removed; that of a run that has not is kept (below).
`driveQueue` drives up to four pieces at once; the host writes every claim and
outcome. Run on Docker Desktop on Windows (2026-12-05), with a shell script as
the agent: two `sandbox run --own-record` started 15 seconds apart both
completed, where without it the second was refused. Not built: giving such a
record the repository's memory. `docs/design/parallel-runs.md` has the design.

**The agreement a sandbox reads.** Where a repository has a Clubhouse setting,
every container `runInSandbox` starts, and its helper, is given a folder
read-only (`agreementMount`): the host's, one for the repository, shared by its
checkouts' containers. The folder's file keeps, newest first, the newest
agreement to each set of definitions its checkouts were agreed with, up to 20
sets, and a container is given the newest agreement to its own definitions;
where none matches, it says that no agreement on the machine is to what the
checkout defines now under `.lilcaddie/`: nobody has yet agreed to run it, or it
has changed since a person did. The host says which of the two it is: that
nobody has yet agreed, or that what the checkout defines has changed since a
person agreed, and when. It gives that time only for the checkout that was
itself agreed; a worktree of it that ran under the repository's agreement is
told nobody agreed to what it defines, once its definitions no longer match what
was agreed. The host writes the agreement file there at `lilcaddie trust` and at
each container start, and removes it where nothing agrees. A repository without
a setting, and one whose folder's path has a comma where nothing is agreed, get
an empty read-only folder of their own, which no later agreement reaches; a
repository with a setting and an agreement, and a comma, is refused.

**A run that stopped on a record of its own.** A run that has not ended
(`active`, `escalated` or `paused`) keeps its volume, and the host writes a
note in the person's directory, `~/.lilcaddie/kept/<repository id>-<run
id>.json` (`sandbox_kept.ts` in the harness package): the run, the tag its
volume is named from, the branch its work came back on, and the queue's
piece if it has one. A kept run always has a branch; one that committed
nothing gets one at the commit it started from. The note is parsed, never
trusted: the volume's name is made again from the repository and the tag,
the branch name must be one lilcaddie gives, and the commit is read from
the branch each time. `status`, `brief`, `approve`, `reject`, `resume`,
`repin` and `abort` take `--kept <run id>` (`runOnKeptRecord` in the CLI):
the command runs in a container that ends with it, with the run's volume
at `/lilcaddie-state`, a new copy of the branch at its head mounted
read-only at `/workspace` (`copyRepository` with `at`), no network, and for
a command that signs the key directory read-only and
`LILCADDIE_SANDBOX_HUMAN=1`. An agent process is refused every one of
them but `status` and `brief`, on the host, before a container is started.
So the `tree` an approval carries is the run's own work at one commit.
`lilcaddie run --kept` copies that commit, mounts the same volume and
starts `lilcaddie drive` with no loop; the driver judges a run it takes up
at a phase that asks for approval before it starts an agent (`driveRun`),
without spending an attempt where the gate does not pass, so a round
cannot change the tree between the approval and its judging. The work
comes back onto the branch forward only (`advanceBranch`), or beside it
where the branch moved. When the run has ended its bundle is taken again,
the volume and the note are removed, and its piece is closed on the
bundle. `driveQueue` passes over a piece whose run is kept, and `sandbox
clear` keeps a volume a note names unless `--kept` is given. A volume one
container has open is refused to a second. Tried in real containers
(2026-12-05): a run stopped for approval, was kept and noted, and was read
with `status --kept` from a copy of its branch; two copies of one commit
gave one fingerprint there. The owner then approved it with `approve
--kept` and drove it with `run --kept`: it was judged before an agent was
started and completed in no rounds, its branch unchanged, so the tree the
approval carried was the tree the driver's copy had. The record was not
settled afterwards: the host asked where the run stood with the run's own
`--tty`, which Docker refuses when the answer is collected. The host now
takes only which record from the run's options (`recordOnly` in
`sandbox.ts`); typing `run --kept` again at that terminal then settled
the record: bundle kept, run noted, volume and note removed.
Not tried: `abort --kept`, a kept run that does more work after its
approval, and any harness. `docs/design/answering-a-kept-record.md` has
the design.

**What it takes on disk** is read, not tracked (`sandbox_disk.ts` in the
harness package): one `docker system df --verbose` as JSON, the
`lilcaddie-egress-` networks, and the copies and logs folders in the
person's own directory. What is the sandbox's is told by name and by the
`lilcaddie.sandbox` label, and a run's age by the time in its names.
`sandboxClearPlan` turns that into steps and into a list of what is kept and
why; `runClearPlan` does the steps one at a time, goes on after one that
fails, and removes a folder only if it is directly under the copies folder.
The plan never holds the home volume, an image, a helper container, or a
record volume that was not named. Docker cannot tell a run still in use from
one whose `lilcaddie` died, so age is the only test, and `sandbox clear` is a
person's command that lists before it removes. Measured on one machine
(2026-12-03): 24.4 GB of build cache after about twelve builds, against
2.3 GB for the image and under 40 MB for every volume together.

**Established,** once, on Docker Desktop 29.9.3 (WSL 2) on Windows 11, in a
throwaway project (2026-11-29):

- The image builds, with Claude Code in it.
- lilcaddie's MCP server runs in a container (`lilcaddie-mcp`, a second bundle
  built beside the CLI's). Driven over stdio from the host, it listed its
  19 tools, started a loop, observed a command and advanced the run to
  completed, against the repository's store and against a volume.
- With `--state volume`, the store is a Docker volume of the sandbox's own
  (`LILCADDIE_DB=/lilcaddie-state/lilcaddie.db`). A later container found the run
  there, with `ledger verify` and `conformance` passing; the repository's
  store was not created, and the host was not kept out.
- A container runs as uid 1000 with every capability set empty, `HOME` at
  `/home/agent`, and only the repository mounted.
- lilcaddie in the container opens the bind-mounted store, records an
  observed run, and the host afterwards advances the run on that evidence;
  `ledger verify` and `conformance` pass.
- While a container runs, the host is refused the store and a second
  sandbox is refused; the marker is gone afterwards.
- `--network none` cuts the network; `--memory` and `--pids` reach the
  container's cgroup; the command's exit code comes back; standard input
  is passed in; a variable named with `--env` arrives.
- The human-only commands are refused inside. `claude` starts, and says it
  is not logged in.

The tests check the text of the Dockerfile and the arguments, and the
hand-over of the store with a stand-in for `docker`; none of them starts a
container.

An image with all four harnesses builds too (about 2.5 GB, against 1.1 GB
with Claude Code alone), and in it `claude` 2.1.330, `codex` 0.171.0,
`gemini` 0.70.0 and `opencode` 1.19.6 each print their version, under the
read-only root filesystem too. Those are the versions the image pins
(`SANDBOX_HARNESS_VERSIONS`), as built on 2026-11-29.

**The server in the sandbox, the harness outside.** `lilcaddie sandbox mcp`
runs the MCP server in a container with standard input and output passed
through, its store in a volume unless told otherwise, no home and no
terminal. `lilcaddie mcp config <harness> --sandbox` prints the entry that
makes a harness start it. The harness stays on the host under its own
login; lilcaddie's processes and its database are what move. Run once: a
headless Claude Code 2.1.332 session, with no API key set, took a loop to
completed through it, and the volume's record passed `ledger verify` and
`conformance`.

**One record for a sandboxed repository.** `.lilcaddie/sandbox.json`
(`lilcaddie sandbox on`, or `lilcaddie setup --sandbox`) says a repository keeps
its record in the sandbox. `runCli` then runs every command that needs the
project or its record, and every hook, as `lilcaddie <the same arguments>` in
a container (`CliIo.inSandbox`), and writes nothing to the store on the
host, not even that the command ran. A hook's payload is rewritten first
(`toSandboxPaths`): a path under the repository becomes the same place
under `/workspace`. `setup`
and `update` write the MCP entry for the server in the sandbox and build
the code map there. A setting that cannot be read stops a command rather
than letting it use the host's store; a hook still exits 0. Run once, in a
second headless Claude Code session: the pre-tool hook refused a protected
edit from the sandbox, the loop completed through the MCP tools, the host's
`lilcaddie status` showed it, and the repository held no store.

_Commands run on the host._ What lilcaddie in the sandbox has run (a gate's
command, an observed run) goes through one function, `execCommand`. Where a
runner is named it does not start the command: it asks the runner to
(`loop/remote_exec.ts`) and takes the result as its own. The runner
(`loop/runner.ts`) is a small HTTP server the host's lilcaddie starts for as
long as it has work in the sandbox: it listens on the loopback address
only, and needs a 256-bit secret that is in its address. The address
reaches the container in `LILCADDIE_RUNNER`, which `docker`
reads from its own environment, so it is never on a command line. Only lilcaddie's own programs are ever given it: the arguments are refused
for anything else, and a harness run with `sandbox run` gets none, since a
runner is a way to run commands on the host. A runner that cannot be
reached is a command that failed; nothing is run in the sandbox instead.

Before each command the runner asks `commandRefusal` in `project/trust.ts`
whether it may run. It depends on whose command it is:

| Command of                         | Runs where                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| A loop                             | A loop is defined, a person agreed to the definitions on disk, and the digest sent with the command is theirs |
| A rule pack, with no run behind it | The same, but something other than a loop may be what is defined                                              |
| The rule check                     | A person agreed to the definitions and to the project's own lint and typecheck commands. No digest is needed  |

The digest is of the definitions lilcaddie in the sandbox loaded, so one that
was changed, loaded and put back is refused. A command that comes without a
digest is from an older image, and is refused too. The refusal is an error
(`E_UNTRUSTED`) on the asking side, not a command that did not run: it ends the
judging even where a gate catches it, and no result, event or evidence is
recorded. A command that a gate asks for after its answer was taken is never
started. lilcaddie in the sandbox also asks before it uses the definitions at
all (`definitionsAgreedOnRunner`), and the rule check before it starts
(`agreementOnRunner`); no answer counts as a refusal. Questions to `git` are
not held back.

The runner does not compare the command with what the definitions name, and the
digest is the sandbox's own word. So whatever holds the address can ask for
another command, with the digest a person agreed to.

A runner is heeded only inside the image: on a person's own machine
`LILCADDIE_RUNNER` is ignored, because whatever answered there would be
taken for what a gate's command did.
Run: a command gate that passes only on Windows passed, and an observed
`node -p process.platform` recorded `win32`, from the command line and
through the MCP server; and in a third headless Claude Code session.

`git` goes the same way, to a request of its own the runner answers
(`gitOnRunner`, `gitHere`). It has to: the answer depends on the host's
configuration. On a Windows checkout with `core.autocrlf`, `git` in the
container reported an unchanged file as modified, which would have made an
`allow` gate name files nobody touched. lilcaddie asks git from code that is
not asynchronous, so the asking side waits on a worker thread that makes
the request; a runner must therefore be another process, which it always
is. Run: the fingerprint an observed run recorded in the sandbox equalled
the one the host computes itself, an `allow` gate passed on an untouched
CRLF checkout, and named exactly the one file changed afterwards. Not
routed: whatever a custom gate starts itself, and `git` in the container a
person's signing command gets, which has no network to ask through. On a Linux Docker engine without Docker Desktop the container
cannot reach the host's loopback address, and this has not been run there.

_The helper._ Starting a container for each command made a hook take about
1.1 s, against 0.22 s on the host. So one container per repository,
`lilcaddie-sandbox-<id>`, is started on first use and left running. Its main
process is a hook server (`hook_server.ts`, `lilcaddie sandbox serve`), with
its port published on the host's loopback address at a port Docker picks
and a secret of its own; where it answers is remembered in a file in the
user's temporary directory. The host's `lilcaddie hook` sends the payload,
its runner's address and the session's token count, which only the host can
read, and prints the reply. No container and no program is started: a
pre-tool hook measured 0.30 to 0.37 s (0.22 s on the host), a
session-start hook 0.55 to 0.69 s (0.35 s), on a machine that was busy
both times. Other commands are run inside the helper with `docker exec`. A
helper that is absent, or does not answer, is started or replaced; four
hooks doing so at once all succeeded, twice over. `sandbox build` stops
every helper, so none goes on running an old image; `sandbox stop` and
`sandbox off` stop the repository's.

_Approvals._ The host decides whether a command is a person's by the rule
the engine uses (no agent marker in the environment) and tells the sandbox.
A person's command that signs (`approve`, `reject`, `break-glass`, `repin`)
does not use the helper. It gets a container of its own that ends with it,
with `LILCADDIE_SANDBOX_HUMAN=1`, which stops `LILCADDIE_SANDBOX` counting as an
agent marker; the person's key directory mounted read-only, and
`LILCADDIE_KEYS` pointing at it; and no network. Keys are refused to any
container that is left running. The record names the person
(`LILCADDIE_USER`), not the container's user. Run: a one-way decision
approved from the host was signed, and `conformance` C09 accepted it; the
same command with `CLAUDECODE` set was refused. With a key that has a
passphrase, at a real Windows console: no terminal, refused; a wrong
passphrase, refused; the right one, a signed approval. Like the host's
check, this is a guardrail: whoever can set those variables can claim to
be a person, and what stands behind an approval is the signature and the
key's passphrase.

_What else comes along._ `sandbox on` has the sandbox copy the repository's
record into the volume (`lilcaddie sandbox adopt`) before the setting is
written, and does not switch if that fails; a record with a journal beside
it is refused, and one already in the volume is never replaced. `view`
runs in a container of its own with its port published on the host's
loopback address. Not carried over: options that name host paths.

**A harness inside it.** Claude Code 2.1.330, logged in there by the owner
and remembered by the home volume, worked in the sandbox on a copy of a
throwaway repository, through `--network allow` (2026-11-30, Docker Desktop
on Windows): `claude -p` answered, and `lilcaddie drive` took two small
loops to completed, one over two rounds, each change coming back as a
branch. It used lilcaddie's commands, not the MCP server it was given.
`ROADMAP.md` §2 says what that did not cover.

**Not established:** Codex, Gemini CLI or OpenCode inside the sandbox, or
against the server in it; a macOS or Linux host, where the container runs
as the host user; a long run; and the store under concurrent use from the
container.

**The driver.** `lilcaddie run` is the one place lilcaddie itself gives a
harness its "skip permissions" switch, and `lilcaddie drive`, which it
starts in the container, refuses to run anywhere else: outside the sandbox,
inside a driven round or a gate's command, and in a sandbox whose gates are
sent to the person's machine. A round that ends with an error is not
judged. With `lilcaddie sandbox run` the person still passes the harness's
own flags after `--`.

**Not built, or not established:** The allow-list network is not the default: on `bridge` a container reaches
the internet, the host's own services and the local network, and only
Claude Code has been run through the proxy. The proxy passes on HTTPS only,
by host name; it does not limit how much is sent to a host it allows.
Nothing scans the image unless a person runs `lilcaddie sandbox scan`, and
Trivy is theirs to install. Run on an image built with Claude Code (2026-11-29, Trivy 0.76.2): 16
findings of high severity with a fix waiting and none critical, 6 in
Debian packages the base image holds and 10 in the modules its npm is
made of; none in a harness or in what lilcaddie installs. The base image
and every harness were already the newest allowed, so moving those pins
cleared nothing. What did: upgrading the base image's Debian packages
from the dated archive at a later instant, and replacing npm with 11.21.3
(10.9.11, the newest of the line Node 22 ships, still held the same
modules). Built and scanned again the same day: none. The Debian instant
had to be the day itself: the fix to `zlib1g` was a day old. The check that the image under a tag is the
one that was built covers images lilcaddie built, not one passed with
`--image`. Nothing
moves a record from a volume into the repository's store. Claude Code has been started with
`/opt/lilcaddie/mcp.json` and called none of its tools; only a stand-in client has spoken to the server
there.

**What the host runs afterwards.** The repository is mounted read-write, and
files in it are run on the person's machine later: lilcaddie's definitions and
custom gates, each harness's hook and MCP settings, and git's configuration
and hooks. `sandbox run` mounts each of those that exists read-only over the
repository (`SANDBOX_PROTECTED_PATHS`, `protect` in `sandboxRunArgs`), so
the kernel refuses the write; `--writable-definitions` leaves them
writable. A path that does not exist cannot be mounted, so the command
fingerprints the same list before and after (`executableSurface`) and names
what was created or changed when the run ends. lilcaddie's own git calls are
given `-c core.fsmonitor=false -c core.hooksPath=<null>`
(`SAFE_GIT_OPTIONS`), because git runs both for commands that only read.
Run on Docker Desktop on Windows (2026-11-29): a container was refused
each of a loop file, a custom gate, `.mcp.json`, `git config` and a git
hook, committed its own work, and its new `.claude/settings.json` was
named afterwards; a repository whose configuration ran a program on a
plain `git status` ran nothing under lilcaddie's calls.

**The image is chosen, not whatever is newest.** Each harness is installed
at an exact version (`SANDBOX_HARNESS_VERSIONS`) with `npm install
--before` a fixed instant, so its dependencies are resolved as the registry
stood then; the base image is named by digest; `DISABLE_AUTOUPDATER=1` is
set. Debian's packages come from `snapshot.debian.org` at an instant of their
own, `SANDBOX_DEBIAN_AT`, in place of the live archive: the base image's
are upgraded to it and `git` is installed from it. It is later than the
registry's instant on purpose, since what Debian serves is signed and is
mostly security fixes. npm itself is replaced by `SANDBOX_NPM_VERSION`,
installed with no scripts run. npm runs as the image's
unprivileged user, into `/opt/harness` and `/opt/lilcaddie`, which are made
root's afterwards. `sandbox build` records the image's identity
(`recordBuiltImage`, `sandbox-built.json` in the person's lilcaddie
directory); `builtImage` in the CLI starts every container from that
identity and refuses a tag that leads elsewhere. Built once this way with
Claude Code (2026-11-29): it reported the pinned version, ran as `node`,
and could not write `/opt/harness`.

**What it still does not protect.** The agent's own work is run on the host
by design: a gate's command runs the tests it wrote, through the host's
runner. The helper, `sandbox mcp` and the viewer mount the repository
itself and not a copy, read-only but for the folders artifacts are
written to (`sandboxWritableFolders`); a person's own command runs in a
container that can write it. Run pins catch a changed policy, invariant or custom gate
for a run already started, and `lilcaddie trust` asks a person again about a
change to these files between runs. The runner runs a command only where a
person agreed to the definitions, but does not check that they name it: a
program in the container that has the runner's address can run any command on
the host. What an agreed command runs is not part of the agreement either, nor
is a file or a worker thread that a gate starts by its path. A git filter still
runs when a person runs git. Only Claude Code's updater is known to honour the switch.

### How a driven round ends

The driver (`packages/core/src/project/drive.ts`) names how each round
ended, from how it finished and never from what it printed: `worked`,
`not-started`, `error`, `timed-out`, `stalled`. Only `worked` is judged.
Asked to (`--retries`), it starts the same agent again after `error`,
`timed-out` or `stalled`, waiting 10 seconds doubling to 300, until the
agent has failed more times in a row than the retries; every retry is a
round against the limit on rounds. Asked to (`--stall-minutes`), it watches
the activity record while a round runs and stops the round through an
`AbortSignal` once nothing has been recorded for that long. A tool call is
recorded when it ends, so a single command that runs longer than the stall
time reads as quiet: the time given must exceed the longest one. Both are off
unless given, per driving. The existing wait-and-start-all-again (`--waits`)
is untouched and applies once every agent has been put aside.

## 10. Decisions

| Decision      | Choice                                  | Why                                                                                                                                                                                                                                    |
| ------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language      | **TypeScript 6.0**, not 7.0             | Chosen while lint was `typescript-eslint`, which supported only `<6.1.0`. Lint is now Oxlint, whose type-aware rules already run on the TypeScript 7 compiler (`typescript-go`), so that reason is gone and moving `tsc` to 7 is open. |
| SQLite driver | **`better-sqlite3`**, not `node:sqlite` | `node:sqlite` still prints an experimental warning on Node 24, and Drizzle's `better-sqlite3` driver is its mature SQLite path. v13 ships prebuilt binaries for Windows, macOS and Linux, so install needs no toolchain.               |
| ORM           | **Drizzle**                             | Schema as the single source of truth for types and migrations.                                                                                                                                                                         |
| Journal mode  | **DELETE**                              | Docker bind mounts (§2).                                                                                                                                                                                                               |
| Monorepo      | **pnpm + Turborepo**                    | Cached, dependency-ordered `build → typecheck/lint/test`.                                                                                                                                                                              |
| Validation    | **zod**                                 | Types derived from schemas at every boundary.                                                                                                                                                                                          |
| Lint          | **Oxlint**, type-aware                  | Every package lints in a few seconds. The type-aware rules run in `oxlint-tsgolint`; two rules Oxlint lacks are a local plugin in `packages/oxlint-config`, on its JS plugin interface, which is still alpha.                          |
| Rust          | **Not now**                             | See below.                                                                                                                                                                                                                             |

### Rust

Rust would not make lilcaddie faster where it spends time. A loop iteration is
dominated by model calls and gate commands such as test suites — seconds to
minutes. The framework's own work is milliseconds, and SQLite is already native
code.

There is exactly one latency-critical path: a hook that runs **per tool call**,
because each call spawns a process. That path now exists and has been
measured (§8): Node alone starts in about **50 ms** on the development
machine, and a lilcaddie hook takes about **510 ms** unbundled, or about
**120 ms** now that the CLI is bundled into one file.

So the first fix was bundling, not Rust: it is a build step and recovered
most of the cost. What Rust would add now is the remaining ~120 ms per call
down to roughly 10–25 ms — worth it only if per-tool-call hooks are in
routine use and a hundred milliseconds each still matters. Most of what is
left is Node starting at all.

What keeps a later rewrite cheap:

- The recorders of every tool call are installed only with
  `hooks install --all`.
  Protected paths are still enforced
  deterministically by the `unchanged` gate when the agent stops, so the
  guard is an early warning, not the enforcement.
- A hook's contract is a JSON payload on stdin and a JSON reply on stdout, so
  a small native client could replace the per-call hooks without touching
  anything else.
- The draft's idea of a guard that never opens the database is **not** what
  was built: the pre-tool hook opens the project like every other command.

This matches the conclusion the earlier research reached for cutlery's Path A:
introduce Rust for the hook client specifically, when its millisecond budget is
the measured problem.

## 11. Packages and port order

| Package                                           | Contents                                                                                                                                                                                                                                                                                                                                                                        | Status                                                                                                                                                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ---                                               | ---                                                                                                                                                                                                                                                                                                                                                                             | ---                                                                                                                                                                                                                   |
| `@lilcaddie/shared`                               | errors, hashing, canonical JSON, globbing, ids, env registry                                                                                                                                                                                                                                                                                                                    | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — store                         | Drizzle schema, migrations, ledger                                                                                                                                                                                                                                                                                                                                              | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — loops                         | definitions, gates, policy                                                                                                                                                                                                                                                                                                                                                      | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — engine                        | runs, phases, cursor, evidence, outputs, decisions, approval                                                                                                                                                                                                                                                                                                                    | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — orchestrator                  | route conditions, selection, epochs, hop budget                                                                                                                                                                                                                                                                                                                                 | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — memory, artifacts             | memory, template language, rendering, verification                                                                                                                                                                                                                                                                                                                              | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — project                       | loading and validating `.lilcaddie/*.json`                                                                                                                                                                                                                                                                                                                                      | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — standards                     | the `standards` gate: rule packs resolved from a specification's tags, the backstop, checks run without a model, bindings and sign-offs                                                                                                                                                                                                                                         | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/standards`                            | the rule library as data: controls, the crosswalk to ASVS 5.0.0, NIST SP 800-63B and CWE, packs, patterns, the adapters                                                                                                                                                                                                                                                         | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — custom gates                  | gates loaded from `.lilcaddie/gates/*.mjs`                                                                                                                                                                                                                                                                                                                                      | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — code map                      | tree-sitter index of the source tree: symbols, references, affected files                                                                                                                                                                                                                                                                                                       | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — profile, activity             | what a session is told about the application; the record of every tool call and command                                                                                                                                                                                                                                                                                         | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/core` — rest                          | run leases: one session holds a run’s phase, and only its stop hook has the run judged (`keepRunLease`, `runs.lease_owner`)                                                                                                                                                                                                                                                     | BUILT; tried with hook payloads in tests, not with two live sessions                                                                                                                                                  |
| `@lilcaddie/core` — forward                       | making, sealing and sending the record of a run to a Clubhouse server                                                                                                                                                                                                                                                                                                           | BUILT; tested with stand-ins for the server, and sending tried on one Windows machine against a running Clubhouse server                                                                                              |
| `@lilcaddie/harness`                              | hook adapters, hook and MCP settings, flows, setup, `agents.toml` commands, context files                                                                                                                                                                                                                                                                                       | BUILT                                                                                                                                                                                                                 |
| `sync` (in `@lilcaddie/harness`)                  | skills and commands written out per harness, with a lockfile                                                                                                                                                                                                                                                                                                                    | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/mcp` (`apps/mcp`)                     | MCP server over stdio                                                                                                                                                                                                                                                                                                                                                           | BUILT                                                                                                                                                                                                                 |
| `lilcaddie` (`apps/cli`)                          | commands, including human-only approval                                                                                                                                                                                                                                                                                                                                         | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/clubhouse-api` (`apps/clubhouse-api`) | the Clubhouse server, in Kotlin and Spring Boot with PostgreSQL: links checkouts, checks and keeps their records, and shows them to people signed in with a key, an account of the server's own or a company account, a member only those of their own projects. Building it needs JDK 25; its tests need Docker                                                                | BUILT; its tests have run against PostgreSQL in Docker, and it was started from the supplied containers on one Windows machine; company sign-in tested against a stand-in for an identity provider only; not released |
| `@lilcaddie/clubhouse-web` (`apps/clubhouse-web`) | the server's web page, in React on `@lilcaddie/ui`: tickets on a board and in a list, the checkouts and their runs, the projects, and for an administrator the accounts                                                                                                                                                                                                         | BUILT; not released                                                                                                                                                                                                   |
| `@lilcaddie/ui`                                   | the components the viewer and the Clubhouse page are built from: shadcn/ui's (MIT), ported to this repository's rules, in lilcaddie's theme (private)                                                                                                                                                                                                                           |
| `@lilcaddie/viewer`                               | `lilcaddie view`: a local web page of runs, decisions, prompts, activity and token use; started by a person at a terminal, its buttons approve, reject, end a run, agree to definitions, stop sandbox containers and clear what the sandbox left in Docker                                                                                                                      | BUILT                                                                                                                                                                                                                 |
| `@lilcaddie/testing`                              | mechanical helpers shared by the test suites, and the record examples the Clubhouse server is also held to (private)                                                                                                                                                                                                                                                            | BUILT                                                                                                                                                                                                                 |
| hub (in `@lilcaddie/core`)                        | `lilcaddie hub`: records agents' messages in the ledger and hands each at once to its subscribers, over a named pipe or Unix socket. A harness session is handed its messages by its hooks, which read the ledger, not the hub; that has not been run in a harness                                                                                                              | BUILT                                                                                                                                                                                                                 |
| A2A server (in `@lilcaddie/core`, entry `./a2a`)  | `lilcaddie a2a`: each agent reachable over the Agent2Agent protocol (v1.0, JSON-RPC, `@a2a-js/sdk`) on loopback with a token; no outside agent has called it                                                                                                                                                                                                                    | BUILT                                                                                                                                                                                                                 |
| autonomous driver                                 | `lilcaddie run` (human-only) starts the sandbox on a copy with `lilcaddie drive` in it: a harness started round after round in its ask-nothing mode, the gates judged by lilcaddie after each (`packages/core/src/project/drive.ts`, `packages/harness/src/driver.ts`). It has driven Claude Code through two small loops in a real container; no other harness has been driven | BUILT                                                                                                                                                                                                                 |
| sandbox                                           | `lilcaddie sandbox`: Docker image and runner; the MCP server in it used by Claude Code once; Claude Code has worked inside it, and no other harness has                                                                                                                                                                                                                         | BUILT                                                                                                                                                                                                                 |

Suggested order, each step ending green before the next begins: loops and
gates → policy → engine and cursor → orchestrator → memory and artifacts → MCP
server → hook adapters → CLI → `sync` → sandbox. The engine comes before the
adapters because every adapter is a thin translation onto it.
