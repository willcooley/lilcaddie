# looprig

A loop-engineering framework for coding agents. It keeps the loop — state,
gates, routing, decisions and memory — in SQLite **outside** the agent harness,
so work survives a session and continues across Claude Code, Codex, OpenCode
and Gemini CLI.

> **Early.** The engine, an MCP server and a CLI are built and tested, and
> this repository runs its own changes through looprig. There are no harness
> hooks and no sandbox, and nothing is published. The table below is the truth.

## Status

| Area                                                                                                                                                           | State                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Monorepo: pnpm + Turborepo, strict TypeScript, type-checked ESLint, Prettier (Google/gts style)                                                                | **Built**                                                                                                          |
| `@looprig/shared` — errors, hashing, canonical JSON, globbing, branded ids, env registry                                                                       | **Built, tested**                                                                                                  |
| `@looprig/core` store — Drizzle schema and migrations, append-only hash-chained ledger, sandbox exclusivity                                                    | **Built, tested**                                                                                                  |
| Engineering rules for agents, enforced by lint where possible                                                                                                  | **Written** (`docs/ENGINEERING.md`)                                                                                |
| `@looprig/core` loops — definitions parsed and hashed, nine gate types, bounded-autonomy policy                                                                | **Built, tested**                                                                                                  |
| `@looprig/core` engine — runs a loop against the store: phases, gate evaluation, policy, evidence, outputs, decisions, human approval, compare-and-swap cursor | **Built, tested** (library only; no CLI or harness drives it yet)                                                  |
| `@looprig/core` orchestrator — routes between loops from recorded facts; cursor epochs, hop budget, no-progress halt                                           | **Built, tested** (library only)                                                                                   |
| `@looprig/core` memory and artifacts — scoped memory with supersession and ranked recall; artifacts rendered from ledger data and verifiable                   | **Built, tested** (library only)                                                                                   |
| `@looprig/core` project loading — loops, routes, artifacts and policy read from `.looprig/*.json`                                                              | **Built, tested**                                                                                                  |
| `@looprig/mcp` — MCP server over stdio, twelve tools; drives a whole run from an agent                                                                         | **Built, tested**; not yet tried in a real harness                                                                 |
| `@looprig/harness` hooks — session context, stop-gate enforcement, protected-path guard, and recording the harness's own tool calls                            | **Built, tested** with realistic payloads; not installed or run in a real harness, and slow per call until bundled |
| Activity record — every MCP tool call and CLI command, with arguments, duration and any error, in the tamper-evident ledger                                    | **Built, tested**; sees a harness's own tool calls once its hooks are installed                                    |
| `looprig` CLI — start, inspect, record, and the human-only approve / reject / abort                                                                            | **Built, tested**; used on this repository                                                                         |
| `sync` for skills/commands, autonomous driver                                                                                                                  | Planned                                                                                                            |
| Docker sandbox                                                                                                                                                 | Planned; never run under Docker                                                                                    |

"Designed" means the design is written down in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and no code implements it.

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

## Try it

Nothing is published, so run the built binaries from a clone:

```sh
pnpm install && pnpm build
node apps/cli/dist/bin.js help
node apps/cli/dist/bin.js status      # this repository is a looprig project
```

In another repository, `looprig init` creates `.looprig/` with an example
loop. Loops, routes and artifact templates are JSON files; their format is in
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

Start with [`CONTRIBUTING.md`](CONTRIBUTING.md), then read
[`docs/ENGINEERING.md`](docs/ENGINEERING.md). It is binding: Google
TypeScript style, defensive programming and DRY as numbered rules with examples
from this codebase. Checks cannot be switched off from inside a source file.
Agents start from [`AGENTS.md`](AGENTS.md).

## Layout

```
apps/
  mcp/                 the MCP server (`looprig-mcp`)
  cli/                 the command line (`looprig`)
packages/
  shared/              zero-dependency primitives
  core/                the engine: store, loops, gates, orchestrator, memory, artifacts
  typescript-config/   the one tsconfig every package extends
  eslint-config/       the one ESLint config every package extends
docs/
  ENGINEERING.md       rules for changing this repo
  ARCHITECTURE.md      the design and its build status
  design/reference-js/ leftover notes from the first draft
```
