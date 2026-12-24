<p align="center">
  <img src="site/lilcaddie-mascot.png" width="420" alt="LilCaddie" />
</p>

# LilCaddie

**Leave your coding agents working. Come back to work that passes its checks.**

LilCaddie is the caddie for your coding agents. It carries what they forget,
keeps the scorecard, and does not let them call the job finished until the
checks pass.

It is the control plane for coding agents: an MCP server, hooks and a command
line that hold loop state, gates and memory in SQLite, outside the harness, so
one piece of work continues across Claude Code, Codex, Gemini CLI, OpenCode
and GitHub Copilot CLI. Install it from npm as
[`lilcaddie`](https://www.npmjs.com/package/lilcaddie).

- **An agent says "done" when it is not.** LilCaddie runs the tests and
  checks itself, and sends the agent back with what is missing.
- **What an agent learned dies with the session.** Memory, context and the
  state of the work live in one SQLite file beside your repository. Stop in
  one tool, pick up in another.
- **You end up babysitting.** A run goes on phase by phase and stops only
  where a decision is yours: an approval, a spent budget.

It plugs into Claude Code, Codex, OpenCode, Gemini CLI and GitHub Copilot CLI
through MCP, hooks, skills and commands. The harness still runs the model; LilCaddie is the
control plane around it.

| It keeps    | What that is                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------- |
| **Loops**   | The phases of a piece of work, as JSON. A phase ends only when its gates pass                  |
| **Gates**   | Deterministic checks lilcaddie runs itself: a command's exit code, a file, recorded evidence   |
| **Memory**  | Lessons and decisions, readable from any harness                                               |
| **Context** | Where the work stands, what the application is, and where names are defined, given up front    |
| **Ledger**  | An append-only, hash-chained record of every state change. `lilcaddie ledger verify` checks it |

The agent does not decide when it is done. It asks to advance; lilcaddie runs
the gates and answers.

> **Status: early.** It is on npm as [`lilcaddie`](https://www.npmjs.com/package/lilcaddie). Claude Code is
> the only harness a model has driven a loop in; Codex, Gemini CLI,
> OpenCode and Copilot CLI are untried. The [status table](docs/GUIDE.md#status) says what is
> built, tested and used, row by row. Read it before relying on a feature.

## Requirements

- Node 22.18 or newer, on your `PATH`: lilcaddie's hooks and MCP server
  start `node` from whichever repository you are working in
- No C++ toolchain: the SQLite driver ships prebuilt binaries

## Install

```sh
npm install -g lilcaddie
lilcaddie install
```

The first line puts `lilcaddie` and `lilcaddie-mcp` on your `PATH`. The
second finds the harnesses on your machine and, for each, adds the MCP server,
the hooks and lilcaddie's commands to that harness's own settings, so every
repository is served. Check it:

```sh
lilcaddie help
```

`lilcaddie install --dry-run` shows what it would change. `lilcaddie uninstall`
removes exactly what it added.

To take a newer version later, close your harness sessions and the viewer,
which run the installed package; then `npm install -g lilcaddie@latest`, and
`lilcaddie update` in each repository you set up.

To run it from a clone instead, as for working on lilcaddie itself, see
[Develop](#develop) and the guide's [setup](docs/GUIDE.md#setup). There,
`node apps/cli/dist/lilcaddie.js install --add-to-path` writes launchers to
`~/.lilcaddie/bin` and puts that folder on your own `PATH`.

## Try it

```sh
lilcaddie demo
```

Runs one small loop in a temporary folder and prints each step. It changes
nothing in the folder you are in.

## Use it in a repository

```sh
cd your-repository
lilcaddie setup      # writes .lilcaddie/ and connects your harnesses
lilcaddie trust      # you agree to what this repository's loops, gates and checks may run; its commands then reach your harness
lilcaddie doctor     # says what, if anything, still needs fixing
```

`trust` is human-only: lilcaddie runs nothing a repository defines until a
person has agreed to it, at a terminal or with the dashboard's button. That
covers its loops and gates, and the project's own lint and typecheck commands,
which `lilcaddie map check` runs. After a change to a loop or a gate it asks
again.

### Your first run

Say what you want changed. You do not name a flow:

```sh
lilcaddie start --goal "Emails with a plus sign cannot log in"
```

With no loop named, `start` begins `quick` and says so. `quick` is the short
flow for a small change: a one-page plan, the change and its tests, the
scanners, and your approval. `setup` installed it in a new project, with
`feature` and `onboard`. A security scanner that is not on your machine is
left out of the flows `setup` installs; `setup` says which, and prints the
command that adds it later.

Then open the repository in your harness and run `/lilcaddie-next`: the agent
does each phase and asks lilcaddie to advance. Or start from the harness, with
`/lilcaddie-quick <the change>`. The last phase waits for `lilcaddie approve`,
which only you can type.

`quick` is for a change of at most ten files. A gate counts them, and stops
the run when the change is larger or touches a dependency, a migration, a
deployment or a secret. For larger work, name the flow:
`lilcaddie start feature --goal "<your idea>"`. The guide's
[Flows](docs/GUIDE.md#flows) says which flow is for which size of change.

### A loop by hand

To see how a gate judges a phase, run the example loop yourself:

```sh
lilcaddie start example --goal "Try lilcaddie"
lilcaddie advance
```

Nothing has been recorded, so the gate fails and `advance` exits with code 2:

```
retry: Gates failed (attempt 1 of 4).
✗ evidence:done — Found 0 "done" evidence record(s) in this phase; 1 required. ...
```

Record the evidence and advance again:

```sh
lilcaddie evidence add done "Ran the example by hand"
lilcaddie advance
```

```
completed: All exit gates of the final phase passed.
```

The run rendered a report at `.lilcaddie/reports/<run-id>.md`. The record:

```sh
lilcaddie ledger query
lilcaddie ledger verify
```

An agent does the same through MCP tools: `loop_status`, do the phase,
`evidence_add`, `loop_advance`.

## Everyday commands

| Command                                    | Does                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| `lilcaddie status`                         | Where the run stands and what to do now                                  |
| `lilcaddie start [<loop>] --goal "<text>"` | Starts a run of a loop; with no loop named, `quick`                      |
| `lilcaddie advance`                        | Runs the phase's gates; moves on, or says what is missing                |
| `lilcaddie evidence add <kind> "<text>"`   | Records something observed                                               |
| `lilcaddie approve` / `lilcaddie reject`   | A person's decision on a phase that waits for one                        |
| `lilcaddie view`                           | Opens the dashboard on `127.0.0.1`; `--read-only` leaves its buttons off |
| `lilcaddie brief`                          | What needs you, what is running, what ended                              |
| `lilcaddie usage`                          | Tokens by run and by phase                                               |
| `lilcaddie ask "<question>"`               | Searches the guide. A search, not a model                                |
| `lilcaddie doctor`                         | Checks the installation and the project                                  |

Read commands take `--json`. Every command is in the
[command reference](docs/GUIDE.md#command-reference).

## How it fits together

```
     you              an agent harness
      │ terminal              │ MCP                │ hooks
      ▼                       ▼                    ▼
┌───────────┐         ┌───────────────┐  ┌────────────────────┐
│ lilcaddie │         │ lilcaddie-mcp │  │ lilcaddie hook ... │
└─────┬─────┘         └───────┬───────┘  └─────────┬──────────┘
      └───────────────────────┼────────────────────┘
                              ▼
                   ┌─────────────────────┐   .lilcaddie/loops/*.json
                   │   @lilcaddie/core   │ ◄ .lilcaddie/config.json
                   └──────────┬──────────┘
                              ▼
                .lilcaddie/state/lilcaddie.db   one SQLite file
```

Three thin interfaces over one engine. None holds state: each command, tool
call or hook opens the project, does one thing and closes it.

## What is in the box

| Feature          | In one line                                                                                                                                                                                                                             | Guide                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Flows            | Eighteen ready-made loops with gates, skills and commands: quick, task, feature, bug and more                                                                                                                                           | [Flows](docs/GUIDE.md#flows)                                                             |
| Rule packs       | Work held to published standards (OWASP ASVS, NIST SP 800-63B, CWE) by fixed checks lilcaddie runs                                                                                                                                      | [Holding work to published standards](docs/GUIDE.md#holding-work-to-published-standards) |
| Your own loops   | Phases, gates, outputs, policy and budgets in a JSON file                                                                                                                                                                               | [Writing loops](docs/GUIDE.md#writing-loops)                                             |
| Custom gates     | A gate as a module of your own, with tests                                                                                                                                                                                              | [Custom gates](docs/GUIDE.md#custom-gates)                                               |
| Work queue       | Several pieces of work, each claimed by one agent in its own worktree                                                                                                                                                                   | [The queue](docs/GUIDE.md#the-queue-more-than-one-piece-of-work)                         |
| Viewer           | A live dashboard: runs, gates, token use, subscription limits, a run's call graph, and buttons for your approvals                                                                                                                       | [`packages/viewer`](packages/viewer/README.md)                                           |
| Sandbox          | A harness, or lilcaddie's record, in a Docker container on a copy of the repository                                                                                                                                                     | [The sandbox](docs/GUIDE.md#the-sandbox)                                                 |
| Unattended runs  | `lilcaddie run` drives a harness round after round in the sandbox and judges the gates                                                                                                                                                  | [Driving a run](docs/GUIDE.md#driving-a-run-with-nobody-there)                           |
| Signed approvals | A person's approval signed with a key or a passkey, or on a phone from an address the agent puts in the chat (not yet tried on a real phone)                                                                                            | [Signing](docs/GUIDE.md#signing-what-you-approve)                                        |
| CI               | `lilcaddie ci` runs a loop's repository-only gates on a pull request and, with `--status`, sets a commit status a branch rule can require; `lilcaddie pr evidence --post` puts a run's gate evidence on the pull request as one comment | [In a CI job](docs/GUIDE.md#in-a-ci-job)                                                 |

## Security

lilcaddie takes measures around an agent's work. It does not make an agent
safe to run.

- Gates are run by lilcaddie, not reported by the agent.
- `approve`, `reject`, `trust`, the rule-pack sign-offs and the install commands refuse to run inside
  an agent process.
- A run is held to the loop definition it started under.
- The ledger is hash-chained: an edit breaks the chain and `ledger verify`
  reports it.
- Hooks fail open: a broken hook must not trap the agent. The exception:
  where a link keeps the project from loading, or the guard fails in a project
  that loads, a file write and a git command that throws changes away are
  refused, unless the guard only watches. Where a definition is merely broken,
  nothing is guarded until it is mended. [The guide](docs/GUIDE.md#hooks-optional)
  says what else goes through with the record in the sandbox.
  A harness with no hooks is not held to its gates.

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
mise run setup  # or, with Node and pnpm already there: pnpm install && pnpm build
pnpm verify     # build + typecheck + lint + test, then format check
```

mise puts pnpm on your `PATH` only inside `mise run` and `mise exec`, unless
you have [activated it in your shell](https://mise.jdx.dev/getting-started.html):
without that, `mise run verify`, or `mise exec -- pnpm <command>`.

| Command                                     | Does                                        |
| ------------------------------------------- | ------------------------------------------- |
| `pnpm build`                                | Compile every package, in dependency order  |
| `pnpm dev`                                  | Compile in watch mode                       |
| `pnpm test`                                 | Run the test suites                         |
| `pnpm lint`                                 | Type-aware Oxlint                           |
| `pnpm format`                               | Format with Prettier                        |
| `pnpm --filter @lilcaddie/core test`        | One package's tests                         |
| `pnpm --filter @lilcaddie/core db:generate` | Regenerate migrations after a schema change |

```
apps/cli             the command line (`lilcaddie`)
apps/mcp             the MCP server (`lilcaddie-mcp`)
packages/shared      zero-dependency primitives
packages/core        the engine: store, loops, gates, orchestrator, memory
packages/standards   the rule-pack library: controls, patterns, example bindings, adapters
packages/harness     hook adapters, setup, sync, the flows, the sandbox
packages/viewer      the dashboard behind `lilcaddie view`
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
[MIT License](https://opensource.org/license/mit); terms in
[`LICENSE`](LICENSE). Open source.

- Use, change, share and sell it, at work included.
- Pass on the licence terms and the copyright notice with any copy.
- No right to the name "lilcaddie" or its logo.
- No warranty, no liability.

Third-party files keep their own licences, beside them
(`packages/core/vendor`, `packages/viewer/src/web/fonts`,
`packages/ui/src`).
