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

- A run in the agent's own shell is never recorded as observed, and will
  not be: a hook payload carries no exit code, and anyone can write one.
  Instead, for a gate that names its `commands`, the pre-tool hook refuses
  the run and gives the `looprig observe` line to use. That routing has not
  run inside a real harness. The shell-tool names and the shape of a
  refusal for Codex (`Bash`) and Gemini CLI (`run_shell_command`) were
  checked against their documentation on 2026-11-28, which shows no example
  payload for either. The hook sees through common wrappers (`CI=1`, `env`,
  `sh -c "..."`, brackets) but does not parse the shell: a line written to
  get past it reaches the gate, which fails and says what to run.
- Freshness of observed evidence and a phase's `allow` both need a git
  working tree. Outside one they cannot be judged, and say so.
- A signing key with a passphrase cannot be used by an agent that only
  reads the file. It can still be used by one that watches the person type
  the passphrase or replaces the looprig program. Closing that needs the
  sandbox, or a key held by the operating system or a hardware token. A key
  without a passphrase proves only that the key was used. The prompt reads
  the terminal in raw mode. It was run once on a real Windows console, with
  keys written to the console's input; it has not been run on macOS or
  Linux, where only its tests against a stand-in terminal cover it.
- The false-block corpus (`packages/harness/fixtures/false-blocks/`) holds
  13 cases: 4 seeds, and 9 faults found by reading the shared gates and
  reproduced before they were fixed. None comes from a run: no gate has yet
  been recorded blocking someone's actual work.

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
- `setup` and `update` keep a block in each harness's context file
  (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`), and `sync` keeps a block that
  is there in line with the recorded commands (`sync --check` reports one
  that is not). Claude Code has been seen to load the block, on this
  repository; the other three harnesses have not.
- The `onboard` flow and the `/loop-create` command have each been followed
  once, from their shipped text, by a model that had not seen the
  repository, on a copy of this one. Both got to the end, and what they
  found unclear was fixed. Both of those were driven through the CLI,
  standing in for the MCP tools. `/onboard` has since been run once from
  its slash command in Claude Code, headless, on this repository, with the
  MCP tools and the synced skills, up to the human approval; no person has
  yet approved or corrected the notes it wrote. `/loop-create` has not been
  run in a harness, and in its one trial the person's answers were handed
  to it up front. Neither has been run in Codex, Gemini CLI or OpenCode.
- `map file` on a path that is not in the map prints why and exits 0. That is
  deliberate, and tested: it is an answer. A script that needs to tell the
  two apart has to read the first line.
- The application profile reads names and descriptions from Cargo, Python,
  Go, Maven and .NET manifests without a parser, so an unusually written
  one falls back to its folder's name. Only `package.json` gives scripts
  and entry points; other ecosystems get their usual commands, marked as a
  guess. Node workspaces are honoured; Cargo and Gradle workspaces are not.

- Status and gate messages name MCP tools ("call loop_advance", "the
  output_set tool") even when a person reads them in a terminal. The wording
  should follow who is reading.
- The CLI is not installable by name; it is run as
  `node apps/cli/dist/looprig.js` until something is published.

## 3. Firestarter — the default flow: built as `flows`

Built, with a broader scope than first written: seven flows ship in
`packages/harness/flows/` (feature, bug, migration, tech-debt,
product-idea, security, onboard), installed with `looprig flow install`, and
`feature` and `onboard` are installed by `looprig init`. Each is driven from its first
phase to human approval in `packages/harness/src/flows.test.ts`, with
stand-in commands for the tests and scanners. The shipped `security-scan`
gate has been run by hand with the real Semgrep 1.187, Trivy 0.76 and
Gitleaks 8.30 on Windows: clean and failing cases, and a scanner missing
from the PATH. That is a manual check, not a test in the suite; a CI job
that installs the scanners is not written.

The original notes follow.

### As first written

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
