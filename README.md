# looprig

A loop-engineering framework for coding agents. It keeps the loop — state,
gates, routing, decisions and memory — in SQLite **outside** the agent harness,
so work survives a session and continues across Claude Code, Codex, OpenCode
and Gemini CLI.

> **Early.** The foundation is built and tested. The engine, the harness
> adapters, the MCP server, the CLI and the Docker sandbox are not. The table
> below is the truth; nothing here is usable as a tool yet.

## Status

| Area                                                                                                        | State                                   |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Monorepo: pnpm + Turborepo, strict TypeScript, type-checked ESLint, Prettier (Google/gts style)             | **Built**                               |
| `@looprig/shared` — errors, hashing, canonical JSON, globbing, branded ids, env registry                    | **Built, tested**                       |
| `@looprig/core` store — Drizzle schema and migrations, append-only hash-chained ledger, sandbox exclusivity | **Built, tested**                       |
| Engineering rules for agents, enforced by lint where possible                                               | **Written** (`docs/ENGINEERING.md`)     |
| Loops, gates, bounded-autonomy policy                                                                       | Designed, not ported                    |
| Orchestrator and cursor                                                                                     | Designed, not ported                    |
| Memory and deterministic artifacts                                                                          | Designed, not ported (FTS index exists) |
| Harness hook adapters, MCP server                                                                           | Designed, not ported                    |
| `sync` for skills/commands, CLI, autonomous driver                                                          | Planned                                 |
| Docker sandbox                                                                                              | Planned; never run under Docker         |

"Designed" means it exists in `docs/design/reference-js/`, a JavaScript draft
that was never executed. It is a specification to port from.

## What it will do

- **Gates.** A phase ends only when deterministic checks pass: a command's exit
  code, a file, recorded evidence, protected paths left untouched. A failing
  gate tells the agent what to do next, and the agent is sent back to work.
- **Bounded autonomy.** A pure policy decides retry, advance, go back or
  escalate. Reversible decisions proceed; irreversible ones wait for a human.
  Every loop has budgets, so nothing runs forever.
- **An orchestrator whose only job is routing.** Between loops it reads
  recorded outputs, artifacts and gate results, and moves a cursor to the next
  sequence. It never asks a model what to do next.
- **External memory.** Lessons, decisions and the full history of every run sit
  in a tamper-evident ledger that any harness can read.
- **Deterministic artifacts.** Reports rendered from ledger data: the same data
  gives the same bytes, and an edited artifact fails its gate.

The design, and how much of each part exists, is in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Develop

Requires Node 22.18+ and pnpm 10. No C++ toolchain is needed.

```sh
pnpm install
pnpm verify     # build + typecheck + lint + test, then format check
```

| Command                                   | Does                                        |
| ----------------------------------------- | ------------------------------------------- |
| `pnpm build`                              | Compile every package, in dependency order  |
| `pnpm test`                               | Run the test suites                         |
| `pnpm lint`                               | Type-checked ESLint                         |
| `pnpm format`                             | Format with Prettier                        |
| `pnpm --filter @looprig/core db:generate` | Regenerate migrations after a schema change |

## Contributing — people and agents

Read [`docs/ENGINEERING.md`](docs/ENGINEERING.md) first. It is binding: Google
TypeScript style, defensive programming and DRY as numbered rules with examples
from this codebase. Checks cannot be switched off from inside a source file.
Agents start from [`AGENTS.md`](AGENTS.md).

## Layout

```
apps/                  things that run (CLI, MCP server) — none yet
packages/
  shared/              zero-dependency primitives
  core/                state store (schema, migrations, ledger); engine next
  typescript-config/   the one tsconfig every package extends
  eslint-config/       the one ESLint config every package extends
docs/
  ENGINEERING.md       rules for changing this repo
  ARCHITECTURE.md      the design and its build status
  design/reference-js/ unexecuted JavaScript design draft
```
