<p align="center">
  <img src="site/looprig.svg" width="96" height="96" alt="looprig" />
</p>

# looprig

The control plane for coding agents: loop state, gates and memory, kept
outside the agent harness.

looprig plugs into Claude Code, Codex, OpenCode or Gemini CLI through MCP,
hooks, skills and commands. The harness still runs the model. looprig holds
the work in one SQLite file beside your repository, so it survives a session
and continues in another tool.

| It keeps    | What that is                                                                                 |
| ----------- | -------------------------------------------------------------------------------------------- |
| **Loops**   | The phases of a piece of work, as JSON. A phase ends only when its gates pass                |
| **Gates**   | Deterministic checks looprig runs itself: a command's exit code, a file, recorded evidence   |
| **Memory**  | Lessons and decisions, readable from any harness                                             |
| **Context** | Where the work stands, what the application is, and where names are defined, given up front  |
| **Ledger**  | An append-only, hash-chained record of every state change. `looprig ledger verify` checks it |

The agent does not decide when it is done. It asks to advance; looprig runs
the gates and answers.

> **Status: early, not published.** You run it from a clone. Claude Code is
> the only harness a model has driven a loop in; Codex, Gemini CLI and
> OpenCode are untried. The [status table](docs/GUIDE.md#status) says what is
> built, tested and used, row by row. Read it before relying on a feature.

## Requirements

- Node 22.18 or newer
- pnpm 10
- No C++ toolchain: the SQLite driver ships prebuilt binaries

## Install

```sh
git clone https://github.com/willcooley/looprig.git
cd looprig
pnpm install
pnpm build
node apps/cli/dist/looprig.js install
```

`install` finds the harnesses on your machine and, for each, adds the MCP
server, the hooks and looprig's commands to that harness's own settings. It
writes launchers to `~/.looprig/bin`; put that folder on your `PATH`, open a
new terminal, and check:

```sh
looprig help
```

`looprig install --dry-run` shows what it would change. `looprig uninstall`
removes exactly what it added.

## Try it

```sh
looprig demo
```

Runs one small loop in a temporary folder and prints each step. It changes
nothing in the folder you are in.

## Use it in a repository

```sh
cd your-repository
looprig setup      # writes .looprig/ and connects your harnesses
looprig trust      # you agree to what this repository's loops may run
looprig doctor     # says what, if anything, still needs fixing
```

`trust` is human-only: looprig runs nothing a repository defines until a
person has agreed to it at a terminal.

### Your first loop

```sh
looprig start example --goal "Try looprig"
looprig advance
```

Nothing has been recorded, so the gate fails and `advance` exits with code 2:

```
retry: Gates failed (attempt 1 of 4).
✗ evidence:done — Found 0 "done" evidence record(s) in this phase; 1 required. ...
```

Record the evidence and advance again:

```sh
looprig evidence add done "Ran the example by hand"
looprig advance
```

```
completed: All exit gates of the final phase passed.
```

The run rendered a report at `.looprig/reports/<run-id>.md`. The record:

```sh
looprig ledger query
looprig ledger verify
```

An agent does the same through MCP tools: `loop_status`, do the phase,
`evidence_add`, `loop_advance`.

## Everyday commands

| Command                                | Does                                                      |
| -------------------------------------- | --------------------------------------------------------- |
| `looprig status`                       | Where the run stands and what to do now                   |
| `looprig start <loop> --goal "<text>"` | Starts a run of a loop                                    |
| `looprig advance`                      | Runs the phase's gates; moves on, or says what is missing |
| `looprig evidence add <kind> "<text>"` | Records something observed                                |
| `looprig approve` / `looprig reject`   | A person's decision on a phase that waits for one         |
| `looprig view`                         | Opens the read-only dashboard on `127.0.0.1`              |
| `looprig brief`                        | What needs you, what is running, what ended               |
| `looprig usage`                        | Tokens by run and by phase                                |
| `looprig ask "<question>"`             | Searches the guide. A search, not a model                 |
| `looprig doctor`                       | Checks the installation and the project                   |

Read commands take `--json`. Every command is in the
[command reference](docs/GUIDE.md#command-reference).

## How it fits together

```
   you                      an agent harness
    │ terminal               │ MCP        │ hooks
    ▼                        ▼            ▼
┌─────────┐          ┌─────────────┐  ┌──────────────────┐
│ looprig │          │ looprig-mcp │  │ looprig hook ... │
└────┬────┘          └──────┬──────┘  └────────┬─────────┘
     └──────────────────────┼──────────────────┘
                            ▼
                 ┌─────────────────────┐   .looprig/loops/*.json
                 │   @looprig/core     │ ◄ .looprig/config.json
                 └──────────┬──────────┘
                            ▼
                 .looprig/state/looprig.db   one SQLite file
```

Three thin interfaces over one engine. None holds state: each command, tool
call or hook opens the project, does one thing and closes it.

## What is in the box

| Feature          | In one line                                                                                   | Guide                                                            |
| ---------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Flows            | Nine ready-made loops with gates, skills and commands: feature, bug, quick, security and more | [Flows](docs/GUIDE.md#flows)                                     |
| Your own loops   | Phases, gates, outputs, policy and budgets in a JSON file                                     | [Writing loops](docs/GUIDE.md#writing-loops)                     |
| Custom gates     | A gate as a module of your own, with tests                                                    | [Custom gates](docs/GUIDE.md#custom-gates)                       |
| Work queue       | Several pieces of work, each claimed by one agent in its own worktree                         | [The queue](docs/GUIDE.md#the-queue-more-than-one-piece-of-work) |
| Viewer           | A live, read-only dashboard: runs, gates, token use, subscription limits, a run's call graph  | [`packages/viewer`](packages/viewer/README.md)                   |
| Sandbox          | A harness, or looprig's record, in a Docker container on a copy of the repository             | [The sandbox](docs/GUIDE.md#the-sandbox)                         |
| Unattended runs  | `looprig run` drives a harness round after round in the sandbox and judges the gates          | [Driving a run](docs/GUIDE.md#driving-a-run-with-nobody-there)   |
| Signed approvals | A person's approval signed with a key or a passkey                                            | [Signing](docs/GUIDE.md#signing-what-you-approve)                |
| CI               | `looprig ci` runs a loop's repository-only gates on a pull request                            | [In a CI job](docs/GUIDE.md#in-a-ci-job)                         |

## Security

looprig takes measures around an agent's work. It does not make an agent
safe to run.

- Gates are run by looprig, not reported by the agent.
- `approve`, `reject`, `trust` and the install commands refuse to run inside
  an agent process.
- A run is held to the loop definition it started under.
- The ledger is hash-chained: an edit breaks the chain and `ledger verify`
  reports it.
- Hooks fail open: a broken hook must not trap the agent. A harness with no
  hooks is not held to its gates.

[Security at a glance](docs/GUIDE.md#security-at-a-glance) lists each measure
and its limits. Report a vulnerability as [`SECURITY.md`](SECURITY.md) says.

## Documentation

| Read                                           | For                                            |
| ---------------------------------------------- | ---------------------------------------------- |
| [`docs/GUIDE.md`](docs/GUIDE.md)               | The full manual                                |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | The design, and what is built versus designed  |
| [`docs/ROADMAP.md`](docs/ROADMAP.md)           | Agreed work that is not built                  |
| [`docs/README.md`](docs/README.md)             | The index of every document and package README |

## Develop

```sh
pnpm install
pnpm verify     # build + typecheck + lint + test, then format check
```

| Command                                   | Does                                        |
| ----------------------------------------- | ------------------------------------------- |
| `pnpm build`                              | Compile every package, in dependency order  |
| `pnpm dev`                                | Compile in watch mode                       |
| `pnpm test`                               | Run the test suites                         |
| `pnpm lint`                               | Type-aware Oxlint                           |
| `pnpm format`                             | Format with Prettier                        |
| `pnpm --filter @looprig/core test`        | One package's tests                         |
| `pnpm --filter @looprig/core db:generate` | Regenerate migrations after a schema change |

```
apps/cli             the command line (`looprig`)
apps/mcp             the MCP server (`looprig-mcp`)
packages/shared      zero-dependency primitives
packages/core        the engine: store, loops, gates, orchestrator, memory
packages/harness     hook adapters, setup, sync, the flows, the sandbox
packages/viewer      the dashboard behind `looprig view`
packages/testing     test helpers
docs/                the guide, architecture, engineering rules, roadmap
site/                the project's web page
```

Work goes to `develop` by pull request; `main` takes `develop` only.
[`CONTRIBUTING.md`](CONTRIBUTING.md) has the setup,
[`docs/ENGINEERING.md`](docs/ENGINEERING.md) the binding rules, and
[`AGENTS.md`](AGENTS.md) what an agent reads first.

## License

Copyright 2026 Chris Cooley.
[PolyForm Shield License 1.0.0](https://polyformproject.org/licenses/shield/1.0.0);
terms in [`LICENSE`](LICENSE). Not open source.

- Use, change and share it, at work included.
- Do not use it to provide a product that competes with looprig without a
  written licence from Chris Cooley.
- Pass on the licence terms and the copyright notice with any copy.
- No right to the name "looprig" or its logo.
- No warranty, no liability.

Third-party files keep their own licences, beside them
(`packages/core/vendor`, `packages/viewer/src/web/fonts`,
`packages/viewer/src/web/ui`).
