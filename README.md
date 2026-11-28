# looprig

A loop-engineering framework for coding agents.

An agent harness runs a loop: prompt, act, stop. looprig decides what happens
around that loop — what the agent is told on entry, what must be true before
it may stop, what happens when it is not, and what comes next — and keeps all
of it in one SQLite file **outside** the harness. The work survives a session
and continues in another tool: Claude Code, Codex, OpenCode or Gemini CLI.

- **Gates.** A phase ends only when deterministic checks pass: a command's
  exit code, a file, recorded evidence, protected paths left untouched. A
  failing gate tells the agent what to do, and the agent is sent back.
- **Bounded autonomy.** A pure policy decides: advance, retry, go back,
  escalate. Reversible decisions proceed; irreversible ones wait for a human.
  Every loop has budgets, so nothing runs forever.
- **An orchestrator that only routes.** Between loops it reads recorded
  outputs, artifacts and gate results and picks the next loop. It never asks
  a model what to do next.
- **External memory.** Lessons, decisions and the full history of every run,
  in a tamper-evident ledger any harness can read.
- **Deterministic artifacts.** Reports rendered from the ledger: the same
  records give the same bytes, and an edited report fails its gate.

> **Early, and not published.** You run it from a clone. The engine, the MCP
> server, the CLI and the hook adapters are built and tested, and a model has
> driven a loop through the MCP tools in Claude Code. The other three
> harnesses, and hooks inside any real harness, are untested. See
> [Status](#status).

## Contents

- [Setup](#setup)
- [Setting up a repository](#setting-up-a-repository)
- [Your first loop](#your-first-loop)
- [How it works](#how-it-works)
- [Writing loops](#writing-loops)
- [Routing between loops](#routing-between-loops)
- [Artifacts](#artifacts)
- [Connecting an agent](#connecting-an-agent)
- [Command reference](#command-reference)
- [Extending looprig](#extending-looprig) (custom gates, skills and commands, editor support)
- [Status](#status)
- [Developing looprig](#developing-looprig)

## Setup

Requires **Node 22.18 or newer** and **pnpm 10**. No C++ toolchain is needed:
the SQLite driver ships prebuilt binaries.

```sh
git clone <this repository> looprig
cd looprig
pnpm install
pnpm build
```

That produces two programs:

| Program       | Path                       | For                        |
| ------------- | -------------------------- | -------------------------- |
| `looprig`     | `apps/cli/dist/looprig.js` | You, in a terminal         |
| `looprig-mcp` | `apps/mcp/dist/bin.js`     | An agent harness, over MCP |

`looprig.js` is the whole CLI bundled into one file, so it starts quickly;
that matters for hooks, which start it on every call.

Nothing is installed on your `PATH`. Give the CLI a short name in your shell:

```sh
# bash / zsh
alias looprig='node /path/to/looprig/apps/cli/dist/looprig.js'
```

```powershell
# PowerShell
function looprig { node "C:\path\to\looprig\apps\cli\dist\looprig.js" @args }
```

Check it:

```sh
looprig help
```

The rest of this page writes `looprig` for that command.

## Setting up a repository

In the repository you want to work in, one command does everything the
sections below describe by hand:

```sh
looprig setup
```

It works out which harnesses you use — from what is in the repository
(`.claude/`, `GEMINI.md`, `opencode.json`…) and which programs are installed
— and for each one:

1. creates `.looprig/` with an example loop, if there is none
2. creates `agents.toml`, naming the harnesses (see [below](#commands-from-agentstoml))
3. adds the looprig MCP server to that harness's own configuration file
4. installs any commands `agents.toml` declares
5. writes skills and commands out in that harness's layout

| Option             | Does                                                    |
| ------------------ | ------------------------------------------------------- |
| `--harness <name>` | Chooses harnesses yourself; repeat it for several       |
| `--hooks`          | Also installs the hooks that enforce gates (human only) |
| `--dry-run`        | Says what it would do and changes nothing               |

`setup` is safe to run again: it never replaces a project, a file it did not
write, or a setting that is already right. It works the same on Windows,
macOS and Linux; the paths it writes use forward slashes, which every shell a
harness might use accepts.

Until looprig is published, the settings it writes name this checkout by its
full path, so they suit your machine. Review them before committing.

## Your first loop

If you ran `looprig setup`, you already have the example loop. Otherwise:

```sh
looprig init
```

This creates `.looprig/loops/example.json`, a loop with one phase whose exit
gate is "evidence of kind `done` was recorded". It also creates a report
template, JSON Schemas so your editor can check loop files, and a
`.gitignore` that keeps the store out of git.

```sh
looprig start example --goal "Try looprig"
looprig advance
```

`advance` evaluates the gates. Nothing has been recorded, so it answers
"not yet" and exits with code 2:

```
retry: Gates failed (attempt 1 of 4).
✗ evidence:done — Found 0 "done" evidence record(s) in this phase; 1 required. ...
```

Record the evidence, and advance again:

```sh
looprig evidence add done "Ran the example by hand"
looprig advance
```

```
completed: All exit gates of the final phase passed.
```

The run also rendered a report from what was recorded, at
`.looprig/reports/<run-id>.md`. Everything that happened is in the ledger:

```sh
looprig ledger query
looprig ledger verify
```

That is the whole model. An agent does the same thing through MCP tools
instead of a terminal: it reads the status, does the phase, records what it
observed, and asks to advance. looprig, not the agent, decides whether the
phase is finished.

## How it works

```
   you                      an agent harness
    │                        │            │
    │ terminal               │ MCP        │ lifecycle hooks
    ▼                        ▼            ▼
┌─────────┐          ┌─────────────┐  ┌──────────────────┐
│ looprig │          │ looprig-mcp │  │ looprig hook ... │
│ apps/cli│          │  apps/mcp   │  │ packages/harness │
└────┬────┘          └──────┬──────┘  └────────┬─────────┘
     └──────────────────────┼──────────────────┘
                            ▼
                 ┌─────────────────────┐      .looprig/loops/*.json
                 │   @looprig/core     │ ◄──  .looprig/orchestrator.json
                 │                     │      .looprig/artifacts/*
                 │  project  → engine  │      .looprig/config.json
                 │  loop · orchestrator│
                 │  memory · artifact  │
                 └──────────┬──────────┘
                            ▼
                 ┌─────────────────────┐
                 │ .looprig/state/     │   one SQLite file:
                 │   looprig.db        │   an append-only, hash-chained ledger
                 └─────────────────────┘   plus tables for the current state
```

Three thin interfaces sit over one engine. None of them holds state: each
command, tool call or hook opens the project, does one thing and closes it.

### The words

| Word             | Meaning                                                                      |
| ---------------- | ---------------------------------------------------------------------------- |
| **Loop**         | A named sequence of phases, defined in a JSON file                           |
| **Phase**        | One step: instructions, exit gates, outputs to record, paths to protect      |
| **Gate**         | A deterministic check. Pass or fail, plus a message written as a prompt      |
| **Run**          | One execution of a loop                                                      |
| **Policy**       | What happens after gates are judged: advance, retry, goto, escalate, abort   |
| **Evidence**     | Something the agent observed and recorded: a test run, a measurement         |
| **Output**       | A typed value a phase must record. Routing reads these                       |
| **Decision**     | A recorded choice. Reversible ones apply; irreversible ones wait for a human |
| **Orchestrator** | Rules that choose the next loop from recorded facts                          |
| **Cursor**       | The one pointer to "where are we"                                            |
| **Artifact**     | A file rendered from the ledger                                              |
| **Memory**       | A lesson kept for future sessions, in any harness                            |
| **Ledger**       | The append-only record of every state change                                 |

### What happens when an agent asks to advance

```
agent calls loop_advance
  │
  1. open the project           read and validate .looprig/*.json, open the store
  2. render the phase's artifacts
  3. evaluate every gate        commands run here; nothing is written yet
  4. the policy decides         a pure function of the results and the budgets
  5. one transaction            gate results + the decision + the move,
  │                             each as a ledger event with its table row;
  │                             if another process moved the run first, nothing is written
  6. answer the agent           the new status: what to do now, or why it is not done
  7. record the call            in the activity record, including if it failed
```

Each folder of the code has a README that explains its part in detail; start
from [`docs/README.md`](docs/README.md).

## Writing loops

A loop is one JSON file in `.looprig/loops/`. It is data, never code, and it
is checked strictly: an unknown key is an error, so a typo such as `gate` for
`gates` is reported instead of producing a phase with no exit checks.

`.looprig/loops/bugfix.json`:

```json
{
  "name": "bugfix",
  "description": "Reproduce a bug, fix it, prove it.",
  "phases": [
    {
      "id": "reproduce",
      "instructions": "Write a failing test that reproduces the bug. Record the failing run as evidence.",
      "gates": [
        {"type": "command", "run": "npm test", "expectExit": 1},
        {"type": "evidence", "kind": "reproduction"}
      ]
    },
    {
      "id": "fix",
      "instructions": "Fix the bug without changing the test.",
      "protect": ["test/**"],
      "gates": [{"type": "command", "run": "npm test"}],
      "onFail": {"retry": 3, "then": "escalate"},
      "outputs": {
        "summary": {
          "type": "string",
          "description": "One sentence: what was wrong."
        }
      }
    }
  ]
}
```

Check it, then start it:

```sh
looprig validate
looprig start bugfix --goal "Login fails for emails with a plus sign"
```

### A phase

| Field          | Meaning                                                                 |
| -------------- | ----------------------------------------------------------------------- |
| `id`           | Required. Lower-case name, unique in the loop                           |
| `title`        | Shown in the status. Defaults to the id                                 |
| `instructions` | What the agent is told to do                                            |
| `skill`        | Name of a skill the agent should use for this phase                     |
| `gates`        | Exit checks. All must pass                                              |
| `outputs`      | Values the agent must record. Each required one becomes a gate          |
| `protect`      | Globs that must be unchanged when the phase ends                        |
| `artifacts`    | Artifacts to render before the gates are judged                         |
| `onFail`       | `{"retry": n, "then": "escalate" \| "abort" \| {"goto": "<phase id>"}}` |

### Gates

| Type        | Example                                                                 | Passes when                                 |
| ----------- | ----------------------------------------------------------------------- | ------------------------------------------- |
| `command`   | `{"type": "command", "run": "npm test"}`                                | It exits 0 (or `expectExit`) in time        |
| `file`      | `{"type": "file", "path": "docs/adr/*.md"}`                             | A file matches (`"absent": true` inverts)   |
| `grep`      | `{"type": "grep", "path": "src/**", "pattern": "TODO", "absent": true}` | The pattern is found, or is not             |
| `evidence`  | `{"type": "evidence", "kind": "test-run", "min": 2}`                    | That many records exist in this phase       |
| `approval`  | `{"type": "approval"}`                                                  | A human ran `looprig approve`               |
| `artifact`  | `{"type": "artifact", "name": "report"}`                                | It is rendered and unedited                 |
| `output`    | added for you, one per required output                                  | The output is set and valid                 |
| `unchanged` | added for you by `protect`                                              | The paths match their hashes at phase entry |
| `custom`    | `{"type": "custom", "name": "my-gate"}`                                 | See [Extending](#extending-looprig)         |

A `command` gate also takes `timeoutMs`, `cwd` and `tailLines`; `evidence`
takes `"scope": "run"` to count the whole run. Any gate takes a `message` to
replace the text shown to the agent when it fails.

**A gate fails closed.** A command that times out or crashes, a gate that
throws: all are failures. Nothing unevaluated ever counts as passed.

### Outputs

```json
"outputs": {
  "kind":  {"enum": ["bug", "feature"]},
  "files": {"type": "number"},
  "tag":   {"pattern": "^v\\d+$"},
  "notes": {"required": false}
}
```

Types are `string` (the default), `number` and `boolean`. Values are never
converted: `"3"` is refused for a number.

### What happens when gates fail

By default a phase may fail its gates 3 times and be retried; the fourth
failure escalates the run to a human. A run stops after 30 gate evaluations
in total. Change the defaults for a project in `.looprig/config.json`:

```json
{
  "policy": {
    "retry": 3,
    "then": "escalate",
    "maxIterations": 30,
    "minConfidence": 0.5,
    "oneWayRequiresApproval": true
  }
}
```

A phase overrides `retry` and `then` with `onFail`; a loop overrides the
total with `"budget": {"maxIterations": 50}`.

An **escalated** run waits for you. Look at `looprig status`, then
`looprig approve` to let it continue or `looprig abort` to end it. Those
commands refuse to run inside an agent process.

## Routing between loops

Without an orchestrator, you start each loop by name. With
`.looprig/orchestrator.json`, looprig chooses the next loop from what has been
recorded:

```json
{
  "routes": [
    {
      "id": "done",
      "when": {"run": "bugfix", "status": "completed"},
      "to": "$done"
    },
    {
      "id": "bug",
      "when": {"output": "triage.kind", "equals": "bug"},
      "to": "bugfix"
    },
    {
      "id": "feature",
      "when": {"output": "triage.kind", "equals": "feature"},
      "to": "feature"
    },
    {"id": "first", "to": "triage"}
  ]
}
```

Routes are tried in order and the first whose `when` holds wins. A route goes
to a loop, to `$done` or to `$halt`. Conditions may read:

| Condition                                          | True when                      |
| -------------------------------------------------- | ------------------------------ |
| `{"output": "triage.kind", "equals": "bug"}`       | That loop recorded that output |
| `{"run": "bugfix", "status": "completed"}`         | Such a run happened            |
| `{"last": "bugfix", "status": "failed"}`           | The most recent run is that    |
| `{"artifact": "report"}`                           | It is rendered and unedited    |
| `{"file": "docs/adr/*.md"}`                        | A file matches                 |
| `{"gate": {"type": "command", "run": "npm test"}}` | That gate passes               |
| `{"all": [...]}`, `{"any": [...]}`, `{"not": ...}` | Combinators                    |

```sh
looprig route --dry-run   # which route would match, and why; changes nothing
looprig route             # take it
```

Routing happens only between runs. If the same route would be taken twice
with nothing changed in between, the orchestrator halts instead of looping.
After `$done` or a halt, `looprig reset` begins a new piece of work.

## Artifacts

An artifact is a file rendered from the record of a run. Two files define one:

`.looprig/artifacts/report.json`:

```json
{"output": "docs/runs/{{run.id}}.md", "template": "report.md"}
```

`.looprig/artifacts/report.md`:

```
# {{loop.name}} — {{run.id}}

**Goal:** {{run.goal}}

{{#each phases}}- [{{state}}] {{title}}
{{/each}}
## Evidence

{{#each evidence}}- {{kind}}: {{summary}}
{{else}}None recorded.
{{/each}}
```

Name it in a phase to have it rendered, and gate on it to require it:

```json
{
  "id": "report",
  "artifacts": ["report"],
  "gates": [{"type": "artifact", "name": "report"}]
}
```

A template can read `run`, `loop`, `phases` (each with its `gates`),
`decisions`, `evidence` and `outputs`. The language has values, a few filters
(`json`, `len`, `upper`, `lower`, `trim`, `mark`, `passfail`) and `each`, `if`
and `unless` blocks. It has no clock and no I/O, which is what makes a render
reproducible.

```sh
looprig artifact verify   # every artifact is unedited and reproducible
```

Never edit a rendered artifact. Record what is missing and render again.

## Connecting an agent

### MCP (all four harnesses)

Point the harness's MCP configuration at the built server, with your
repository as the working directory. For Claude Code, in `.mcp.json` at the
repository root:

```json
{
  "mcpServers": {
    "looprig": {
      "command": "node",
      "args": ["/path/to/looprig/apps/mcp/dist/bin.js"]
    }
  }
}
```

```sh
looprig mcp config claude --command node --arg /path/to/looprig/apps/mcp/dist/bin.js
```

prints that entry for any of the four harnesses, in the format each one reads.

| Harness     | Where the entry goes                            | Tried here? |
| ----------- | ----------------------------------------------- | ----------- |
| Claude Code | `.mcp.json`                                     | Yes         |
| Codex CLI   | `[mcp_servers.looprig]` in `.codex/config.toml` | No          |
| Gemini CLI  | `mcpServers` in `.gemini/settings.json`         | No          |
| OpenCode    | `mcp` in `opencode.json`                        | No          |

The agent then has seventeen tools:

| Tool              | Does                                                                   |
| ----------------- | ---------------------------------------------------------------------- |
| `loop_status`     | Where the work stands and what to do now. Called first, every session  |
| `loop_route`      | Lets the orchestrator choose the next loop (`dry_run` to preview)      |
| `loop_start`      | Starts a named loop                                                    |
| `gate_check`      | Evaluates the gates without moving the run                             |
| `loop_advance`    | Declares the phase finished; looprig judges and decides                |
| `evidence_add`    | Records something observed                                             |
| `output_set`      | Sets a declared output                                                 |
| `decision_record` | Records a choice, with reversibility and confidence                    |
| `memory_write`    | Keeps a lesson for future sessions                                     |
| `memory_recall`   | Searches what earlier sessions learned, and what is attached to a file |
| `map_search`      | Finds where a class, function or type is defined                       |
| `map_file`        | Outlines a file: definitions, imports, importers, attached memory      |
| `map_refs`        | Finds where a name is used (matched by name)                           |
| `map_affected`    | Lists the files that depend on a file                                  |
| `map_refresh`     | Brings the code map up to date and reports what it holds               |
| `artifact_render` | Renders an artifact                                                    |
| `ledger_query`    | Reads the history                                                      |

There is deliberately no tool for approving anything.

### Hooks (optional)

MCP tools rely on the agent choosing to call them. Hooks make the harness
call looprig: the status is injected when a session starts, the agent is sent
back if it tries to stop while gates fail, and an edit to a protected file is
refused before it happens.

```sh
looprig hooks install claude --command "node /path/to/looprig/apps/cli/dist/looprig.js"
```

This merges looprig's hooks into the harness's settings file (`claude`,
`codex` or `gemini`; OpenCode uses plugins and has no file to write). Your
other settings and hooks are kept, running it twice changes nothing, and
`looprig hooks uninstall claude` takes out exactly what it added.
`looprig hooks config claude` prints the settings without writing them.

Installing is refused inside an agent process: a stop hook governs every
session in the repository, so a person decides.

Know before you install them: **no hook has yet run inside a real harness**.
Each hook call starts a process and takes about 120 ms with the bundled CLI.
By default only the hooks that run once per turn are installed; `--all` adds
the ones that record every tool call, at that cost per call.

Hooks always exit 0 and fail open: a broken
hook never traps the agent.

## Command reference

| Command                                     | Does                                                   |
| ------------------------------------------- | ------------------------------------------------------ |
| `looprig init`                              | Creates `.looprig/` with an example loop               |
| `looprig status`                            | Cursor, run, phase, gates and what is waiting          |
| `looprig loops`                             | Lists the loops and their phases                       |
| `looprig validate`                          | Checks every definition; changes nothing               |
| `looprig schema <kind>` / `--write`         | Prints a JSON Schema, or writes them all for editors   |
| `looprig sync [--check] [--force]`          | Writes skills and commands out for each harness        |
| `looprig setup [--harness] [--hooks]`       | Sets a repository up for the harnesses in use          |
| `looprig commands install [--check]`        | Installs the commands `agents.toml` declares           |
| `looprig start <loop> [--goal] [--force]`   | Starts a loop. `--force` aborts a live run first       |
| `looprig route [--dry-run]`                 | Lets the orchestrator choose the next loop             |
| `looprig check`                             | Evaluates the gates without moving the run             |
| `looprig advance`                           | Evaluates the gates and applies the policy             |
| `looprig pause` / `resume`                  | Holds and releases the active run                      |
| `looprig abort [<run-id>] [--reason]`       | Ends a live run                                        |
| `looprig reset [--goal]`                    | Begins a new epoch after `$done` or a halt             |
| `looprig approve [<run-id>\|<decision-id>]` | **Human only.** Approves a decision or a run           |
| `looprig reject <decision-id>`              | **Human only.** Rejects a pending decision             |
| `looprig evidence add <kind> <summary>`     | Records evidence                                       |
| `looprig output set <key> <value>`          | Sets an output                                         |
| `looprig decide <question> ...`             | Records a decision                                     |
| `looprig memory add <content>`              | Keeps a lesson (`--kind`, `--scope`, `--key`, `--tag`) |
| `looprig memory recall [<query>]`           | Searches memory                                        |
| `looprig artifact render <name>`            | Renders an artifact                                    |
| `looprig artifact verify`                   | Checks every artifact is unedited and reproducible     |
| `looprig ledger query`                      | Reads the history (`--kind`, `--run`, `--text`)        |
| `looprig ledger verify`                     | Checks the ledger has not been altered                 |
| `looprig activity [--errors]`               | Every tool call and command, newest first              |
| `looprig activity summary`                  | Calls and errors per tool                              |
| `looprig hook <harness> <event>`            | Called by a harness, payload on stdin                  |
| `looprig hooks config <harness>`            | Prints hook settings for a harness                     |
| `looprig hooks install <harness> [--all]`   | **Human only.** Merges the hooks into its settings     |
| `looprig hooks uninstall <harness>`         | **Human only.** Removes them again                     |
| `looprig mcp config <harness>`              | Prints the MCP server entry for a harness              |
| `looprig --version`                         | Prints the version                                     |

`looprig <command> --help` shows a command's usage. Exit codes: `0` ok, `1`
error, `2` "not yet" (gates or a verification failing).

### Environment variables

| Variable          | Effect                                                         |
| ----------------- | -------------------------------------------------------------- |
| `LOOPRIG_ROOT`    | Use this directory as the project, instead of searching upward |
| `LOOPRIG_DB`      | Use this file as the store                                     |
| `LOOPRIG_JOURNAL` | `wal` to opt in to WAL journaling; the default is `delete`     |

## Extending looprig

Most of what you will want to change is data in `.looprig/`, and needs no
code:

| To                                    | Do                                                   |
| ------------------------------------- | ---------------------------------------------------- |
| Add a workflow                        | Add `.looprig/loops/<name>.json`                     |
| Change what "done" means for a step   | Edit that phase's `gates`                            |
| Change how forgiving a step is        | `onFail` on the phase, or `policy` in `config.json`  |
| Chain workflows together              | Add routes to `.looprig/orchestrator.json`           |
| Produce a report or an ADR            | Add an artifact template and name it in a phase      |
| Stop an agent rewriting its own tests | `protect` those paths in the phase                   |
| Require sign-off                      | Add an `approval` gate                               |
| Check something no built-in gate does | Add `.looprig/gates/<name>.mjs`                      |
| Give every harness a skill or command | Add it under `.looprig/skills` or `commands`; `sync` |

Changes take effect on the next command or tool call; nothing needs
restarting. A run already in progress refuses to continue if its loop's
definition changed underneath it: abort it and start again.

When data is not enough, the code is laid out so each kind of change has one
place, and each place has a README with the steps:

| To add                | Start at                                   |
| --------------------- | ------------------------------------------ |
| A gate type           | `packages/core/src/loop/README.md`         |
| A route condition     | `packages/core/src/orchestrator/README.md` |
| A template filter     | `packages/core/src/artifact/README.md`     |
| An engine operation   | `packages/core/src/engine/README.md`       |
| A CLI command         | `apps/cli/src/commands/README.md`          |
| An MCP tool           | `apps/mcp/README.md`                       |
| Support for a harness | `packages/harness/README.md`               |

### Custom gates

When no built-in gate fits, write one. A custom gate is a file,
`.looprig/gates/<name>.mjs`, whose default export decides pass or fail:

`.looprig/gates/coverage-above.mjs`:

```js
export default async (context, gate) => {
  const result = await context.exec('npm run coverage --silent');
  const percent = Number(/(\d+(\.\d+)?)%/.exec(result.output)?.[1]);
  const wanted = Number(gate.options.percent ?? 80);
  return {
    pass: percent >= wanted,
    message: `Coverage is ${percent}%; ${wanted}% is required. Add tests for the uncovered lines.`,
  };
};
```

A loop refers to it by the file's name:

```json
{"type": "custom", "name": "coverage-above", "options": {"percent": 85}}
```

The function receives a `context` and the gate as written in the loop:

| `context.`               | Gives                                                        |
| ------------------------ | ------------------------------------------------------------ |
| `root`                   | Absolute path of the repository                              |
| `phase`                  | The current phase's definition                               |
| `exec(command, options)` | Runs a shell command; resolves to `{code, timedOut, output}` |
| `evidence(kind, scope)`  | Evidence records of that kind, in this `'phase'` or `'run'`  |
| `outputs()`              | Outputs recorded so far in this run                          |
| `approvals()`            | Human approvals granted in this phase                        |
| `artifact(name)`         | The latest render of an artifact: `{path, sha256}` or null   |

It returns `{pass, message}`, and may add an `evidence` object that is stored
with the result. **The message is a prompt**: the agent reads it, so say what
is wrong and what to do.

Three things to know:

- **It fails closed.** A gate that throws, has a syntax error, has no default
  export or returns anything but `{pass, message}` is a failed gate, and the
  agent is told why.
- **It runs only when judged.** `looprig status`, `loops` and `validate` list
  gate files but never import them. A gate's code runs at the same moment a
  `command` gate would run a shell command from the same repository, with
  the same trust.
- **Edits take effect at once**, even in a running MCP server.

`looprig validate` reports a loop that names a gate with no file.

### Skills and commands for every harness

Each harness reads skills and custom commands from its own folders, in its
own format. Keep one copy in `.looprig/` and let `sync` write the rest:

```
.looprig/skills/<name>/SKILL.md   →  .claude/skills/<name>/     (Claude Code)
  (plus any files beside it)         .agents/skills/<name>/     (Codex, Gemini CLI, OpenCode)

.looprig/commands/<name>.md       →  .claude/commands/<name>.md
                                     .opencode/commands/<name>.md
                                     .gemini/commands/<name>.toml
```

A command is a prompt, with `$ARGUMENTS` where the user's words go and an
optional description:

`.looprig/commands/fix-issue.md`:

```
---
description: Fix a numbered issue
---
Fix issue $ARGUMENTS. Start with loop_status.
```

```sh
looprig sync            # write the harness files
looprig sync --check    # exit 2 if any of them has drifted; for CI
```

`sync` records what it wrote in `.looprig/sync.lock.json`, so it can tell its
own files from yours. It will not overwrite a file it did not write, or one
that was edited after it wrote it; it names the file and stops, having
written nothing. `--force` replaces them. A source that is deleted has its
generated files removed. `--harness <name>` limits it to some harnesses.

Commit the lockfile and the generated files, so a clone works without running
anything. A phase names the skill an agent should use with `"skill": "<name>"`.

The Claude Code layout follows its documentation; the other three follow
their vendors' documentation and **have not been run in those harnesses**.
Codex has no project command format looprig knows of, so it gets skills only.

### Commands from agents.toml

looprig shares `agents.toml` with
[dotagents](https://github.com/getsentry/dotagents), Sentry's package manager
for agent skills. dotagents installs skills, MCP servers and hooks from that
file; it has no notion of commands. looprig adds one, in the same style:

```toml
version = 1
agents = ["claude", "codex"]

[trust]
github_orgs = ["myorg"]

[[commands]]
name = "fix-issue"
source = "myorg/agent-commands"
ref = "v1.2.0"

[[commands]]
name = "ship"
source = "path:../shared-prompts"
path = "release/ship.md"
```

```sh
looprig commands install           # fetch, install, and write out per harness
looprig commands install --check   # offline; exit 2 if anything is out of line
```

Each command is fetched into `.looprig/commands/<name>.md`, and from there
`sync` writes it out for every harness, exactly as it does a command you
wrote yourself.

| Field    | Meaning                                            |
| -------- | -------------------------------------------------- |
| `name`   | The command's name: lower case, digits and hyphens |
| `source` | Where it comes from; the forms below               |
| `ref`    | Optional tag, branch or commit to pin to           |
| `path`   | Optional file, or folder, inside the source        |

| Source                   | Is                                                                   |
| ------------------------ | -------------------------------------------------------------------- |
| `owner/repo`             | A GitHub repository (GitLab if `defaultRepositorySource = "gitlab"`) |
| `owner/repo@v1.2.0`      | The same, pinned                                                     |
| `https://github.com/o/r` | A repository by URL                                                  |
| `git:<url>`              | Any git server: `https://`, `ssh://`, `git@`, `file://`              |
| `path:<dir>`             | A directory, relative to the repository root                         |

Without a `path`, a command named `fix-issue` is looked for at
`commands/fix-issue.md`, `.looprig/commands/`, `.agents/commands/`,
`.claude/commands/`, then the top of the source.

What to know:

- **`[trust]` is honoured.** With a `[trust]` table, a source must match
  `github_orgs`, `github_repos` or `git_domains`, by dotagents' own rules, and
  that is checked for every command before anything is fetched. Without the
  table, every source is allowed. Local sources are always allowed.
- **Nothing fetched is run.** Only `git` runs, to fetch. A command is text;
  the repository is read without being checked out.
- **A lockfile records what was installed**, in
  `.looprig/commands.lock.json`: the source, the commit it resolved to and
  the hash of the file. looprig will not replace a command you wrote by hand
  or edited after installing; it names the file and stops. `--force`
  replaces it. A command you stop declaring is removed.
- **It does not disturb dotagents.** dotagents ignores the `[looprig]` and
  `[[commands]]` tables and keeps them when it edits the file (checked
  against dotagents 3.5.0). looprig, for its part, never rewrites
  `agents.toml`: it creates one if there is none, and appends its own table
  if that is missing.
- **Which harnesses** looprig writes for comes from `[looprig] harnesses`,
  else from `agents`. Gemini CLI can only be named in `[looprig]`: dotagents
  does not know it and would reject it in `agents`.

Fetching from a private repository uses your own git credentials. looprig
never asks for a password: if git would prompt, the fetch fails and says so.

### Editor support

`looprig init` writes a JSON Schema for each kind of definition file into
`.looprig/schema/`, generated from the same schemas looprig parses with. A
file that names one gets completion and inline errors in any editor that
understands JSON Schema:

```json
{
  "$schema": "../schema/loop.schema.json",
  "name": "bugfix",
  "phases": []
}
```

`looprig schema --write` refreshes them after an upgrade, and
`looprig schema loop` prints one.

## Status

| Area                                                       | State                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| Store: SQLite, append-only hash-chained ledger             | Built, tested                                                             |
| Loops, nine gate types, policy                             | Built, tested                                                             |
| Engine: runs, evidence, outputs, decisions, human approval | Built, tested                                                             |
| Orchestrator: routes, epochs, hop budget, no-progress halt | Built, tested                                                             |
| Memory and deterministic artifacts                         | Built, tested                                                             |
| Activity record of every tool call and command             | Built, tested                                                             |
| `looprig` CLI                                              | Built, tested; used on this repository                                    |
| Code map: TypeScript, JavaScript, Java, C#, Rust, HTML     | Built, tested; used on this repository                                    |
| Code map: Kotlin                                           | Files recorded, **not parsed**: the grammar is not built yet              |
| MCP server, seventeen tools                                | Built, tested; driven by a model in Claude Code                           |
| MCP with Codex, Gemini CLI, OpenCode                       | Expected from the protocol; **not tried**                                 |
| Hook adapters                                              | Built, tested with documented payloads; **never run in a real harness**   |
| Custom gates from `.looprig/gates/`                        | Built, tested                                                             |
| `sync` of skills and commands to each harness              | Built, tested; layouts for Codex, Gemini CLI, OpenCode **not tried**      |
| JSON Schemas, `validate`, `hooks install`, `mcp config`    | Built, tested                                                             |
| `setup`: harness detection, MCP entry, commands, skills    | Built, tested; run on Windows only                                        |
| Commands from `agents.toml` (shared with dotagents)        | Built, tested against local and `file://` git sources; not against GitHub |
| Autonomous driver (`looprig run`)                          | Planned                                                                   |
| Docker sandbox                                             | Planned                                                                   |
| Published packages                                         | No; run from a clone                                                      |
| Tested on                                                  | Windows 11 only. CI for Linux is written, never run                       |

The design and its reasons are in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md); the agreed order of work is
in [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Developing looprig

```sh
pnpm install
pnpm verify     # build + typecheck + lint + test, then format check
```

| Command                                   | Does                                        |
| ----------------------------------------- | ------------------------------------------- |
| `pnpm build`                              | Compile every package, in dependency order  |
| `pnpm dev`                                | Compile in watch mode                       |
| `pnpm test`                               | Run the test suites                         |
| `pnpm lint`                               | Type-checked ESLint                         |
| `pnpm format`                             | Format with Prettier                        |
| `pnpm --filter @looprig/core test`        | One package's tests                         |
| `pnpm --filter @looprig/core db:generate` | Regenerate migrations after a schema change |

```
apps/
  cli/                 the command line (`looprig`)
  mcp/                 the MCP server (`looprig-mcp`)
packages/
  shared/              zero-dependency primitives: errors, hashing, ids, env
  core/                the engine: store, loops, gates, orchestrator, memory, artifacts
  harness/             hook adapters for the four harnesses
  testing/             helpers shared by the test suites
  typescript-config/   the one tsconfig every package extends
  eslint-config/       the one ESLint config every package extends
docs/                  architecture, engineering rules, roadmap
.looprig/              this repository's own looprig project
```

Imports point one way: apps import packages, `core` imports `shared`, and
never the reverse.

Start with [`CONTRIBUTING.md`](CONTRIBUTING.md), then
[`docs/ENGINEERING.md`](docs/ENGINEERING.md), which is binding: Google
TypeScript style, defensive programming and DRY as numbered rules with
examples from this codebase. Checks cannot be switched off from inside a
source file. Agents start from [`AGENTS.md`](AGENTS.md).

## License

MIT. See [`LICENSE`](LICENSE).
