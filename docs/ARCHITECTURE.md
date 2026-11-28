# looprig architecture

This document describes the whole design and is explicit about how much of it
exists. Every section carries one of three labels:

| Label        | Meaning                                                   |
| ------------ | --------------------------------------------------------- |
| **BUILT**    | TypeScript in `packages/`, passing build, lint and tests. |
| **DESIGNED** | Described here; no code implements it.                    |
| **PLANNED**  | Decided in outline only. No code, not even a draft.       |

Only **BUILT** sections describe behaviour you can rely on today.

## 1. The idea

An agent harness runs a loop: prompt, act, stop. "Loop engineering" is deciding
what happens around that loop — what the agent is told on entry, what must be
true before it may stop, what happens when it is not, and what comes next.

Harnesses keep that state inside themselves, so it dies with the session and
cannot be shared between tools. looprig keeps it in one SQLite file next to the
repository instead. The harness becomes a replaceable worker; the loop, its
gates, its memory and its history live outside it.

Four properties drive every decision below:

1. **External** — state is in SQLite, not in a harness. Any harness can resume it.
2. **Deterministic where it counts** — gates, routing and artifacts are computed
   from recorded facts. No model is asked whether work is finished or what comes
   next.
3. **Bounded** — autonomy is real but every loop has budgets, and irreversible
   choices wait for a human.
4. **Auditable** — every state change is an event in a tamper-evident ledger.

## 2. The state store — BUILT

`packages/core/src/store`. One SQLite file, by default `.looprig/state/looprig.db`.

**The ledger.** `events` is an append-only log. Each row stores the hash of the
previous row:

```
hash(n) = sha256(hash(n-1) + "\n" + canonical({seq, run_id, kind, actor, payload, created_at}))
```

- Append-only is enforced by the database: `BEFORE UPDATE` and `BEFORE DELETE`
  triggers abort any change to `events`, whatever process issues it.
- `verifyChain` walks the log and reports the first edited row or sequence gap,
  so tampering that bypasses the triggers is still detected.
- An optional idempotency key makes a replayed append a no-op.
- `appendEvent` only accepts a transaction handle, so it cannot be called
  outside one. (A compile-time test proves the database handle is rejected.)

**Projections.** `cursors`, `runs`, `gate_results`, `decisions`, `approvals`,
`evidence`, `outputs`, `memories`, `artifacts` are current-state views of the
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
requirement. looprig writes tens of times a minute, so it does not need WAL's
concurrency. `LOOPRIG_JOURNAL=wal` opts in for native-only use. _This reverses
the WAL recommendation in the earlier cutlery research, for that reason. The
cross-container behaviour itself has not been tested here._

**Sandbox exclusivity.** While a sandbox owns the store it writes a marker
file. A host process that finds a marker with a live owner refuses to open the
store (`E_SANDBOX_OWNED`); a stale or malformed marker is cleared. Built and
tested, though nothing writes the marker yet.

## 2a. The activity record — BUILT

The ledger above records what **changed**. The activity record is what was
**attempted**: every MCP tool call and every CLI command, including the ones
that failed and the ones that changed nothing. It is the only place a refused,
rejected or failed call appears at all.

Each call is a ledger event (`activity.recorded`), so the record is
append-only and tamper-evident, with an `activity` table beside it for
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

Read it with `looprig activity` (`--errors`, `--tool`, `--source`, `--run`)
and `looprig activity summary`, or through the `ledger_query` tool with kind
`activity.*`.

**A harness's own tool calls** — the agent's shell commands, file reads and
edits — never pass through looprig's tools. They are recorded, with source
`harness`, only when that harness's post-tool hooks are installed (§8).
Without the hooks the record holds looprig's own tools and commands and
nothing else. A harness does not report how long a tool took, so those
records carry a duration of 0.

## 3. Concepts

