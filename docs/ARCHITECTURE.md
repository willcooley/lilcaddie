# looprig architecture

This document describes the whole design and is explicit about how much of it
exists. Every section carries one of three labels:

| Label        | Meaning                                                                   |
| ------------ | ------------------------------------------------------------------------- |
| **BUILT**    | TypeScript in `packages/`, passing build, lint and tests.                 |
| **DESIGNED** | Worked out in `docs/design/reference-js/`. That draft was never executed. |
| **PLANNED**  | Decided in outline only. No code, not even a draft.                       |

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
transaction. The tables exist and are migrated; the engine that writes most of
them is not ported (§4).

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

## 3. Concepts

| Concept             | What it is                                                                        | Status                           |
| ------------------- | --------------------------------------------------------------------------------- | -------------------------------- |
| **Ledger**          | Append-only, hash-chained event log. The system of record.                        | BUILT                            |
| **Loop**            | A named, versioned, content-hashed sequence of phases.                            | DESIGNED                         |
| **Phase**           | One step: instructions, exit gates, declared outputs, protected paths.            | DESIGNED                         |
| **Gate**            | A deterministic exit check. Returns pass/fail plus a message written as a prompt. | DESIGNED                         |
| **Run**             | One execution of a loop. Advances a phase only when every gate passes.            | DESIGNED                         |
| **Policy**          | Pure function: gate results + budgets → advance, retry, goto, escalate, abort.    | DESIGNED                         |
| **Decision**        | A recorded choice. Two-way doors apply autonomously; one-way doors wait.          | DESIGNED                         |
| **Orchestrator**    | Routes between loops from recorded facts. Does nothing else.                      | DESIGNED                         |
| **Cursor**          | The single pointer to "where are we", moved by compare-and-swap.                  | DESIGNED                         |
| **Output**          | A typed value a phase must record; what the orchestrator routes on.               | DESIGNED                         |
| **Artifact**        | A file rendered from ledger data. Same data, same bytes.                          | DESIGNED                         |
| **Memory**          | Scoped lessons with supersession and full-text recall.                            | DESIGNED (index BUILT)           |
| **Harness adapter** | Translates one lifecycle to each harness's hooks, skills and MCP config.          | DESIGNED (hooks), PLANNED (sync) |
| **Sandbox**         | Docker image and runner for unattended runs.                                      | PLANNED                          |

## 4. Loops, phases and gates — DESIGNED

A loop is data. It does not import looprig, so it can be written by hand or
generated:

