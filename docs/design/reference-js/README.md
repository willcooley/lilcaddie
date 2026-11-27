# Reference design draft (JavaScript) — not working code

**Status: never executed.** These files are the first full design pass of
looprig, written in plain JavaScript before the project moved to TypeScript,
Drizzle and Turborepo. They were not run, not tested, and not linted. They are
kept because they contain the worked-out design for everything that has not
been ported yet — most importantly the engine, the orchestrator and its cursor,
the gates, and the harness hook adapters.

Treat this directory as a **specification to port from, not code to copy**:

- Do not import from it. Nothing in `packages/` may depend on it.
- Do not "fix" it. When a module is ported, the TypeScript version is the truth.
- When porting, follow `docs/ENGINEERING.md`. The draft predates those rules and
  breaks several of them: default exports, truthiness checks, `catch {}` with no
  stated reason, and external input that is cast or used without being parsed.
- The ported store has already diverged from the draft. Testing the port found
  that the draft's `db.js` does not close the database when setup fails after
  opening it (a file-handle leak), silently accepts an invalid journal mode, and
  crashes on a malformed sandbox marker. Expect findings of the same kind in the
  modules that have not been ported yet.

## Port status

| Draft file        | What it designs                                           | Ported to                                  |
| ----------------- | --------------------------------------------------------- | ------------------------------------------ |
| `util.js`         | hashing, canonical JSON, globbing, ids, errors            | `packages/shared` — **ported, tested**     |
| `db.js`           | schema, open/migrate, journal mode, sandbox exclusivity   | `packages/core/src/store` — **ported, tested** |
| `ledger.js`       | append-only hash-chained event log                        | `packages/core/src/store` — **ported, tested** |
| `config.js`       | project discovery, config defaults, driver definitions    | not ported                                 |
| `loops.js`        | loop/phase/gate/output definitions, validation, hashing   | not ported                                 |
| `gates.js`        | built-in gate types, gate evaluation, command execution   | not ported                                 |
| `decisions.js`    | bounded-autonomy policy (pure functions)                  | not ported                                 |
| `memory.js`       | scoped memory with supersession and FTS5 recall           | not ported (FTS5 table exists in the store) |
| `template.js`     | deterministic template language for artifacts             | not ported                                 |
| `artifacts.js`    | deterministic artifact rendering and verification         | not ported                                 |
| `frontmatter.js`  | YAML-subset frontmatter for skills/commands               | not ported                                 |
| `orchestrator.js` | routing conditions, route selection, no-progress fingerprint | not ported                              |
| `engine.js`       | runs, phases, the compare-and-swap cursor, routing, leases | not ported                                |
| `context.js`      | status text, injected prompts, continuation reasons       | not ported                                 |
| `hooks.js`        | session-start/stop hook adapter for four harnesses        | not ported                                 |
| `guard.js`        | per-tool-call path guard (no SQLite on this path)         | not ported                                 |
| `mcp.js`          | MCP server over stdio, twelve workflow tools              | not ported                                 |
| `bin_looprig.js`  | CLI entry with the guard fast path                        | not ported                                 |

Never designed, even as a draft: `sync` (compiling skills/commands/hooks/MCP
config per harness), the `looprig run` autonomous driver, the CLI command
surface, and the Docker sandbox image and runner.