| Concept             | What it is                                                                        | Status  |
| ------------------- | --------------------------------------------------------------------------------- | ------- |
| **Ledger**          | Append-only, hash-chained event log. The system of record.                        | BUILT   |
| **Loop**            | A named, versioned, content-hashed sequence of phases.                            | BUILT   |
| **Phase**           | One step: instructions, exit gates, declared outputs, protected paths.            | BUILT   |
| **Gate**            | A deterministic exit check. Returns pass/fail plus a message written as a prompt. | BUILT   |
| **Run**             | One execution of a loop. Advances a phase only when every gate passes.            | BUILT   |
| **Policy**          | Pure function: gate results + budgets → advance, retry, goto, escalate, abort.    | BUILT   |
| **Decision**        | A recorded choice. Two-way doors apply autonomously; one-way doors wait.          | BUILT   |
| **Orchestrator**    | Routes between loops from recorded facts. Does nothing else.                      | BUILT   |
| **Cursor**          | The single pointer to "where are we", moved by compare-and-swap.                  | BUILT   |
| **Output**          | A typed value a phase must record; what the orchestrator routes on.               | BUILT   |
| **Artifact**        | A file rendered from ledger data. Same data, same bytes.                          | BUILT   |
| **Memory**          | Scoped lessons with supersession and full-text recall.                            | BUILT   |
| **Code map**        | An index of the source tree: definitions, references, resolved imports.           | BUILT   |
| **Harness adapter** | Translates one lifecycle to each harness's hooks, skills and MCP config.          | BUILT   |
| **Sandbox**         | Docker image and runner for unattended runs.                                      | PLANNED |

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
match their hashes at phase entry), `approval` (a human approved),
`artifact` (rendered and unedited), and `custom` (a named gate registered with the engine; its return value is
validated, so a gate that forgets to return a result fails).

**Two rules for gates:**

- **A gate fails closed.** A gate that throws, times out, or returns something
  malformed is a failed gate. An unevaluated gate never counts as passed. A
  missing entry snapshot fails `unchanged`, because "nothing changed" cannot be
  proven without a baseline.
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
tested. A human approves, rejects and aborts with the `looprig` command line;
those commands refuse to run inside an agent process.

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

**An agent cannot loop forever.** Every refusal to stop spends attempt and
iteration budget; when either runs out the run escalates and the agent is
allowed to stop.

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

**A stale decision is refused.** Choosing a route takes time — a condition may
run a command. If the cursor moves in the meantime, the decision is discarded
with `E_CURSOR_CONFLICT` instead of starting a loop on facts that no longer
hold, even when the other run has already finished.

## 7. Deterministic artifacts and memory — BUILT

`packages/core/src/artifact` and `packages/core/src/memory`, used through the
engine. Templates are loaded from `.looprig/artifacts/` by
`packages/core/src/project` and handed to the engine already compiled.

**Artifacts** are rendered from a template and a snapshot of ledger data with a
deliberately small template language: no clock, no randomness, no I/O. Each
render records the hash of the output, the template and the data. Verification
re-renders from the stored snapshot and compares, which proves an artifact is
both reproducible and unedited. An `artifact` gate fails if someone hand-edits
the file.

Details that matter in practice:

- An artifact is never written into `.git`, `.looprig/state`, `.looprig/loops`,
  `.looprig/artifacts` or directly into `.looprig`, and two artifacts may not
  share an output path. `.looprig/reports/` and anywhere else in the
  repository is fine.
- "Unedited" ignores line endings: artifacts are rendered with LF, and git on
  Windows checks them out as CRLF by default.

- A phase's declared artifacts are rendered **just before** its gates are
  judged, and once more when the run ends, so a report records how its own
  run finished rather than freezing at "in progress". An agent that edits a report to say the work passed has its edit
  overwritten before the gate reads the file.
- Template errors — an unknown block or filter, an unclosed block — are
  reported when the template is loaded, so a render cannot fail mid-run.
- An output path is built from data, so it is checked after rendering: a path
  that is empty, absolute or escapes the repository is refused.

**Memory** is scoped (`repo`, `loop:<name>`, `path:<glob>`) and typed (fact,
correction, decision, learning, preference, warning). Writing with a key
supersedes the previous memory with that key without deleting history. Recall
is full-text, ranked by BM25, with query text treated as plain words. An
agent decision becomes a memory when it takes effect: at once if applied
autonomously, on approval if it was held, never if it was rejected. A
`path:<glob>` memory is recalled for the files its glob covers.