```js
defineLoop({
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

**Gate types in the draft:** `command` (exit code), `file` (glob exists or is
absent), `grep`, `evidence` (a record of a given kind exists for this phase),
`output` (a declared output is set and valid), `unchanged` (protected paths
match their hashes at phase entry), `approval` (a human approved),
`artifact` (rendered and unedited), and `custom` (a function in
`.looprig/gates/`).

**Two rules for gates:**

- **A gate fails closed.** A gate that throws is a failed gate. An unevaluated
  gate never counts as passed.
- **A failure message is a prompt.** It is sent to the agent verbatim, so it
  says what is wrong and what to do — `"Remove these matches of /TODO/: …"`,
  not `"grep gate failed"`.

## 5. Bounded autonomy — DESIGNED

Autonomy is a pure function, so every autonomous choice can be replayed from
the ledger and explained.

**After gates are evaluated**, the policy returns exactly one of:

| Outcome    | When                                                                   |
| ---------- | ---------------------------------------------------------------------- |
| `advance`  | All gates pass, more phases remain.                                    |
| `complete` | All gates pass on the final phase.                                     |
| `retry`    | Gates failed and attempts remain. The failures become the next prompt. |
| `goto`     | Attempts exhausted and the phase names a phase to return to.           |
| `escalate` | Attempts or the iteration budget exhausted, or an approval is pending. |
| `abort`    | Attempts exhausted and the phase's policy is to abort.                 |

**When an agent records a decision**, it states reversibility and confidence.
A two-way door at adequate confidence is applied at once. A one-way door, or a
low-confidence call, is recorded as pending and blocks completion until a human
approves. Approval commands refuse to run inside an agent process. That refusal
is a guardrail, not a security boundary: an agent with a shell can unset an
environment variable.

**An agent cannot loop forever.** Every refusal to stop spends attempt and
iteration budget; when either runs out the run escalates and the agent is
allowed to stop.

## 6. The orchestrator and the cursor — DESIGNED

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
defineOrchestrator({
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

## 7. Deterministic artifacts and memory — DESIGNED

**Artifacts** are rendered from a template and a snapshot of ledger data with a
deliberately small template language: no clock, no randomness, no I/O. Each
render records the hash of the output, the template and the data. Verification
re-renders from the stored snapshot and compares, which proves an artifact is
both reproducible and unedited. An `artifact` gate fails if someone hand-edits
the file.

**Memory** is scoped (`repo`, `loop:<name>`, `path:<glob>`) and typed (fact,
correction, decision, learning, preference, warning). Writing with a key
supersedes the previous memory with that key without deleting history. Recall
is full-text, ranked by BM25. The FTS5 table is built; the code is not ported.

## 8. Harness compatibility — DESIGNED (hooks) / PLANNED (sync)

**The portable layer needs no adapter.** All four harnesses support MCP, Agent
Skills (`SKILL.md`) and a context file. The MCP server (designed, not yet
ported) is therefore the universal interface: an agent will read and write loop
state, evidence, outputs, decisions and memory through twelve workflow-shaped
tools, and the state lands in SQLite rather than in the harness.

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

**Failure direction.** Lifecycle hooks fail **open**: a broken looprig hook
must never trap or brick the agent. Gates fail closed (§4). The stop hook is
where the two meet — it refuses to stop only when a gate has positively failed.

**`sync` (PLANNED)** will compile one source of skills and commands in
`.looprig/` into each harness's layout, with a lockfile so drift fails a check.
Each adapter should report an honest enforcement tier — deterministic, advisory
or CI-only — rather than implying uniform coverage.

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
because each call spawns a process. Measured on the development machine, Node's
cold start is about **90 ms**. At 200–400 tool calls a session that is 18–36
seconds of overhead — noticeable, not disqualifying, and well below the 287 ms
figure in the earlier research.

So the design isolates that path instead of rewriting everything for it:

- The per-tool-call guard is **off by default**. Protected paths are still
  enforced deterministically by the `unchanged` gate when the agent stops.
- When enabled, the guard reads one small JSON file and **never opens SQLite**.
- It has a stable stdin/stdout contract, so a ~10 ms static Rust binary can
  replace it later without touching anything else.

This matches the conclusion the earlier research reached for cutlery's Path A:
introduce Rust for the hook client specifically, when its millisecond budget is
the measured problem.

## 11. Packages and port order

| Package                  | Contents                                                      | Status             |
| ------------------------ | ------------------------------------------------------------- | ------------------ |
| `@looprig/shared`        | errors, hashing, canonical JSON, globbing, ids, env registry  | BUILT              |
| `@looprig/core` — store  | Drizzle schema, migrations, ledger                            | BUILT              |
| `@looprig/core` — engine | loops, gates, policy, cursor, orchestrator, memory, artifacts | DESIGNED           |
| `@looprig/harness`       | hook adapters, guard, `sync`                                  | DESIGNED / PLANNED |
| `@looprig/mcp`           | MCP server                                                    | DESIGNED           |
| `looprig` (CLI)          | commands, autonomous driver                                   | PLANNED            |
| sandbox                  | Docker image and runner                                       | PLANNED            |

Suggested order, each step ending green before the next begins: loops and
gates → policy → engine and cursor → orchestrator → memory and artifacts → MCP
server → hook adapters → CLI → `sync` → sandbox. The engine comes before the
adapters because every adapter is a thin translation onto it.
