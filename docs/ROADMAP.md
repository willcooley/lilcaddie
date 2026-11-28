# Roadmap

Requirements that are agreed but not built, in the order they should be done.
Status of what exists is in `README.md`; the design is in `ARCHITECTURE.md`.

## 1. Restructure to monorepo best practice — done, one item open

Requested: restructure in line with monorepo best practice, judged from the
code and config, never from comments.

| Finding                                                                               | Outcome                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Packages ran tools they did not declare, reaching the root's.                         | **Fixed.** Each package declares what its scripts run. The root now holds only `turbo` and `prettier`, and `pnpm verify` passes from a clean state.                                                  |
| Tool versions were stated per package.                                                | **Fixed.** One `catalog` in `pnpm-workspace.yaml`; packages reference `"catalog:"`.                                                                                                                  |
| `tsconfig.json` was copied byte-for-byte between packages.                            | **Fixed.** `packages/typescript-config` holds the options once. A package's `tsconfig.json` is a single `extends`.                                                                                   |
| ESLint config lived only at the root, with one package's exceptions in a global file. | **Fixed.** `packages/eslint-config` holds the rules; each package has its own `eslint.config.js`, and its exceptions live with it. Rules and exception scoping were re-observed failing on fixtures. |
| `turbo.json` listed a `templates/**` build input that does not exist.                 | **Fixed.** Hand-written `inputs` removed; Turborepo's defaults hash every file in the package, which is correct. A change to a config package was confirmed to invalidate dependants' caches.        |
| `core` consumes `shared` through built `dist/`.                                       | **Decided: keep built outputs.** It is what gets published and what `^build` already orders. A `dev` task (`pnpm dev`) runs the compilers in watch mode.                                             |
| One flat `packages/` directory.                                                       | **Fixed in the workspace definition.** `apps/*` is registered for things that run. The directory appears when the first app does; no empty package was created to stand in for it.                   |
| `scripts` blocks are near-identical across packages.                                  | **Left as is.** Turborepo runs a task only where a package defines the script, so each package must name its own. The scripts carry no knowledge beyond the tool name.                               |
| No CI.                                                                                | **Written, never run.** `.github/workflows/ci.yml` runs `pnpm verify` on Windows and Linux. There is no remote to run it on yet.                                                                     |
| Not a git repository.                                                                 | **Done.** Two commits on `main`; there is no remote yet.                                                                                                                                             |

## 2. Port the engine

Order and rationale are in `ARCHITECTURE.md` §11: loops and gates → policy →
engine and cursor → orchestrator → memory and artifacts → MCP server → hook
adapters → CLI → `sync` → sandbox.

Libraries go in `packages/`; the CLI and the MCP server go in `apps/`.

Done so far: loops, gates, policy, engine and cursor, orchestrator, memory,
artifacts, project loading, the MCP server and the CLI. A model has driven a
loop through the MCP tools in a real harness (Claude Code, on this
repository's own `change` loop). Custom gates load from `.looprig/gates/`,
`sync` writes skills and commands out per harness, and `hooks install`
merges the hooks into a harness's settings. The CLI is bundled into one
file, which took a hook call from about 510 ms to about 120 ms. Remaining,
in order: run the hooks, and the synced skills and commands, in each real
harness → autonomous driver → sandbox.

Known rough edges:

- Commands from `agents.toml` have only been fetched from local and
  `file://` sources. Fetch one from GitHub, and run dotagents itself against
  a file that carries looprig's tables.
- `setup` writes this checkout's full path into harness settings, because
  nothing is published. Once it is, those should name `looprig`.

- The MCP server is not bundled. It starts once per session, so its startup
  matters far less than a hook's.
- No hook has run inside a real harness, and the layouts `sync` writes for
  Codex, Gemini CLI and OpenCode follow documentation only.
- OpenCode gets no hooks: it loads plugins, and looprig does not generate one.
- `sync` copies skills and commands; it does not yet generate a context file
  (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`) or write the MCP entry.

- Status and gate messages name MCP tools ("call loop_advance", "the
  output_set tool") even when a person reads them in a terminal. The wording
  should follow who is reading.
- The CLI is not installable by name; it is run as
  `node apps/cli/dist/looprig.js` until something is published.

## 3. Firestarter — the default flow

Requested: research the specification-driven frameworks and their practices,
then ship a default flow that developers can use as-is and that doubles as the
end-to-end test proving looprig works.

It needs the engine, the orchestrator and `sync` to exist, because it is a set
of loops, gates and routes, not prose.

**Default skills and commands to include:**

| Skill                         | Purpose                                                        |
| ----------------------------- | -------------------------------------------------------------- |
| research                      | Gather sources before a position is taken                      |
| investigation                 | Establish what the code does today, from the code              |
| impact analysis               | What a change touches, before it is made                       |
| specification                 | State what must be true when the work is done                  |
| architecture                  | Shape of the solution and the decisions behind it              |
| planning                      | Ordered, verifiable steps                                      |
| contest and prove alignment   | Adversarially challenge that spec, plan and architecture agree |
| auditing                      | Check the work against the spec and the record                 |
| verification of work          | Prove the work does what the spec says                         |
| code review                   | Against best practice and against the design                   |
| adversarial testing           | Try to break it                                                |
| performance                   | Measure, then judge                                            |
| security review (adversarial) | Attack it                                                      |

**How it should be built, to fit looprig:**

- Each skill is a phase or a loop whose exit is a **gate**, not a claim. A
  review that leaves no recorded evidence has not happened.
- "Contest and prove alignment" is a gate over artifacts: spec, plan and
  architecture are rendered deterministically, and the gate fails when they
  disagree.
- The orchestrator routes between them on recorded outputs.
- Running Firestarter against a fixture repository is the acceptance test for
  the framework.

**Research inputs.** The earlier cutlery research already surveys spec-kit,
OpenSpec, BMAD and others (`cutlery/research/spec-driven-development-mental-model.md`,
`agent-repos-and-state-tooling.md`). That material is from August 2026 and
should be refreshed, not redone, when this starts. Its conclusion still bears
on scope: spec-kit owns greenfield specification, so Firestarter should compose
with it where present rather than compete.