**The code map** (`packages/core/src/codemap`) indexes the source tree so an
agent can ask where something is defined and what depends on a file without
reading the tree. tree-sitter parses TypeScript, JavaScript, Java, Kotlin, C#,
Rust, Zig and HTML locally. It is a cache, not a projection of the ledger: a refresh skips a
file whose size and modification time are unchanged, parses only files whose
hash changed, and writes one `index.refreshed` event. A link is either an
import resolved to a file, which is reliable, or a call or supertype matched
by name, which is reported as a guess.

## 8. Harness compatibility — BUILT (MCP server, hooks, sync)

**The portable layer needs no adapter.** All four harnesses support MCP, Agent
Skills (`SKILL.md`) and a context file. The MCP server (`apps/mcp`, built on
the official SDK) is therefore the universal interface: an agent reads and
writes loop state, evidence, outputs, decisions and memory through seventeen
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
- This repository is itself a looprig project: `.looprig/loops/change.json`
  gates a change on `pnpm verify` and renders a report.
- The project is opened per tool call, never held. A broken definition is
  reported to the agent on its next call, and fixing the file fixes the next
  call; the store is never left open between calls.
- A tool never throws to the client. An error is a result whose text says
  what to do, including the root cause behind any wrapped error.
- There is no tool for approving anything. Approval is human-only, and an MCP
  server runs inside the agent's process tree.

To try it in a harness, point its MCP configuration at the built binary with
the repository as the working directory, for example in Claude Code's
`.mcp.json`: `{"mcpServers": {"looprig": {"command": "node", "args":
["<path-to>/apps/mcp/dist/bin.js"]}}}`. It is not published to npm.

### Project files

A project is the directory containing `.looprig/`. Everything in it is JSON —
data, never code — so loading a project never executes anything from the
repository:

```
.looprig/
  config.json             optional: policy overrides
  loops/<name>.json       loop definitions
  orchestrator.json       optional: routing rules
  artifacts/<name>.json   { "output": "…", "template": "<file>" }
  artifacts/<file>        the template body that JSON names
  gates/<name>.mjs        custom gates: code, run only when judged
  skills/<name>/SKILL.md  skills, written out per harness by sync
  commands/<name>.md      commands, written out per harness by sync
  schema/*.schema.json    JSON Schemas for editors (generated)
  sync.lock.json          what sync wrote (generated)
  state/looprig.db        the store, created on first use
```

**Custom gates are the one place a project holds code.** A gate is a file,
`.looprig/gates/<name>.mjs`, whose default export returns `{pass, message}`.
Loading a project lists those files and imports none of them; a gate's module
is imported when that gate is judged. That is the same moment, and the same
trust, as a `command` gate running a shell command from the same repository,
so the property that matters is kept: reading a project — `status`,
`validate`, a route's dry run — executes nothing from it. The module URL is
keyed on the file's content, so an edit takes effect in a server that already
imported the old version. A gate that cannot be imported, has no default
function or returns anything else is a failed gate.

Each definition file may carry a `$schema` key. looprig ignores it, and it
does not affect a loop's hash; the schemas an editor reads are generated from
the ones looprig parses with (`looprig schema`).

**Hooks are the non-portable layer**, kept thin. One normalized lifecycle —
`session-start`, `stop`, `pre-tool` — is translated per harness:

|                       | Claude Code                    | Codex CLI                                    | Gemini CLI                            | OpenCode                                               |
| --------------------- | ------------------------------ | -------------------------------------------- | ------------------------------------- | ------------------------------------------------------ |
| Hook config           | `.claude/settings.json`        | `.codex/hooks.json`                          | `.gemini/settings.json`               | plugin in `.opencode/plugins/`                         |
| Agent finished a turn | `Stop`                         | `Stop`                                       | `AfterAgent`                          | `session.idle` event                                   |
| Keep it working       | `decision: "block"` + `reason` | `decision: "block"` + `reason`               | `decision: "deny"` + `reason`         | re-prompt from the plugin                              |
| Before a tool call    | `PreToolUse`                   | `PreToolUse`                                 | `BeforeTool`                          | `tool.execute.before` (throw)                          |
| Skills read from      | `.claude/skills`               | `.agents/skills`                             | `.gemini/skills`, `.agents/skills`    | `.opencode/skills`, `.claude/skills`, `.agents/skills` |
| Commands              | skills                         | —                                            | `.gemini/commands/*.toml`, `{{args}}` | `.opencode/commands/*.md`, `$ARGUMENTS`                |
| MCP config            | `.mcp.json`                    | `[mcp_servers.<id>]` in `.codex/config.toml` | `mcpServers` in settings              | `mcp` in `opencode.json`                               |
| Context file          | `CLAUDE.md`                    | `AGENTS.md`                                  | `GEMINI.md` (configurable)            | `AGENTS.md`                                            |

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

`packages/harness` handles five events; a harness runs
`looprig hook <harness> <event>` with its payload on stdin.

| Event                            | What looprig does                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `session-start`                  | Injects the current phase, its gates and relevant memory as context.                                                                                                                                    |
| `stop`                           | Evaluates the gates. Not done: sends the agent back with the reason. Phase passed: sends it on to the next. Run ended: lets the orchestrator route, and keeps the agent working only if a loop started. |
| `pre-tool`                       | Refuses an edit to a path the current phase protects.                                                                                                                                                   |
| `post-tool`, `post-tool-failure` | Records the harness's own tool call in the activity record.                                                                                                                                             |

- **A hook always exits 0 and fails open.** No project, a broken definition, a
  payload it cannot read, an unknown harness or event: the hook does nothing,
  says why on stderr, and where there is a project records the failure.
- **The stop hook cannot hold an agent forever.** Each refusal spends the
  run's attempt and iteration budget; when it is spent the run escalates and
  the agent is released.
- **The pre-tool guard reads only tool inputs that name files.** A shell
  command that edits a protected file is not parsed; the phase's
  `unchanged` gate catches it when the agent stops.
- `looprig hooks config <harness>` prints the settings to add, and
  `looprig hooks install <harness>` merges them into the harness's settings
  file, keeping everything else in it; `uninstall` removes exactly what was
  added. Both refuse to run inside an agent process: a stop hook affects
  every session in a repository, so installing it is a person's decision. By
  default only the once-per-turn hooks are installed; the per-tool-call
  recorders need `--all`, because of the latency below.

**Established:** every event with payloads shaped as Claude Code documents
them, in tests and through the built binary. **Not established:** any hook
running inside a real harness. The Codex and Gemini CLI shapes follow their
documentation only, and OpenCode has no hook file to generate.

**Latency, measured.** A hook is a new process per call, and looprig's startup
dominates it:

|                                           | Per hook call |
| ----------------------------------------- | ------------- |
| Node alone                                | ~50 ms        |
| looprig hook, unbundled (`dist/bin.js`)   | ~510 ms       |
| looprig hook, bundled (`dist/looprig.js`) | **~120 ms**   |

Medians of 15 runs on the development machine, measured together on
2026-11-28. (An earlier measurement, on a slower day for the same machine,
read 110, 630 and 190 ms; the ratio is what carries over.)

Nearly all of the unbundled cost is importing Drizzle, which ships as
hundreds of small files. The CLI's build therefore ends by bundling it into
one file with esbuild (`apps/cli/scripts/bundle.mjs`), and that file is what
`looprig` runs. Two things stay outside the bundle: `better-sqlite3`, a
native addon resolved at run time, and the migrations, copied beside the
bundle where the store looks for them.

At 300 tool calls a session, the per-tool-call recorders now add about 35
seconds instead of two and a half minutes. That is why `hooks install`
still leaves them out unless asked: the cost is real, and no longer
prohibitive. The session-start and stop hooks run once per turn.

**Failure direction.** Lifecycle hooks fail **open**: a broken looprig hook
must never trap or brick the agent. Gates fail closed (§4). The stop hook is
where the two meet — it refuses to stop only when a gate has positively failed.

### sync — BUILT

`packages/harness/src/sync.ts`; `looprig sync`. One source of skills and
commands in `.looprig/` is written out in each harness's layout:

| Source                                | Written to                                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| `.looprig/skills/<name>/` (all files) | `.claude/skills/<name>/`, `.agents/skills/<name>/`                                           |
| `.looprig/commands/<name>.md`         | `.claude/commands/<name>.md`, `.opencode/commands/<name>.md`, `.gemini/commands/<name>.toml` |

- **A lockfile makes ownership a fact.** `.looprig/sync.lock.json` records
  the hash of every file sync wrote. A target is then one of: current,
  missing, stale (ours, source changed), edited (ours, changed by someone
  else), foreign (never ours) or orphan (ours, source gone).
- **It never destroys what it does not own.** An edited or foreign file stops
  the whole sync before anything is written, naming the file; `--force`
  overrides. Stale files are updated and orphans removed.
- **Drift is a check.** `looprig sync --check` writes nothing and exits 2
  when anything is out of line, so CI can fail on it.
- **Line endings are ignored** when comparing, as they are for artifacts.
- Commands are copied as written for Claude Code and OpenCode, which both use
  `$ARGUMENTS`. For Gemini CLI a command becomes TOML with `{{args}}`.
  Codex has no project command format looprig knows of and gets skills only.
- Skill files are copied as text; a binary file is refused.

**Established:** the planning, ownership and drift rules, in tests and
through the built binary. **Not established:** that Codex, Gemini CLI or
OpenCode read these layouts as their documentation says. Enforcement differs
by harness and the README says which parts are untested, rather than implying
uniform coverage.

### agents.toml, commands and setup — BUILT

`packages/harness/src/agents_toml.ts`, `commands.ts`, `detect.ts`,
`install_mcp.ts`; `looprig setup` and `looprig commands install`.

**looprig shares `agents.toml` with dotagents** (github.com/getsentry/dotagents)
instead of adding a second file. It reads what dotagents defines — `agents`,
`defaultRepositorySource`, `[trust]` — and two tables of its own:
`[looprig] harnesses` and `[[commands]]`. This is safe in both directions.
dotagents parses with a schema that drops top-level tables it does not know
and edits the file's text in place, so looprig's tables survive its commands
(checked against dotagents 3.5.0, from its source). looprig never rewrites
the file: it creates one when there is none and appends `[looprig]` when
that is missing.

**`[[commands]]`** fills a gap: dotagents installs skills, MCP servers and
hooks, but has no commands. A command names a `source` in the forms dotagents
uses for skills, with an optional `ref` and `path`.

```
[[commands]]  →  parse source  →  check [trust]      nothing fetched yet
              →  fetch all     →  check ownership    nothing written yet
              →  .looprig/commands/<name>.md  →  commands.lock.json  →  sync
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
- **Ownership by lockfile**, as for `sync`: `.looprig/commands.lock.json`
  records source, resolved commit and file hash. A hand-written or edited
  command is never replaced without `--force`; an undeclared one that
  looprig installed is removed. `--check` is offline.
- The lock is JSON in `.looprig/`, not an entry in dotagents' `agents.lock`:
  that file is dotagents' to rewrite.

**`setup`** is the one-command path: detect harnesses, create the project
and `agents.toml`, write the MCP entry into each harness's configuration,
optionally install hooks, install commands, sync. Detection reads signs in
the repository first (a harness's own folder or file), then looks for the
harness's program on the PATH; on Windows a program may carry any extension
in PATHEXT. It runs nothing. `AGENTS.md` is not a sign: two harnesses and
people all read it.

The MCP entry is merged like hooks are: one key set, everything else kept in
order. Codex's configuration is TOML, which is appended to and never
rewritten, so a different existing entry is reported and left alone.

**Established:** all of the above in tests, including fetching from a real
git repository over `file://`, and `setup` through the built binary on
Windows. **Not established:** fetching from GitHub or GitLab over the
network, behaviour on macOS or Linux, and that dotagents 3.5.0 itself runs
cleanly against a file with looprig's tables (that conclusion comes from
reading its source, not from running it).

## 9. The Docker sandbox — PLANNED

Unattended runs need permissive harness flags, and those belong in a container.

- An image with Node, looprig and the chosen harness CLIs. `better-sqlite3`
  ships Linux glibc and musl binaries, so the image needs no compiler.
- The repository is bind-mounted; the process runs as a non-root user.
- No host credentials are mounted. API keys pass through an explicit allow-list
  of environment variables.
- Network policy and memory/PID limits are configuration.
- "Skip permissions" style flags are used **only** when `LOOPRIG_SANDBOX=1`.
- The store's sandbox marker (§2) keeps host processes from writing while the
  container owns it.

Two parts of this already exist in the store: DELETE journaling and the
exclusivity marker. Nothing else is written, and none of it has been run under
Docker.

## 10. Decisions

| Decision      | Choice                                  | Why                                                                                                                                                                                                                      |
| ------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language      | **TypeScript 6.0**, not 7.0             | `typescript-eslint` 8.74 supports `<6.1.0`. Type-aware lint is how most of `ENGINEERING.md` is enforced, so it wins over the newest compiler. Revisit when it supports 7.                                                |
| SQLite driver | **`better-sqlite3`**, not `node:sqlite` | `node:sqlite` still prints an experimental warning on Node 24, and Drizzle's `better-sqlite3` driver is its mature SQLite path. v13 ships prebuilt binaries for Windows, macOS and Linux, so install needs no toolchain. |
| ORM           | **Drizzle**                             | Schema as the single source of truth for types and migrations.                                                                                                                                                           |
| Journal mode  | **DELETE**                              | Docker bind mounts (§2).                                                                                                                                                                                                 |
| Monorepo      | **pnpm + Turborepo**                    | Cached, dependency-ordered `build → typecheck/lint/test`.                                                                                                                                                                |
| Validation    | **zod**                                 | Types derived from schemas at every boundary.                                                                                                                                                                            |
| Lint          | **ESLint 10**, type-checked             | ESLint 9 is end-of-support.                                                                                                                                                                                              |
| Rust          | **Not now**                             | See below.                                                                                                                                                                                                               |

### Rust

Rust would not make looprig faster where it spends time. A loop iteration is
dominated by model calls and gate commands such as test suites — seconds to
minutes. The framework's own work is milliseconds, and SQLite is already native
code.

There is exactly one latency-critical path: a hook that runs **per tool call**,
because each call spawns a process. That path now exists and has been
measured (§8): Node alone starts in about **50 ms** on the development
machine, and a looprig hook takes about **510 ms** unbundled, or about
**120 ms** now that the CLI is bundled into one file.

So the first fix was bundling, not Rust: it is a build step and recovered
most of the cost. What Rust would add now is the remaining ~120 ms per call
down to roughly 10–25 ms — worth it only if per-tool-call hooks are in
routine use and a hundred milliseconds each still matters. Most of what is
left is Node starting at all.

What keeps a later rewrite cheap:

- Nothing installs the per-tool-call hooks. Protected paths are still enforced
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

| Package                             | Contents                                                     | Status   |
| ----------------------------------- | ------------------------------------------------------------ | -------- |
| `@looprig/shared`                   | errors, hashing, canonical JSON, globbing, ids, env registry | BUILT    |
| `@looprig/core` — store             | Drizzle schema, migrations, ledger                           | BUILT    |
| `@looprig/core` — loops             | definitions, gates, policy                                   | BUILT    |
| `@looprig/core` — engine            | runs, phases, cursor, evidence, outputs, decisions, approval | BUILT    |
| `@looprig/core` — orchestrator      | route conditions, selection, epochs, hop budget              | BUILT    |
| `@looprig/core` — memory, artifacts | memory, template language, rendering, verification           | BUILT    |
| `@looprig/core` — project           | loading and validating `.looprig/*.json`                     | BUILT    |
| `@looprig/core` — custom gates      | gates loaded from `.looprig/gates/*.mjs`                     | BUILT    |
| `@looprig/core` — rest              | run leases                                                   | DESIGNED |
| `@looprig/harness`                  | hook adapters and per-harness hook settings                  | BUILT    |
| `sync` (in `@looprig/harness`)      | skills and commands written out per harness, with a lockfile | BUILT    |
| `@looprig/mcp` (`apps/mcp`)         | MCP server over stdio                                        | BUILT    |
| `looprig` (`apps/cli`)              | commands, including human-only approval                      | BUILT    |
| autonomous driver                   | `looprig run`: drive a harness headlessly                    | PLANNED  |
| sandbox                             | Docker image and runner                                      | PLANNED  |

Suggested order, each step ending green before the next begins: loops and
gates → policy → engine and cursor → orchestrator → memory and artifacts → MCP
server → hook adapters → CLI → `sync` → sandbox. The engine comes before the
adapters because every adapter is a thin translation onto it.
