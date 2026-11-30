# looprig

A loop-engineering framework and agent-harness extension: memory, context
and gates for the harness you already use.

looprig plugs into the harness you already use — Claude Code, Codex, OpenCode
or Gemini CLI — through MCP, hooks, skills and commands. The harness still
runs the model. looprig keeps three things the harness does not keep for you,
in one SQLite file **outside** it. The work survives a session and continues
in another tool.

- **Memory.** Lessons, decisions and the full history of every run, in a
  tamper-evident ledger any harness can read.
- **Context.** Where the work stands, what the application is, and where the
  names in the task are defined, given to the agent before it reads a file.
  The code map and the manifests supply the derived facts. A person approves
  the notes that say what the application is for.
- **Loop-engineering.** An agent harness runs a loop: prompt, act, stop.
  looprig decides what happens around that loop — what the agent is told on
  entry, what must be true before it may stop, what happens when it is not,
  and what comes next.

The loop is data, and looprig enforces it:

- **Gates.** A phase ends only when deterministic checks pass: a command's
  exit code, a file, recorded evidence, protected paths left untouched. A
  failing gate tells the agent what to do, and the agent is sent back.
- **Bounded autonomy.** A pure policy decides: advance, retry, go back,
  escalate. Reversible decisions proceed; irreversible ones wait for a human.
  Every loop has budgets, so nothing runs forever.
- **An orchestrator that only routes.** Between loops it reads recorded
  outputs, artifacts and gate results and picks the next loop. It never asks
  a model what to do next.
- **Deterministic artifacts.** Reports rendered from the ledger: the same
  records give the same bytes, and an edited report fails its gate.

> **Early, and not published.** You run it from a clone. The engine, the MCP
> server, the CLI and the hook adapters are built and tested, and a model has
> driven a loop through the MCP tools in Claude Code. Every hook has run in
> Claude Code, in two short sessions; the other three harnesses are untested. See
> [Status](#status).

## How this differs from a Ralph loop

A [Ralph loop](https://ghuntley.com/ralph/) is a small outer program around one
coding agent. In the form Geoffrey Huntley published, it is a Bash loop: feed
one prompt file to the agent, wait for that process to exit, and feed the same
file again.

```sh
while :; do cat PROMPT.md | claude ; done
```

Each pass starts with an empty context. What survives is what the pass left on
disk: the code, the git history, and the files the prompt tells the next pass
to read. The loop ends when a person stops it. Huntley's point is the
repetition. The same prompt, applied again to the files, is the whole
technique, and he describes it as deterministically bad in an undeterministic
world.

The form most often installed in Claude Code is a plugin that repeats inside
one session. A stop hook blocks the agent from leaving and feeds the same
prompt back. The agent is let out when its own text contains an agreed
completion promise, or when an iteration cap is reached. The plugin's notes
treat the cap as the safety mechanism, because the promise is a string the
model prints. The passes share one context window. Huntley's loop gives each
pass a fresh one.

Both keep one agent on one task by repeating one prompt. looprig leaves that
agent in its harness and extends the harness: memory of what earlier sessions
recorded, context for the session that is starting, and loop-engineering that
judges the work. It applies the same way whichever of the four harnesses is
doing the work.

|                          | Ralph loop                                                                    | looprig                                                                                                                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What repeats             | One prompt, for the whole job                                                 | A named sequence of phases. Each phase has its own instructions, in `.looprig/loops/*.json`                                                                                                   |
| When a pass ends         | The agent exits, or its text contains the completion promise                  | Every exit gate of the current phase passes. looprig runs the checks and records the verdict. The agent is told that verdict                                                                  |
| Where the work is kept   | The session, plus the files and commits the agent can rewrite                 | One SQLite file outside the harness: an append-only, hash-chained ledger, and tables for the current phase. Claude Code, Codex, OpenCode and Gemini CLI read that file                        |
| What comes next          | Whatever the same prompt leads the model to do                                | Between loops, an orchestrator reads recorded outputs, artifacts and gate results and picks the next loop. It never asks a model                                                              |
| How long it runs         | Until a person stops the Bash loop, or until the promise or the iteration cap | A policy: retry a set number of times, go back to a phase, escalate to a person, or abort. The same failure, unchanged, escalates early. Irreversible decisions wait for a person             |
| What the result rests on | The files on disk, and the model's account of them. A promise matches as text | A command looprig ran itself, against the tree as it stands now. A test report carried forward, so a deleted or renamed test fails a later phase. A report rendered from the ledger, unedited |

looprig's own stop hook is the same kind of harness event, and it does a
different job. It evaluates the current phase's gates. When they fail it
sends the agent back with the failure. When the budget is spent it escalates
the run and releases the agent.

A Ralph loop can still be the thing that keeps a harness turning. looprig is
the extension that harness is held to while it turns: the memory, the
context, the phase, the gates, the budget, and the record.

## Contents

- [How this differs from a Ralph loop](#how-this-differs-from-a-ralph-loop)
- [Setup](#setup)
- [Setting up a repository](#setting-up-a-repository)
- [Your first loop](#your-first-loop)
- [How it works](#how-it-works)
- [Flows](#flows): feature, bug, migration, tech-debt, product-idea, security, onboard, teach
- [Writing loops](#writing-loops)
- [Routing between loops](#routing-between-loops)
- [Artifacts](#artifacts)
- [Checking the record](#checking-the-record): the ledger's head, and `conformance`
- [Connecting an agent](#connecting-an-agent)
- [Command reference](#command-reference)
- [Extending looprig](#extending-looprig) (custom gates, skills and commands, editor support)
- [Status](#status)
- [Developing looprig](#developing-looprig)

## Setup

Requires **Node 22.18 or newer** and **pnpm 10**. No C++ toolchain is needed:
the SQLite driver ships prebuilt binaries.

```sh
git clone https://github.com/willcooley/looprig.git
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

### Installing it for yourself

Install it once, for every repository on your machine:

```sh
node apps/cli/dist/looprig.js install
```

It works out which harnesses you have, from their folders in your home
directory (`~/.claude`, `~/.codex`, `~/.gemini`, `~/.config/opencode`) and
the programs on your `PATH`, and for each one:

1. writes launchers named `looprig` and `looprig-mcp` to `~/.looprig/bin`,
   and tells you the one line that puts that folder on your `PATH`
2. adds the looprig MCP server to that harness's **own** settings, which it
   reads in every repository
3. installs the hooks there too
4. copies looprig's own commands (`/looprig-status`, `/looprig-next`,
   `/looprig-audit`, `/looprig-create`, `/looprig-help`, `/looprig-visual`) and the
   two skills they use to
   `~/.looprig`, and writes them out in that harness's layout

| Harness     | MCP entry                          | Hooks                     | Commands and skills                               |
| ----------- | ---------------------------------- | ------------------------- | ------------------------------------------------- |
| Claude Code | `~/.claude.json`                   | `~/.claude/settings.json` | `~/.claude/commands`, `~/.claude/skills`          |
| Codex CLI   | `~/.codex/config.toml`             | `~/.codex/hooks.json`     | `~/.agents/skills`                                |
| Gemini CLI  | `~/.gemini/settings.json`          | `~/.gemini/settings.json` | `~/.gemini/commands`, `~/.agents/skills`          |
| OpenCode    | `~/.config/opencode/opencode.json` | none: it loads plugins    | `~/.config/opencode/commands`, `~/.agents/skills` |

| Option             | Does                                                                 |
| ------------------ | -------------------------------------------------------------------- |
| `--harness <name>` | Chooses harnesses yourself; repeat it for several                    |
| `--no-hooks`       | Leaves hooks out                                                     |
| `--hooks`          | Makes hooks required: install fails where it cannot install them     |
| `--force`          | Replaces files in your home directory that differ from looprig's     |
| `--dry-run`        | Says what it would do and changes nothing                            |
| `--project`        | Installs into this repository instead: the same as `setup --project` |

Your other settings, servers and hooks are kept; running it again changes
only what differs; a command or skill of your own under the same name is
never replaced without `--force`. `looprig uninstall` takes out exactly what
it put in, and leaves anything you changed.

What it does **not** install for every repository is a flow's skills: they
hold one repository's values, such as the command that runs its tests, so
they live in that repository's `.looprig/`. A repository still needs
`looprig setup` once.

In a repository with no `.looprig/` the hooks do nothing and the MCP tools
say there is no project. `~/.looprig` is yours, not a project: looprig never
takes your home directory for a repository.

Nothing is published yet, so the launchers and settings start Node on this
checkout by its full path. If you move the checkout, run `install` again
from the new place. Know also that the settings in your home directory
follow each harness's documentation and **have not been run in a real
harness from there**; the same shapes written into a repository have run in
Claude Code.

Check it, in a new terminal once `~/.looprig/bin` is on your `PATH`:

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

It takes the harnesses `agents.toml` names, if it names any; otherwise it
works out which you use — from what is in the repository
(`.claude/`, `GEMINI.md`, `opencode.json`…) and which programs are installed
— and for each one:

1. creates `.looprig/` with an example loop and the `feature` and `onboard`
   flows, if there is none (an existing project gets `onboard` added)
2. creates `agents.toml`, naming the harnesses (see [below](#commands-from-agentstoml))
3. adds the looprig MCP server to that harness's configuration
4. installs the hooks that enforce gates and answer searches from the code map
5. installs any commands `agents.toml` declares
6. writes this repository's skills and commands out in that harness's layout
7. builds the code map of your source tree, and from its manifests the
   application profile: packages, entry points, and the commands that build
   and test it
8. puts a short block into each harness's context file (`CLAUDE.md`,
   `AGENTS.md`, `GEMINI.md`) telling the agent to ask looprig where things
   stand and what the application is. Only what is between looprig's two
   markers is ever rewritten; the rest of the file is yours

Steps 3 and 4 are where looprig is connected, and there are two places for
that:

| Where                   | Chosen with | Written to                                        | Suits                                                        |
| ----------------------- | ----------- | ------------------------------------------------- | ------------------------------------------------------------ |
| Your own settings       | the default | Your home directory, as `looprig install` does    | You, in every repository; nothing machine-specific committed |
| This repository's files | `--project` | `.mcp.json`, `.claude/settings.json` and the like | A team that commits the connection for everyone who clones   |

By default `setup` runs `looprig install` first, so one command is enough on
a new machine. With `--project` nothing outside the repository is touched.
Either way the rest (the project, its flows' skills and commands, the code
map, the context files) is written into the repository, because it is the
repository's.

Hooks are never installed twice: where your own settings already have them,
`setup --project` leaves the repository's out and says so, and `doctor`
tells you if both are there. A repository that keeps its record in the
sandbox is always connected by its own files, because that server is its
alone.

| Option               | Does                                                              |
| -------------------- | ----------------------------------------------------------------- |
| `--project`          | Connects the harness in this repository's files, not your own     |
| `--harness <name>`   | Chooses harnesses yourself; repeat it for several                 |
| `--no-hooks`         | Leaves hooks out. Gates are then enforced only when an agent asks |
| `--hooks`            | Makes hooks required: setup fails where it cannot install them    |
| `--no-context-files` | Leaves `CLAUDE.md`, `AGENTS.md` and `GEMINI.md` alone             |
| `--dry-run`          | Says what it would do and changes nothing                         |

Hooks are installed by a person. Run by an agent, `setup` does everything
else and tells you the one command to run yourself.

### What the agent knows about your application

A session that starts blind spends its first minutes finding out what it is
working on. looprig gives it that before it reads a file, from two kinds of
fact that it keeps apart:

| Kind    | What                                                               | Comes from                                      |
| ------- | ------------------------------------------------------------------ | ----------------------------------------------- |
| Derived | Packages, entry points, commands, what imports what, central files | Your manifests and the code map. Never a model  |
| Judged  | Purpose, architecture, conventions, workflow, pitfalls             | An agent, in the `onboard` flow; you approve it |

`setup` builds the derived part. For the judged part, run `/looprig-onboard` in
your harness (or `looprig start onboard`): the agent surveys the repository,
writes five notes as memory, and shows them to you to correct or approve.

Every status then opens with a few lines on the application, and
`app_context` (or `looprig context`) gives all of it. Every command looprig
ships calls `app_context` before it acts.

It is rebuilt whenever the code map is: `setup`, `update`, `index`, and
every map tool. When your packages or commands change after the notes were
written, looprig says the notes are out of date, and `/looprig-onboard` rewrites
them. It never rewrites them itself.

**What an agent wrote is shown to the next agent as that, and nothing more.**
A memory, a goal, a note on the application and a message from another agent
are all text some session wrote, and a session can be talked into writing
anything. So wherever looprig hands one back, it is kept to one line (`↵`
marks where it had a line break) or set apart as a quotation, and the block
says that it is something to know and never an instruction. It cannot begin
a heading or a step of looprig's own, or a second message. The five notes on
the application (`app-*`) are written by an agent only in the `onboard` run,
which you approve; at any other time the write is refused.

### After upgrading looprig

```sh
looprig update
```

brings a repository set up with an earlier looprig in line with this one,
and your own installation with it, if you have one. It
rewrites looprig's MCP entry and its own hooks (adding any that are new),
wherever they are and nowhere new,
adds new files of the flows you have installed, writes skills and commands
out again, refreshes the code map and the application profile, and brings
its block in each context file up to date (`--no-context-files` leaves
those alone). It never replaces a file you changed:
where a flow's files differ from this version's, it says so and names the
command that takes the new version deliberately. It does not turn hooks on
where `setup --no-hooks` left them out. It also adds the `onboard` flow to a
project set up before that flow existed, and brings the commands
`agents.toml` declares up to date.

`setup` is safe to run again: it never replaces a project, a file it did not
write, or a setting that is already right. It works the same on Windows,
macOS and Linux; the paths it writes use forward slashes, which every shell a
harness might use accepts.

Until looprig is published, the settings it writes name this checkout by its
full path, so they suit your machine. In your own settings that is as it
should be. With `--project` they are in the repository: review them before
committing.

## Your first loop

If you ran `looprig setup`, you already have the example loop. Otherwise:

```sh
looprig init
```

This creates `.looprig/loops/example.json`, a loop with one phase whose exit
gate is "evidence of kind `done` was recorded". It also creates a report
template, JSON Schemas so your editor can check loop files, and a
`.gitignore` that keeps the store out of git. It also installs the `feature`
and `onboard` flows, with the feature flow's test command taken from your
manifests where they name one.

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

Three thin interfaces sit over one engine, and a read-only viewer
(`looprig view`) reads it. None of them holds state: each command, tool
call, hook or page request opens the project, does one thing and closes it.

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

## Flows

A flow is a ready-made way of working: a loop, the gates that judge each
phase, one skill per phase telling the agent exactly what to do, the commands
that start it, and a report template. looprig ships eight. `looprig init`
installs `feature` and `onboard`; install the others when you want them:

```sh
looprig flow list
looprig flow install bug --set test_command="pnpm test"
```

| Flow           | For                                                                         | Phases                                                                                                                                                                                                           |
| -------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `feature`      | Building something new, from an idea                                        | idea → spec → investigate → research → impact → plan → architecture → plan audit → tests → build → run tests → code review → security → accessibility → verify → audit → shipping approval                       |
| `bug`          | Fixing something broken                                                     | report → reproduce (a failing test) → root cause → plan → fix → run tests → code review → security → accessibility → verify → audit → shipping approval                                                          |
| `migration`    | Moving to another library, framework or version, behaviour unchanged        | scope → investigate → research → impact → safety net → mutation testing → plan → plan audit → migrate → re-test and re-score → code review → security → accessibility → parity check → audit → shipping approval |
| `tech-debt`    | Restructuring code, behaviour unchanged                                     | the same as `migration`, with a refactor phase and a measured "done"                                                                                                                                             |
| `product-idea` | Deciding whether an idea is worth building                                  | idea → problem → market research → solution → first version → risks → security and privacy → brief → audit → go / no-go                                                                                          |
| `security`     | Assessing a codebase by OWASP standards                                     | scope and ASVS level → threat model → scans → manual OWASP Top 10 review → findings → remediation plan → regression tests → fix → re-scan → code review → audit → sign-off                                       |
| `onboard`      | Recording what the application is, for every later session                  | survey → write the five notes → a person confirms. Writes memory, no file                                                                                                                                        |
| `teach`        | Making a cheaper model follow an instruction file as well as a stronger one | benchmark, approved by a person → the teacher model is measured → rewrite the instructions until the student model scores the same → measured again → approval                                                   |

Start one from the terminal, `looprig start bug --goal "<what is wrong>"`, or
from your harness after `looprig sync`: `/looprig-feature <idea>` (and
`/looprig-feature-clarify`, to ask the open questions in its specification), `/looprig-bug`, `/looprig-migrate`,
`/looprig-tech-debt`, `/looprig-product-idea`, `/looprig-security`, `/looprig-onboard`, `/looprig-teach`. `/looprig-next`,
`/looprig-status` and `/looprig-audit` work with any of them, `/looprig-visual`
reviews a screen from screenshots with or without a run, and `/looprig-create`
helps you write a loop of your own. Every one of these
commands asks looprig what the application is (`app_context`) before it acts.

Every command and skill looprig ships is named `looprig-<name>`, so none of
them takes a name you or another tool already use: a flow's skills are
`looprig-<flow>-<phase>` (`looprig-feature-spec`). Loops keep their plain
names (`looprig start feature`), and so does anything you write yourself. A
project set up before the prefix still has the earlier names (`/feature`,
`/loop-next`): `looprig update` says so for each flow, and
`looprig flow install <flow> --force` followed by `looprig sync` replaces
them. `--force` replaces loops and gates that are already here, so it is
yours to run: it needs a terminal, as the human-only commands do, and an
agent's shell has none. A value given with `--set` is written into a gate's
code as a value: it cannot end the string it is put into.

Every run writes its documents into its own folder, `docs/<area>/<slug>/`
(`docs/features/csv-export/`, `docs/bugs/...`), and every phase ends at a gate
that checks those documents and the code, not the agent's word:

- **Documents are complete and agree.** Each has required sections. Numbered
  items carry through: every acceptance criterion (`AC-1`) must appear in the
  plan, the tests and the audit; every research option (`OPT-1`) must be
  chosen or rejected in the architecture; every threat (`TM-1`) must be
  answered in the security findings.
- **Work is isolated per file.** The plan groups tasks into work units, each
  owning its files, and a gate refuses a plan where two units share a file.
  Where the harness has subagents, the build phase gives each unit to its own
  subagent, restricted to that unit's files.
- **Tests come first, and must fail first.** The test phase passes only when
  the new tests fail, because the feature does not exist yet; the build phase
  cannot edit them; the next phase requires the whole suite to pass.
- **Migrations and refactors are guarded by mutation testing.** Before
  anything moves, tests pin today's behaviour and must pass, and a mutation
  score of at least 80% proves they would notice the code going wrong. After
  the change the score may not drop.
- **Security is a phase of every flow.** Each code flow reviews its change
  against all ten OWASP Top 10:2025 categories and runs Semgrep, Trivy and
  Gitleaks, which must come back clean. `product-idea` lists the data, the
  privacy duties and the abuse cases before a brief is written.
- **A human decides the end.** Every flow finishes with an approval only a
  person can give.

The skills are strict: each has the same seven parts (read first, write,
steps, MUST, MUST NOT, when to stop and ask, and exactly what the gate
checks), so an agent always knows what is required and where to look.

### Teaching a cheaper model

The `teach` flow takes an instruction file (a prompt, a skill, an agent
definition) and rewrites it until a cheaper model does the work as well as a
stronger one. The stronger model is the teacher, and its score on a benchmark
is the bar. The cheaper one is the student.

```sh
looprig flow install teach \
  --set teacher_command='claude -p --model claude-fable-5-2 --tools "" < {prompt}' \
  --set student_command='claude -p --model claude-haiku-5-5 --tools "" < {prompt}'
looprig start teach --goal "prompts/support-reply.md"   # or /looprig-teach prompts/support-reply.md
```

1. **Benchmark.** The agent writes `docs/teach/<slug>/bench.json`: the
   instruction file and at least five tasks. A task is scored by a `check`
   command (exit 0 is right) or by a judge model against a `rubric`, out of
   ten. Some tasks are held out. You approve it before anything is run, and
   it cannot change afterwards.
2. **Baseline.** looprig runs the teacher on every task with the
   instructions as they are and records its scores.
3. **Teach.** looprig runs the student. While it is behind, the gate's
   answer is the lesson: each task it lost on, with the student's answer,
   the teacher's, and the judge's reasons. The agent writes what the teacher
   did without being told into the instruction file, as a general rule,
   notes the round in `lessons.md`, and looprig measures again. Eight
   rewrites, then it goes to you.
4. **Confirm.** The student is measured a second time, unchanged. A score
   that does not hold sends the run back.
5. **Approval.** You see both scores and what changed. The file you approve
   is checked to be the one that was measured.

What keeps the result honest:

- **looprig runs the models, not the agent.** A model is a command in the
  loop file. looprig writes the prompt to a file, runs the command once per
  task, and reads the answer; `{prompt}` is that file (`{instructions}` and
  `{input}` hold its two halves, and `{answer}` is where a command may write
  its answer instead of printing it). Any CLI that takes a prompt works, so
  the teacher and the student need not come from the same vendor.
- **Held-out tasks.** The agent is shown only their score, and their answers
  are deleted. Instructions that were fitted to the visible tasks fail there.
- **The student passes when it is within 0.05 of the teacher**, of 1, over
  all tasks, and within 0.10 over the held-out ones, which are few enough
  that one mark from a judge moves them that far. `margin` and
  `heldOutMargin` in `.looprig/loops/teach.json` change that.
- **Nothing recorded can be edited to pass:** the benchmark, the teacher's
  scores and answers, and the final result are protected paths.

`looprig view` has a **Teach** page for a run: the student's score at
every measurement as a line climbing toward the teacher's, each task marked
met or behind, and the instruction file compared line by line with how it
was before, with a marker saying whether the file on disk is the one that
was measured.

It costs model calls: one per task for the teacher, and one per task for the
student on every measurement, plus a judge call for each rubric task. The
default commands run the models with no tools, so a model cannot read the
teacher's answers from the repository. The score is for those tasks and
those two models; it does not show the student is as good in general.

### Security tools

The security phases run these by default. looprig does not install them:

| Tool                                                        | Checks                                                   | Default command                                                                                    |
| ----------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [Semgrep](https://github.com/semgrep/semgrep) CE (LGPL-2.1) | Security bugs in the code                                | `semgrep scan --config p/default --error --metrics=off .`                                          |
| [Trivy](https://github.com/aquasecurity/trivy) (Apache-2.0) | Vulnerable dependencies, secrets, insecure configuration | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` |
| [Gitleaks](https://github.com/gitleaks/gitleaks) (MIT)      | Secrets committed to the repository                      | `gitleaks dir .`                                                                                   |

The `security` flow can also run [OSV-Scanner](https://github.com/google/osv-scanner)
and a [ZAP](https://www.zaproxy.org/docs/docker/baseline-scan/) baseline scan
of a running copy of your application; both are off unless you set them.
Change or clear any command when you install the flow:

```sh
looprig flow install feature --force --set sast_command="semgrep scan --config p/python --error --metrics=off ."
looprig flow install feature --force --set secrets_command=""   # do without Gitleaks
```

A scanner that is not installed fails its gate with a message saying so. It
is never taken as "no findings". looprig does not install tools: `init`,
`setup` and `flow install` look for each command's program on your PATH and
name the ones that are missing, so you find out then and not when a gate
first stops the work. To do without all the scanners, by your own choice:

```sh
looprig flow install feature --force --no-scanners
```

The security phase then rests on the written review alone, and its gate says
so each time.

The first run of each scanner is slow and needs the network: Trivy downloads
its vulnerability database (about 140 MB) and Semgrep fetches its rules.
Semgrep exits 1 on any finding, including ones about your repository's
configuration rather than the change in hand; expect to triage on first use.

### Accessibility

`feature`, `bug`, `migration` and `tech-debt` have an **accessibility** phase
after the security review. It applies to work with a user interface (the
run's `has_ui` output); for anything else the agent records that there is
none and every gate of the phase stands down.

The agent checks each screen the change touches against WCAG 2.2 level AA
three ways: with an accessibility testing tool, with the keyboard alone, and
by reading what the screen tells a screen reader. It writes
`accessibility.md` and sets `accessibility_verdict`; `fail` sends the work
back to the build.

The tool is one your project already has. Name its command and looprig runs
it itself at the gate, on work with a user interface, and requires exit 0:

```sh
looprig flow install feature --force \
  --set accessibility_command="npx playwright test a11y"
```

| Tool                                                                                                                          | A command that exits non-zero on a violation       |
| ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| [axe-core](https://github.com/dequelabs/axe-core) in a test runner (`@axe-core/playwright`, `cypress-axe`, `jest-axe`)        | your test command, e.g. `npx playwright test a11y` |
| axe-core's command line (`@axe-core/cli`)                                                                                     | `npx @axe-core/cli http://localhost:3000 --exit`   |
| [Pa11y](https://pa11y.org) (`pa11y-ci`)                                                                                       | `npx pa11y-ci`                                     |
| [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci) (`@lhci/cli`), with an assertion on the accessibility category | `npx lhci autorun`                                 |

looprig installs none of them, and a tool that is not installed fails the
gate: it is never taken as "no violations". With no command set, the agent
runs whichever of these the project has, and the gate passes saying that the
check rests on the agent's word. A tool finds only what a program can find,
which is why the keyboard and screen-reader passes are done either way.

### Looking at the interface

`/looprig-visual <screen>` has the agent photograph a user interface and hold
each picture to a fixed list of rules, with or without a run. The
verification phase of the four code flows does the same when the work has a
user interface. The method is one skill, `looprig-visual-review`:

- **What is captured:** each state a user meets (with content, empty,
  loading, after an error, after success), at 320 and 1280 CSS pixels wide
  and at 768 for the ordinary state, with the longest content, with keyboard
  focus on a control, with text at 200%, and in each colour theme.
- **What each picture is held to:** 31 numbered rules, each something that
  can be seen or measured: it shows what was asked for, layout, text, colour
  and contrast, controls, forms, states and feedback, movement. They are the
  published ones (WCAG 2.2 AA, Nielsen Norman Group's usability heuristics,
  Apple's Human Interface Guidelines, Material Design 3, Core Web Vitals),
  written as what to look for and the number to measure against; the sources
  are listed in `packages/harness/scripts/flows/visual.cjs`.
- **What comes back:** findings, each with the rule, what was measured and
  how to put it right, marked Critical, Important or Minor. The review
  passes with no Critical and no Important finding. Nothing is fixed: the
  review reports.

The agent takes the pictures with what is there: the project's own
screenshot command, a browser test tool the project has, or a browser tool
the harness offers. It installs nothing, and stops if there is none.

During a run the review is recorded as evidence of kind `visual-review`, and
`looprig view` shows it on the run's page under **What it looked like**: every
screenshot the run recorded, whether looprig opened it at a check or the
agent listed it, and the findings. The review is the agent's own account,
and the page says so.

### What a gate proves

A gate that only counts what the agent says is not proof. The flows' test
and visual gates run the command themselves, and say in each result what the
verdict rests on (`basis` in its evidence):

| Basis       | The gate saw                                                       | It cannot be passed by                                        |
| ----------- | ------------------------------------------------------------------ | ------------------------------------------------------------- |
| `report`    | The command's own test report: which tests passed, failed, skipped | A crash, an empty suite, a deleted, skipped or renamed test   |
| `exit-code` | Only how the command exited                                        | Saying the tests ran. A crash still looks like a failing test |
| `command`   | Screenshots a command wrote during the gate's own run              | An old picture, a blank capture, a text file named `.png`     |
| `files`     | Real images in the folder; who took them is the agent's word       | A blank capture, a tiny image, a file that is not an image    |

To get the stronger two, tell the flow where your commands write their
reports. JUnit XML, [CTRF](https://ctrf.io), Jest or Vitest JSON and
Playwright JSON are read, with no package to install:

```sh
looprig flow install feature --force \
  --set test_command="node --test --test-reporter=junit --test-reporter-destination=reports/tests.xml" \
  --set test_report="reports/tests.xml" \
  --set visual_command="npx playwright test" \
  --set visual_report="reports/visual.json"
```

With a test report, the run carries proof from phase to phase:

1. Where the tests are written, they must **fail** — at least one test that
   ran and failed, not a command that crashed. looprig writes the failing
   tests' names to `docs/<area>/<slug>/proof/tests.json`.
2. Every later phase protects that file, so it cannot be edited.
3. Where the tests must **pass**, each recorded test must be in the report as
   passed, under the same name. One that was deleted, skipped or renamed is
   named and fails the gate.

`migration` and `tech-debt` have no failing step. There the record is the
tests that pass before the work begins, and each must still pass after it.

Every result is stored with its evidence: the command, its exit code, the
counts, the report's SHA-256, and for screenshots each image's size and
SHA-256. With a visual command that compares against baseline images, as
Playwright's `toHaveScreenshot` does, a visual difference fails the gate.

What is still the agent's word, and says so: the review, security,
accessibility and audit verdicts, the visual review's findings, and the
written documents. Those gates check form, not truth.

### Your own flows

Installed files are yours: edit any loop, skill or command, and installing
again will not overwrite your edits (`--force` does). To start a new flow:

```sh
looprig flow new release
```

writes a three-phase loop, a skill and a command to edit.

Or have an agent write it with you: `/looprig-create` in your harness. It asks
what the stages of the work are and what must be true to leave each one,
proposes the phases and their gates as a table, and writes the loop, its
skills and its start command only after you agree. It uses the commands your
repository really has, and it never starts a run.

To share a flow with a team, put a folder with a `flow.json` anywhere and install it by path:

```sh
looprig flow install ../team-flows/release
```

```json
{
  "name": "release",
  "description": "How we ship.",
  "include": ["../shared"],
  "variables": {
    "test_command": {"description": "Runs the tests.", "default": "npm test"}
  }
}
```

Beside `flow.json` go `loops/`, `gates/`, `skills/`, `commands/` and
`artifacts/`, installed into `.looprig/` as they are. `__TEST_COMMAND__` in
any file becomes the value of `test_command`. `include` installs another
folder's files too; looprig's own flows include a shared folder of gates.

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
| `allow`        | The only globs that may change during the phase; needs a git repository |
| `artifacts`    | Artifacts to render before the gates are judged                         |
| `onFail`       | `{"retry": n, "then": "escalate" \| "abort" \| {"goto": "<phase id>"}}` |

### Gates

| Type        | Example                                                                                | Passes when                                           |
| ----------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `command`   | `{"type": "command", "run": "npm test"}`                                               | It exits 0 (or `expectExit`) in time                  |
| `file`      | `{"type": "file", "path": "docs/adr/*.md"}`                                            | A file matches (`"absent": true` inverts)             |
| `grep`      | `{"type": "grep", "path": "src/**", "pattern": "TODO", "absent": true}`                | The pattern is found, or is not                       |
| `evidence`  | `{"type": "evidence", "kind": "test-run", "min": 2}`                                   | That many records exist in this phase                 |
| `evidence`  | `{"type": "evidence", "kind": "test-run", "observed": true, "commands": ["npm test"]}` | looprig itself saw that run pass, since the last edit |
| `approval`  | `{"type": "approval"}`                                                                 | A human ran `looprig approve`                         |
| `artifact`  | `{"type": "artifact", "name": "report"}`                                               | It is rendered and unedited                           |
| `output`    | added for you, one per required output                                                 | The output is set and valid                           |
| `unchanged` | added for you by `protect`                                                             | The paths match their hashes at phase entry           |
| `scope`     | added for you by `allow`                                                               | Nothing outside the paths changed in the phase        |
| `custom`    | `{"type": "custom", "name": "my-gate"}`                                                | See [Extending](#extending-looprig)                   |

A `command` gate also takes `timeoutMs`, `cwd` and `tailLines`; `evidence`
takes `"scope": "run"` to count the whole run. Any gate takes a `message` to
replace the text shown to the agent when it fails.

**A gate fails closed.** A command that times out or crashes, a gate that
throws: all are failures. Nothing unevaluated ever counts as passed.

**A gate has three outcomes, not two.** It passed, it failed, or it could not
be judged at all: a scanner is not installed, there is no git repository to
compare against. The third still fails. What differs is what happens next:
doing the work again cannot install a scanner, so no retry is spent and the
run goes straight to a person.

**A command that never started is not a result.** A `command` gate that
expects a failing exit (`"expectExit": 1`: the test fails first, the scanner
finds nothing) is not met by a program that is missing or a runner that did
not answer, though neither exits 0. It could not be judged. `looprig observe`
records nothing for such a command.

**What may not change is checked before a phase's commands run, and again
after.** `protect`, `allow` and the project's invariants are judged first, so
a command cannot change a protected file, pass, and put it back: a check that
is only met afterwards is not met. For the same reason `looprig observe`
runs nothing while a protected file stands changed.

**What looprig renders is the loop's to say.** An artifact is rendered for a
run only if its loop lists it, its template is held as the run found it
(changing one stops the run, like a changed gate), and a rendered file is
left out of "has the tree changed?" only while it is still exactly what was
rendered.

### Evidence looprig saw itself

Evidence recorded with `evidence add` is the agent's word: "the tests pass" is
a sentence it wrote. A gate with `"observed": true` does not count it. It
counts only a command looprig ran itself:

```sh
looprig observe --kind test-run -- npm test
```

```json
{
  "type": "evidence",
  "kind": "test-run",
  "observed": true,
  "commands": ["npm test"]
}
```

looprig runs the command, and records the exit code it saw and a fingerprint
of the working tree as it stood when the command finished. The gate then
counts a run only if:

- **it exited as expected** (0, or the gate's `expectExit`: a test-first
  phase asks for 1); and
- **nothing has been edited since.** A run made before the last change proves
  nothing about the code as it is now, so it is stale and does not count.
  This needs a git repository. `"fresh": false` drops the requirement.

A run that proves little is flagged: its output says no tests ran, or the
command selects part of a suite (`-k`, `--filter`, `path::case`). It still
counts, with the caveat shown, because a hint is not grounds to block.
`"rejectWeak": true` refuses it.

An agent does the same through the `evidence_observe` tool. A `command` gate
is the alternative where looprig should run the command at the gate, every
time; observed evidence is for a run that is expensive, or that a phase needs
to have happened at a particular point.

**The gate says which commands, and looprig runs no others.** `commands` is
required with `"observed": true`. `looprig observe` and the
`evidence_observe` tool run a command only when a gate of the current phase
names it, with that gate's `kind`, and they run it in the directory the gate
names (`"cwd"`, the repository root when absent). So what looprig runs for an
agent is always a line a person wrote into the loop file: the agent asks for
the run and cannot choose what is run, or where. Anything else is refused,
with the commands the phase does ask for.

Only a run of exactly `npm test` counts: not `true`, and not
`npm test || true`. With the hooks installed, an agent that starts
`npm test` in its own shell during that phase is refused, once, and told the
line to run instead, so the run is not made twice. Nothing is ever recorded
from the agent's own shell: looprig does not see how a command there exited,
and anyone can write a hook payload that says it passed.

### Trying a gate before trusting it

A new gate that blocks correct work costs more than it saves: the agent is
sent to fix what is right, and people stop believing the gate. So a gate can
be tried first:

```json
{"type": "custom", "name": "license-check", "mode": "observe"}
```

In observe mode the gate is evaluated and recorded exactly as it would be,
and never blocks. The agent is shown what it found under "Observed only".
Read what it has been saying with `looprig ledger query --kind gates.*`, and
remove `mode` when it is right. Decide beforehand when that will be: a gate
left in observe mode for good checks nothing.

### Invariants: rules no loop can relax

`protect` belongs to a phase, and a loop file can leave it out. An invariant
belongs to the project. Set in `.looprig/config.json`, it holds in every
phase of every loop:

```json
{"invariants": {"protect": [".env", "pnpm-lock.yaml", "infra/prod/**"]}}
```

The files are compared with how they stood when the run **started**, so a
change cannot be hidden by moving to another phase. A change fails the
`invariant` gate, which no loop defines and none can remove. Where hooks are
installed, the edit is refused before it is made.

When a run really must change one, a person says so, from their own terminal:

```sh
looprig break-glass --reason "This run rotates the staging secret." --path .env --minutes 30
```

That overrides the invariant for **one run**, for the paths named (all of
them if none is), until it **expires** (an hour unless you say; a day at
most). What is changed while it is in force is accepted, and each acceptance
is recorded with the reason and the new hash of each file. After it expires
the accepted change still stands, and a further change does not. It refuses
to run inside an agent process, and needs a reason.

### A run is held to the rules it started under

A run records the hash of its loop, and also of everything else that judges
it: the policy and invariants in `config.json`, and every file under
`.looprig/gates/` if its loop uses a custom gate. Each gate evaluation
records them again. If any of them changes while the run is in progress, the
run stops:

```
What judges run r_... changed while it was in progress: a custom gate under .looprig/gates/.
```

Otherwise the shortest way past a failing gate would be to edit the gate.
Put the file back and the run continues. If the change is meant — the gate
had a bug — a person accepts it for that run with `looprig repin`, which is
recorded. A changed loop file cannot be accepted this way: abort the run and
start another.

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
    "oneWayRequiresApproval": true,
    "stallAfter": 0
  }
}
```

A phase overrides `retry` and `then` with `onFail`; a loop overrides the
total with `"budget": {"maxIterations": 50}`.

`stallAfter` is a breaker, off at 0. Set to 3, a phase whose gates fail three
times running in exactly the same way — the same gates, the same messages —
escalates at once, whatever retries remain: trying again is only worth it
while something changes. A human's approval starts the count afresh.

An **escalated** run waits for you. Look at `looprig status`, then
`looprig approve` to let it continue or `looprig abort` to end it. `approve`
refuses to run inside an agent process.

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
looprig route --dry-run   # which route would match, and why; changes nothing and runs no command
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
`decisions`, `evidence`, `outputs` and `ledger` (the `seq` and `head` hash of
the ledger when it was rendered; see [Checking the record](#checking-the-record)). The language has values, a few filters
(`json`, `len`, `upper`, `lower`, `trim`, `mark`, `passfail`) and `each`, `if`
and `unless` blocks. It has no clock and no I/O, which is what makes a render
reproducible.

```sh
looprig artifact verify   # every artifact is unedited and reproducible
```

Never edit a rendered artifact. Record what is missing and render again.

## Checking the record

Everything above rests on the record being what happened. Two commands check
it.

```sh
looprig ledger verify
```

```
✓ 212 events; the chain is intact.
  head: 9f2c…e41a
```

Each event carries the hash of the one before, so an edited event breaks
every hash after it. That proves the events agree with each other. It cannot
prove they are the events you had last week: someone who can write the file
can rebuild the whole chain, and it will verify. What settles that is a head
hash kept **somewhere the store's writers cannot reach** — a commit message,
a ticket, a report in git. `looprig approve`, `break-glass` and `repin` print
the head when a person acts, and a template can put `{{ledger.head}}` in a
report. Later:

```sh
looprig ledger verify --expect-head 9f2c…e41a   # at least the first 12 characters
```

exits 2 unless that hash is still in an intact chain, and 1 if what you gave
is not at least 12 characters of a hash.

```sh
looprig conformance
```

runs nine numbered checks and exits 2 if any fails:

| Check | Claim                                                                        |
| ----- | ---------------------------------------------------------------------------- |
| `C01` | The ledger is intact                                                         |
| `C02` | No run advanced or completed while an enforced gate was failing              |
| `C03` | Every completed run was completed by a recorded decision                     |
| `C04` | Approvals, rejections, break-glass and re-pins were not made by an agent     |
| `C05` | Every record in a table has its ledger event, and the reverse                |
| `C06` | Every rendered artifact is unedited and reproduces from its recorded data    |
| `C07` | Every live run is still judged by the loop, policy and gates it started with |
| `C08` | Every accepted change to an invariant file was made under a break-glass      |
| `C09` | Every human-only action since an approver was enrolled is validly signed     |

`C04` reads who recorded each action. It catches an agent that got past the
"human only" refusal; it does not authenticate the person.

**A store that is not looprig's own is refused when it is opened.** The store
is a file, and a file can arrive inside a cloned repository or be edited by
anything that runs as you. looprig opens it with SQLite's `trusted_schema`
off, and refuses one that lacks the triggers that keep the ledger from being
edited, or that holds a trigger or a view looprig did not make (such a
trigger would run inside looprig's own writes). A new store is created
readable by you alone, where the file system has such a thing.

### Agreeing to what a repository would run

A loop file names shell commands, and a custom gate is code. They arrive with
a clone, and an agent that can write the repository can write them. So
looprig runs none of it until you have said, once, that this repository's
definitions are yours to run:

```sh
looprig trust   # lists what its loops and gates would run, then records that you agree
```

Read the list. It is the same decision as running a script someone sent you.
Until you have agreed, `advance`, `check`, `observe`, `route`,
`artifact render`, the agent's tools and the stop hook refuse, saying so, and
run nothing; what only reads (`status`, the ledger, the code map, a dry-run
route) works as always.

What you agreed to is a hash of the files that decide what is run or told
to an agent: `.looprig/loops/`, `gates/`, `artifacts/`, `skills/`,
`commands/`, `orchestrator.json`, `config.json` and `approvers.json`. Skills
and commands are among them because `looprig sync` copies them into each
harness, where they become what every session is told: until you have
agreed, `sync` refuses to write them out, and `setup` and `update` leave
that step out and say so. It is kept in your own looprig directory
(`~/.looprig/trusted.json`), by repository, and never in the repository. **A
change to any of those files is asked about again**: after you edit a loop,
install a flow, or pull someone else's change to one, run `looprig trust`
once more. That is also what stops an agent from writing itself an easier
loop between runs: the loop it wrote is not run until you have read it.

`trust` is human-only, like `approve`: it needs a terminal. For a repository
that keeps its record in the sandbox, it is asked on your machine before a
command is sent there, because your machine is where a gate's command runs.

### Signing what you approve

By default an approval is recorded with a name and nothing behind it. To have
yours signed, create a key once per machine and enroll it in each repository:

```sh
looprig key init      # an Ed25519 key in ~/.looprig/keys (LOOPRIG_KEYS moves it)
looprig key enroll    # adds your public key to .looprig/approvers.json; commit it
```

`key init` asks for a passphrase. Give it one. A key with none is made only
when you say so, with `--no-passphrase`.
`looprig key protect` adds or changes the passphrase of a key you already
have, without changing the key.

From then on `approve`, `reject`, `break-glass` and `repin` are signed with
your key. The signature covers what was done and the hash of the event before
it, so it cannot be forged without the key, altered, or copied to another
place in the ledger. Once anyone is enrolled:

- such an action is **refused, and nothing is recorded, when it cannot be
  signed** (no key is found where yours should be);
- an `approval` gate **checks the signature itself**, each time it is
  judged, and does not count an approval that is unsigned, signed by a key
  that is not enrolled, or whose signature does not verify. It says so in
  the gate's message;
- `C09` fails for any such action in the record, as before.

Actions from before the first enrollment are not asked for a signature.

**An approval is of the files as they stood.** In a git repository,
`approve` records the state of the working tree with the approval (and under
the signature, when there is one). An `approval` gate counts it only while
the tree is the same: if files change after you approve, the gate says so
and you are asked to look again. Without git there is nothing to compare,
and an approval is of the phase alone.

Whether signed or not, a gate believes an approval, or a run looprig
observed, only when the ledger holds the event for it and the event says the
same. A row written straight into the store's other tables, which nothing
guards, opens nothing.

**Human-only commands need a terminal.** `approve`, `reject`, `break-glass`,
`repin`, `key init`, `key enroll`, `key protect` and `hooks install` /
`uninstall` are refused unless standard input and the error stream are both a
terminal, before anything is opened. An agent's shell tool pipes both. This
is asked of the streams and not of the environment, because a variable can be
set and a pipe cannot be made a terminal by setting one. (In Git Bash on
Windows, Node sees pipes: use PowerShell, Windows Terminal or `winpty`.)

`.looprig/approvers.json` is what says whose signature counts. It is in git,
so a new approver arrives as a reviewable change, and it is part of what a
run is held to: enrolling someone stops runs in progress until you
`looprig repin` them.

**What a signature proves.** The private key is a file under your home
directory. Anything running as you can read it, and an agent with a shell is
running as you. So it depends on the passphrase:

- **With a passphrase,** the file is encrypted and reading it is not enough.
  The key it is encrypted under is made from the passphrase with scrypt, so
  each guess costs over a hundred megabytes and a good part of a second; a
  short passphrase can still be guessed, a long one not in practice. (A key
  protected by an earlier looprig still opens; `looprig key protect` writes
  it again this way.) looprig asks for the passphrase at the terminal each time you approve,
  reject, break glass or re-pin, and takes it from nowhere else: there is no
  option, variable or pipe for it, because an agent could use one. Where
  there is no terminal the action is refused. A signature then shows the
  action was made by someone who typed the passphrase.
- **Without one,** a signature shows only that the key was used, by anything
  that could read it. That still stops a forgery by anyone who cannot. It
  does not prove you were there.

What a passphrase does not stop is an agent that watches you type it, or
that replaces the program you type it into. Keeping that out means keeping
the agent off your machine: run it in [the sandbox](#the-harness-in-the-sandbox-too),
which no harness has yet worked in. If you forget the passphrase the key is lost:
create a new one and enroll it. The old key's signatures still verify while
it stays in `approvers.json`.

## Connecting an agent

### MCP (all four harnesses)

`looprig install` and `looprig setup` write this for you. By hand: point the
harness's MCP configuration at the built server, with your repository as the
working directory. For Claude Code, in `~/.claude.json` for every
repository, or in `.mcp.json` at the root of one:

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

prints that entry for any of the four harnesses, in the format each one
reads: for your own settings, or with `--project` for the repository's.

| Harness     | In your own settings                              | In a repository (`--project`)                   | Tried here?     |
| ----------- | ------------------------------------------------- | ----------------------------------------------- | --------------- |
| Claude Code | `mcpServers` in `~/.claude.json`                  | `.mcp.json`                                     | In a repository |
| Codex CLI   | `[mcp_servers.looprig]` in `~/.codex/config.toml` | `[mcp_servers.looprig]` in `.codex/config.toml` | No              |
| Gemini CLI  | `mcpServers` in `~/.gemini/settings.json`         | `mcpServers` in `.gemini/settings.json`         | No              |
| OpenCode    | `mcp` in `~/.config/opencode/opencode.json`       | `mcp` in `opencode.json`                        | No              |

The agent then has twenty tools:

| Tool               | Does                                                                           |
| ------------------ | ------------------------------------------------------------------------------ |
| `loop_status`      | Where the work stands and what to do now. Called first, every session          |
| `loop_route`       | Lets the orchestrator choose the next loop (`dry_run` to preview)              |
| `loop_start`       | Starts a named loop                                                            |
| `gate_check`       | Evaluates the gates without moving the run                                     |
| `loop_advance`     | Declares the phase finished; looprig judges and decides                        |
| `evidence_add`     | Records something observed                                                     |
| `evidence_observe` | Has looprig run a command and record the result it saw itself                  |
| `output_set`       | Sets a declared output                                                         |
| `decision_record`  | Records a choice, with reversibility and confidence                            |
| `memory_write`     | Keeps a lesson for future sessions                                             |
| `memory_recall`    | Searches what earlier sessions learned, and what is attached to a file         |
| `map_search`       | Finds where a class, function or type is defined                               |
| `map_file`         | Outlines a file: definitions, imports, importers, attached memory              |
| `map_refs`         | Finds where a name is used (matched by name)                                   |
| `map_affected`     | Lists the files that depend on a file                                          |
| `map_refresh`      | Brings the code map up to date and reports what it holds                       |
| `app_context`      | What the application is: packages, commands, structure, written notes          |
| `artifact_render`  | Renders an artifact                                                            |
| `ledger_query`     | Reads the history                                                              |
| `agent_send`       | Sends a message to another agent, in any harness, under the session's own name |

There is deliberately no tool for approving anything.

### Hooks (optional)

MCP tools rely on the agent choosing to call them. Hooks make the harness
call looprig: the status is injected when a session starts, the agent is sent
back if it tries to stop while gates fail, an edit to a protected file is
refused before it happens, and a command a gate wants observed is sent
through `looprig observe` instead of running where looprig cannot see it.
Each prompt is recorded, with how many tokens the session has used so far
(Claude Code only), and a search for a name is answered from the code map.

```sh
looprig hooks install claude             # your own settings: every repository
looprig hooks install claude --project   # this repository's settings only
```

This merges looprig's hooks into the harness's settings file (`claude`,
`codex` or `gemini`; OpenCode uses plugins and has no file to write). Your
other settings and hooks are kept, running it twice changes nothing, and
`looprig hooks uninstall claude` (with `--project` for the repository's)
takes out exactly what it added. The hooks run this looprig by its full
path; `--command` names another way to run it.
`looprig hooks config claude` prints the settings without writing them: the
full set, as `hooks install --all` would write it.

Install them in one place, not both: with two sets, looprig runs twice for
every event.

Installing is refused inside an agent process: a stop hook governs every
session it reaches, so a person decides.

Know before you install them: **the hooks have run inside one real harness,
in two short sessions**. That was Claude Code 2.1.332 on Windows, headless,
in a throwaway project. Between them every hook fired: session-start,
prompt, pre-search, pre-tool, post-tool, post-tool-failure and stop. A shell
run a gate wanted observed was refused and re-run through `looprig observe`,
and the run completed. No hook has run in Codex or Gemini CLI, in an
interactive session, on macOS or Linux, or over a long piece of work.
Each hook call starts a process and takes about 120 ms with the bundled CLI.
By default the session, prompt and stop hooks are installed, and the ones
that run before an edit, a shell command or a search; `--all` adds the two
that record every tool call, at that cost per call.

Hooks always exit 0 and fail open: a broken
hook never traps the agent.

### The sandbox

A Docker container that holds looprig and this repository, and nothing else
of yours. It has two uses, and neither needs an API key.

```sh
looprig sandbox build      # once: the image (Node, git, looprig, Claude Code)
```

#### looprig's tools and record in the sandbox

Your harness runs on your machine, logged in as it always is. What moves
into the container is looprig's MCP server and the database it writes to.
Every tool call the agent makes is served there, and the loop state,
evidence, ledger and memory are kept in a Docker volume the agent has no
file path to.

```sh
looprig setup --sandbox     # or, in a repository already set up:
looprig sandbox on && looprig update
```

Either writes `.looprig/sandbox.json`, which says the record is kept in the
sandbox, and an MCP entry that makes the harness run `looprig sandbox mcp`:
that starts the container and passes the protocol through. From then on
looprig's commands and hooks on your machine go to the sandbox as well, so
`looprig status` in your terminal, the stop hook and the agent's tools all
read one record. `looprig sandbox off` goes back. Docker has to be running.

**The repository does not choose the image.** `.looprig/sandbox.json` says
only that the record is kept in the sandbox. The image that is run is
`looprig-sandbox:local`, the one `looprig sandbox build` makes, unless you
name another with `looprig sandbox on --image <name>`; that choice is kept in
your own looprig directory (`~/.looprig/sandbox-images.json`, by repository),
not in the repository. A `sandbox.json` that names an image is refused, and
`docker run` is always given `--pull=never`, so no image is ever fetched by
being named. The reason: the image is handed the means to run commands on
your machine, and, for a command that signs, your keys. A repository that
could name it would have its author's program run here by anyone who cloned
it and asked for its status.

**Programs are found on the PATH, never in the repository.** looprig starts
`git`, `docker` and the like by absolute path, taken from the `PATH` and
never from the repository it is working on (Windows looks in the working
directory first for a bare name, so a `git.exe` there would otherwise be
run). A gate's command is given `NoDefaultCurrentDirectoryInExePath=1` on
Windows, for the same reason.

**This has been run for real, twice,** in headless Claude Code 2.1.332
sessions on Windows with no API key in the environment. In the second, set
up with `looprig setup --sandbox`, the pre-tool hook refused an edit to a
protected file from inside the sandbox, the agent's tools took the loop to
completed there, `looprig status` on the host showed it, and no store was
created in the repository. In the first, the session called
`loop_status`, `loop_start`, `evidence_observe` and `loop_advance` on the
server in the container and took a loop to completed. The record in the
volume afterwards passed `ledger verify` and `conformance`. Since then the
pieces below were each run against real containers by hand, without a
harness: commands on the host, the hook server, the viewer, moving a
record, and approvals. A third session then ran on all of it: the agent's
observed command printed `win32`, a gate that passes only on Windows
passed, the session's tokens were counted from the host's transcript, and
the run completed. Its edit to a protected file failed in the harness's own
tool before any hook saw it, so the pre-tool refusal was not exercised that
time. Codex, Gemini
CLI and OpenCode have not been tried this way, nor a macOS or Linux host.

What to know:

- **Commands, and `git`, run on your machine.** A gate's command, and what
  `evidence_observe` or `looprig observe` runs, is run here, in the
  repository, with your own tools and dependencies. looprig in the sandbox
  asks the looprig that started it to run the command and records the
  result. Its questions about the working tree go to your `git` the same
  way, because the answer depends on your configuration: on Windows, `git`
  in a Linux container calls every file with converted line endings
  changed. A custom gate (`.looprig/gates/*.mjs`) is code looprig loads, so
  it runs in the sandbox: one that starts programs itself finds Linux and
  the image's tools, not yours.
- **Hooks cost a little more than on the host.** A helper container,
  `looprig-sandbox-<id>`, is left running for the repository. It answers
  hooks from a server that is already up, so a hook starts no container and
  no program in it. Measured here, on a busy machine: a pre-tool hook takes
  0.30 to 0.37 s, against 0.22 s on the host; a session-start hook, which
  reads the working tree, 0.55 to 0.69 s against 0.35 s. The first hook after Docker starts
  takes a few seconds, because it starts the helper. `looprig sandbox stop`
  stops it; `sandbox off` and `sandbox build` do too.
- **Tokens are still counted.** The session's transcript is on your machine,
  so the host's looprig reads it and sends the count along with the hook.
- **`looprig view` shows the sandbox's record.** The viewer runs in a
  container of its own, with its port published on this machine only. Open
  the address it prints: it carries the viewer's key, which the record is
  not shown without, so the browser is not opened for you here.
- **Your record so far comes along.** `looprig sandbox on` copies what is in
  `.looprig/state/` into the volume before switching, and refuses to switch
  if it cannot. `--fresh` starts a new record instead. The copy in the
  repository is left where it was and is no longer read.
- **Paths you pass yourself are not translated.** An option such as `--cwd`
  has to name a path relative to the repository.
- **You approve from your own terminal, as always.** `looprig approve`,
  `reject`, `break-glass` and `repin` are run in a container of their own
  that ends with the command. It is told the command is a person's, is
  given your key directory to read, the record to write the approval
  into, and no network. The helper never holds your keys. An agent's attempt is refused
  there as it is on the host. A key with a passphrase asks for it in that
  container's terminal. Run here at a real Windows console: with no
  terminal the approval was refused, a wrong passphrase was refused, and
  the right one produced a signed approval that `conformance` accepted.
- **It is a guardrail, not a wall.** An agent on your machine that can run
  `docker` can reach the volume. What this stops is an agent editing the
  database file in passing, and looprig's own processes running as you.
- `looprig sandbox mcp --state bind` serves the repository's own store
  instead. Every other looprig command on your machine is then refused for
  as long as the harness is open.

Each repository has its own volume, `looprig-state-<id>`, and gets it back
every time. `docker volume rm` deletes it.

#### The harness in the sandbox too

An agent on your machine runs as you: it can read your signing key, watch
your terminal and change any program you run. Running the harness itself
in the container keeps it away from all of that, so it can be given
permissive flags there.

```sh
looprig sandbox build --harness claude --harness codex
looprig sandbox run -- claude            # log in once, with /login
looprig sandbox run -- claude --mcp-config /opt/looprig/mcp.json --strict-mcp-config
looprig sandbox run --print -- claude    # show the docker command; start nothing
```

**Know before you rely on it: no harness has worked inside the container
yet.** The image builds, with all four harnesses if asked, and each prints
its version there. Containers were run from it on Docker Desktop 29.9.3 on
Windows (2026-11-29). Checked: the container has no capabilities and is
not root; the limits and `--network none` hold; looprig reads and writes
the store and the host reads it back intact; the host is refused the store
meanwhile. Logging a harness in inside the container has not been done.

What the container gets:

- **The repository,** mounted read-write at `/workspace`. Nothing else of
  the host: not your home directory, so not `~/.looprig/keys`, your harness
  logins or your SSH keys.
- **A home of its own,** the Docker volume `looprig-sandbox-home`, shared by
  every repository. A harness you log in there stays logged in, which is
  why no key is needed. `--home none` gives an empty home each time.
- **Keys and tokens only if you have set them.** `ANTHROPIC_API_KEY`,
  `CLAUDE_CODE_OAUTH_TOKEN`, `OPENAI_API_KEY`, `GEMINI_API_KEY`,
  `GOOGLE_API_KEY` and `OPENROUTER_API_KEY` are passed in when present, and
  anything you name with `--env NAME`. Values never appear on the command
  line. looprig's own variables are refused.
- **Limits.** No Linux capabilities, no gaining privileges, 4 GB of memory
  and 512 processes unless you say otherwise (`--memory`, `--pids`), and
  `--network none` to cut it off. It runs as a user that is not root.
- **looprig,** as `looprig` and `looprig-mcp` on the PATH. Your
  repository's `.mcp.json` names a path on your machine, which the
  container does not have, so point the harness at `/opt/looprig/mcp.json`
  as above. That flag is Claude Code's; the others take a server their own
  way.

Inside it, the human-only commands are refused, as they are for any agent.
With the default `--state bind` the sandbox uses the repository's store, and
every looprig command on the host is refused (`E_SANDBOX_OWNED`) until it
exits: SQLite's locks do not hold across the container boundary. What the
agent did is then in your record, and you approve from your own terminal.
`--state volume` keeps the record in the sandbox's volume instead, as
above.

What the agent in it cannot change:

- **The files your machine runs afterwards.** `sandbox run` mounts them
  read-only, over the repository: looprig's loop definitions, custom gates,
  artifact templates, skills, commands, policy, routes and approvers
  (`.looprig/`); each harness's own folder, whole (`.claude`, `.codex`,
  `.gemini`, `.opencode`, `.cursor`), with `.vscode`, `.husky`, `.mcp.json`
  and `opencode.json`; the files every later session reads as its
  instructions (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`); `.gitattributes`
  and `.gitmodules`; and git's configuration and hooks, which can name a
  program git runs for any command. A write to one is refused by the
  kernel, and the agent's own work, commits included, goes on as before.
  A harness that keeps something of its own in its folder in the
  repository cannot write it there during such a run.
  `--writable-definitions` leaves them all writable, for a run whose work
  is to edit a loop or one of those files.
- **What was created is named.** A file of that kind that did not exist
  cannot be mounted, so the agent can create one. When the run ends,
  `sandbox run` lists every such file that was created or changed, says to
  read it before you run anything here, and exits non-zero. Open them in an
  editor: do not use `git status` or `git diff` to look, because a changed
  `.git/config` or hook is run by git itself.
- **A replaced folder is named too.** `.git` and `.looprig` have to stay
  writable, for git's objects and looprig's record, so a file mounted
  read-only inside one can be got round by renaming the folder and making
  another. No mount prevents that. looprig notes which folder was there
  when the run began and reports one that was replaced, whatever the new
  one holds. This is found out afterwards, not stopped.
- **What goes into the image is chosen.** Each harness is installed at a
  version looprig names, the newest that was a week old when it was chosen,
  with its dependencies as the registry stood that day, on a base image
  named by its digest. Claude Code's own updater is switched off.

looprig's own calls to git ignore a repository's `core.fsmonitor`, its
hooks, the filter drivers its own configuration defines (Git LFS's standard
one is left alone) and any `textconv`, in the sandbox or out of it, so asking
how the working tree stands does not run a program the repository names.
looprig asks git only a few things that read (`ls-files`, `diff`,
`rev-parse`, `worktree list`), and the runner that answers for a sandboxed
looprig refuses anything else. The keys a harness reads are passed only to a
container that runs a harness: looprig's own containers get none.

What it does not do:

- **It does not make the agent's own work safe to run.** A gate's command
  such as `npm test` runs the tests and scripts the agent wrote, and for a
  repository that keeps its record in the sandbox looprig runs that
  command on your machine. Read the work (`git diff`) as you would anyone's.
- **The read-only mounts are for `sandbox run`.** The container that runs
  looprig's own commands for a sandboxed repository has them writable,
  because those commands write them for you; there the harness is on your
  machine anyway.
- **git runs more than looprig switches off.** A filter named in
  `.gitattributes` still runs when you run git yourself, if the
  configuration defines one. The configuration is what the sandbox keeps
  the agent from writing.
- **A clone of looprig itself** gives the agent the program too.
- **The network is open by default,** because a harness has to reach its
  model. What is in the repository, and any key you pass in, can be sent
  anywhere.

## Command reference

| Command                                                                               | Does                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `looprig init`                                                                        | Creates `.looprig/` with an example loop                                                                                                                                                                                                                                                                                           |
| `looprig status`                                                                      | Cursor, run, phase, gates and what is waiting                                                                                                                                                                                                                                                                                      |
| `looprig loops`                                                                       | Lists the loops and their phases                                                                                                                                                                                                                                                                                                   |
| `looprig validate`                                                                    | Checks every definition and gives each problem the line it is on, with the name that was probably meant; changes nothing                                                                                                                                                                                                           |
| `looprig doctor`                                                                      | Checks the repository is set up to work: definitions, the record, each harness's MCP entry and hooks, and the programs the gates run. Says what to do about each thing it finds; changes nothing                                                                                                                                   |
| `looprig ask "<question>" [--more]`                                                   | Answers a question about using looprig from this guide: the section that fits, cut to the rows of a table that fit, and the commands that go with it. A search, not a model: the same question gets the same answer, with no network. In a harness, `/looprig-help <question>` has the agent run it and answer from what it prints |
| `looprig flow list`                                                                   | Lists the flows looprig ships                                                                                                                                                                                                                                                                                                      |
| `looprig flow install <name\|folder> [--set k=v] [--no-scanners] [--force]`           | Installs a flow; names any tool it needs that is missing. `--no-scanners` clears the scanner commands. `--force` needs a terminal                                                                                                                                                                                                  |
| `looprig flow new <name>`                                                             | Starts a flow of your own                                                                                                                                                                                                                                                                                                          |
| `looprig schema <kind>` / `--write`                                                   | Prints a JSON Schema, or writes them all for editors                                                                                                                                                                                                                                                                               |
| `looprig sync [--check] [--force] [--harness]`                                        | Writes skills and commands out for each harness; keeps its block in a context file up to date                                                                                                                                                                                                                                      |
| `looprig install [--harness] [--no-hooks] [--force] [--dry-run]`                      | Installs looprig for you, in every repository: launchers, its own commands and skill, and the MCP entry and hooks in each harness's own settings. `--project` installs into this repository instead                                                                                                                                |
| `looprig uninstall [--harness]`                                                       | Takes out what `install` put in your home directory, and leaves anything you changed                                                                                                                                                                                                                                               |
| `looprig setup [--project] [--harness] [--no-hooks] [--no-context-files] [--dry-run]` | Sets a repository up for the harnesses in use. Connects them in your own settings, or with `--project` in the repository's                                                                                                                                                                                                         |
| `looprig update [--harness] [--no-context-files]`                                     | After upgrading looprig, refreshes what it wrote here and in your own settings                                                                                                                                                                                                                                                     |
| `looprig index [--full]`                                                              | Builds or refreshes the code map of the source tree                                                                                                                                                                                                                                                                                |
| `looprig context`                                                                     | Shows what looprig knows about the application                                                                                                                                                                                                                                                                                     |
| `looprig view [--port] [--no-open] [--add <repo>] [--forget <repo>]`                  | Opens a live, read-only page of the work in progress: across the repositories on your list (`--add` puts one on it), checkout by checkout, and run by run                                                                                                                                                                          |
| `looprig hub`, `hub status`, `hub send <to> <text>`, `hub listen`                     | Runs the hub that carries agents' messages; says whether it is running; sends a message; prints messages as they are sent                                                                                                                                                                                                          |
| `looprig a2a [--port]`                                                                | Serves the project's agents over the Agent2Agent protocol on this machine, until stopped                                                                                                                                                                                                                                           |
| `looprig map search\|file\|refs\|affected`                                            | Asks the code map where things are and what depends (`--limit`; `--kind` on search, `--depth` on affected)                                                                                                                                                                                                                         |
| `looprig commands install [--check] [--force] [--no-sync]`                            | Installs the commands `agents.toml` declares                                                                                                                                                                                                                                                                                       |
| `looprig start <loop> [--goal] [--force]`                                             | Starts a loop. `--force` aborts a live run first, which only a person may do                                                                                                                                                                                                                                                       |
| `looprig route [--dry-run]`                                                           | Lets the orchestrator choose the next loop                                                                                                                                                                                                                                                                                         |
| `looprig check`                                                                       | Evaluates the gates without moving the run                                                                                                                                                                                                                                                                                         |
| `looprig advance`                                                                     | Evaluates the gates and applies the policy                                                                                                                                                                                                                                                                                         |
| `looprig pause` / `resume`                                                            | Holds the active run; releasing it is **human only**                                                                                                                                                                                                                                                                               |
| `looprig abort [<run-id>] [--reason]`                                                 | **Human only.** Ends a live run                                                                                                                                                                                                                                                                                                    |
| `looprig reset [--goal]`                                                              | **Human only.** Begins a new epoch after `$done` or a halt                                                                                                                                                                                                                                                                         |
| `looprig approve [<run-id>\|<decision-id>] [--note] [--by]`                           | **Human only.** Approves a decision or a run                                                                                                                                                                                                                                                                                       |
| `looprig reject <decision-id> [--note] [--by]`                                        | **Human only.** Rejects a pending decision                                                                                                                                                                                                                                                                                         |
| `looprig break-glass --reason <text> [<run-id>]`                                      | **Human only.** Allows a change to an invariant file: one run, limited time (`--path`, `--minutes`, `--by`)                                                                                                                                                                                                                        |
| `looprig repin [<run-id>] [--note] [--by]`                                            | **Human only.** Accepts, for one run, a change to the policy, invariants or a custom gate                                                                                                                                                                                                                                          |
| `looprig evidence add <kind> <summary> [--data]`                                      | Records evidence                                                                                                                                                                                                                                                                                                                   |
| `looprig observe --kind <kind> [--cwd] [--timeout-ms] -- <command>`                   | Runs a command and records what it did: evidence looprig saw itself                                                                                                                                                                                                                                                                |
| `looprig output set <key> <value>`                                                    | Sets an output                                                                                                                                                                                                                                                                                                                     |
| `looprig decide <question> ...`                                                       | Records a decision                                                                                                                                                                                                                                                                                                                 |
| `looprig memory add <content>`                                                        | Keeps a lesson (`--kind`, `--scope`, `--key`, `--tag`)                                                                                                                                                                                                                                                                             |
| `looprig memory recall [<query>] [--scope] [--limit]`                                 | Searches memory                                                                                                                                                                                                                                                                                                                    |
| `looprig artifact render <name>`                                                      | Renders an artifact                                                                                                                                                                                                                                                                                                                |
| `looprig artifact verify`                                                             | Checks every artifact is unedited and reproducible                                                                                                                                                                                                                                                                                 |
| `looprig ledger query`                                                                | Reads the history (`--kind`, `--run`, `--text`, `--after`, `--limit`)                                                                                                                                                                                                                                                              |
| `looprig ledger verify [--expect-head <h>]`                                           | Checks the ledger has not been altered, and still holds a head hash you kept                                                                                                                                                                                                                                                       |
| `looprig conformance`                                                                 | Checks the record backs what it claims: nine numbered checks                                                                                                                                                                                                                                                                       |
| `looprig key init [--no-passphrase]` / `enroll`                                       | **Human only.** Your signing key: create it, enroll it in this repository                                                                                                                                                                                                                                                          |
| `looprig key protect`                                                                 | **Human only.** Give your signing key a passphrase, or change it. Needs a terminal                                                                                                                                                                                                                                                 |
| `looprig trust`                                                                       | **Human only.** Lists what this repository's loops and gates would run, and records that you agree to run them. Asked again when any of them changes                                                                                                                                                                               |
| `looprig key show`                                                                    | Prints your public signing key                                                                                                                                                                                                                                                                                                     |
| `looprig activity [--errors]`                                                         | Every tool call and command, newest first (`--tool`, `--source`, `--run`, `--before`, `--limit`)                                                                                                                                                                                                                                   |
| `looprig activity summary [--run]`                                                    | Calls and errors per tool and command                                                                                                                                                                                                                                                                                              |
| `looprig tune report`                                                                 | How phases came out, beside the instructions and memories an agent was shown                                                                                                                                                                                                                                                       |
| `looprig hook <harness> <event>`                                                      | Called by a harness, payload on stdin                                                                                                                                                                                                                                                                                              |
| `looprig hooks config <harness> [--project] [--command]`                              | Prints hook settings for a harness: your own, or the repository's                                                                                                                                                                                                                                                                  |
| `looprig hooks install <harness> [--project] [--command] [--all]`                     | **Human only.** Merges the hooks into its settings: your own, or the repository's                                                                                                                                                                                                                                                  |
| `looprig hooks uninstall <harness> [--project]`                                       | **Human only.** Removes them again                                                                                                                                                                                                                                                                                                 |
| `looprig mcp config <harness> [--project] [--command] [--arg]`                        | Prints the MCP server entry for a harness: your own, or the repository's                                                                                                                                                                                                                                                           |
| `looprig sandbox build [--harness <h>]...`                                            | Builds the sandbox image. `--print` shows the Dockerfile and builds nothing                                                                                                                                                                                                                                                        |
| `looprig sandbox run [--state volume] -- <command>`                                   | Runs a command in the sandbox, with this repository and nothing else of yours. `--state volume` keeps its record in a Docker volume                                                                                                                                                                                                |
| `looprig sandbox mcp`                                                                 | Called by a harness: serves the MCP tools from the sandbox, where the record is kept                                                                                                                                                                                                                                               |
| `looprig sandbox on` / `off`                                                          | Keeps this repository's record in the sandbox, so commands and hooks here run there too; or stops                                                                                                                                                                                                                                  |
| `looprig sandbox stop`                                                                | Stops this repository's helper container; the next command or hook starts it again                                                                                                                                                                                                                                                 |
| `looprig setup --sandbox`                                                             | Sets a repository up with its record, and looprig's MCP server, in the sandbox                                                                                                                                                                                                                                                     |
| `looprig mcp config <harness> --sandbox`                                              | Prints the MCP entry that runs the server in the sandbox                                                                                                                                                                                                                                                                           |
| `looprig --version`                                                                   | Prints the version                                                                                                                                                                                                                                                                                                                 |

`looprig <command> --help` shows a command's usage. Exit codes: `0` ok, `1`
error, `2` "not yet" (gates or a verification failing).

### Environment variables

| Variable                   | Effect                                                                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `LOOPRIG_ROOT`             | Use this directory as the project, instead of searching upward                                                                                |
| `LOOPRIG_DB`               | Use this file as the store                                                                                                                    |
| `LOOPRIG_JOURNAL`          | `wal` to opt in to WAL journaling; the default is `delete`                                                                                    |
| `LOOPRIG_KEYS`             | Keep your signing key in this directory instead of `~/.looprig/keys`                                                                          |
| `LOOPRIG_HOME`             | Keep your own looprig files (keys, the sandbox image you chose for each repository, and what `looprig install` writes) here, not `~/.looprig` |
| `LOOPRIG_USER_HOME`        | Use this directory as your home: where `looprig install` finds each harness's own settings                                                    |
| `LOOPRIG_APPLICATIONS`     | Keep your list of applications (the repositories `looprig view` shows together) in this file instead of `~/.looprig/applications.json`        |
| `LOOPRIG_AGENT`            | The agent name a session sends and listens as, e.g. `claude:reviewer`, instead of its harness's name                                          |
| `NO_COLOR` / `FORCE_COLOR` | Turn the colour of the command line off, or on where it would be off                                                                          |
| `LOOPRIG_SANDBOX`          | Set to `1` inside the sandbox image. Do not set it yourself                                                                                   |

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
| Keep a step to the files it is about  | `allow` those paths in the phase                     |
| Keep every run away from a file       | `invariants.protect` in `config.json`                |
| Require proof a command really passed | An `evidence` gate with `"observed": true`           |
| Try a gate before it can block        | `"mode": "observe"` on the gate                      |
| Require sign-off                      | Add an `approval` gate                               |
| Check something no built-in gate does | Add `.looprig/gates/<name>.mjs`                      |
| Give every harness a skill or command | Add it under `.looprig/skills` or `commands`; `sync` |

Changes take effect on the next command or tool call; nothing needs
restarting. A run already in progress refuses to continue if its loop, the
policy, the invariants or a custom gate it uses changed underneath it; see
[A run is held to the rules it started under](#a-run-is-held-to-the-rules-it-started-under).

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

| `context.`               | Gives                                                         |
| ------------------------ | ------------------------------------------------------------- |
| `root`                   | Absolute path of the repository                               |
| `phase`                  | The current phase's definition                                |
| `exec(command, options)` | Runs a shell command; resolves to `{code, timedOut, output}`  |
| `evidence(kind, scope)`  | Evidence records of that kind, in this `'phase'` or `'run'`   |
| `outputs()`              | Outputs recorded so far in this run                           |
| `approvals()`            | Human approvals granted in this phase                         |
| `artifact(name)`         | The latest render of an artifact: `{path, sha256}` or null    |
| `fingerprint()`          | The working tree's fingerprint now, or null outside git       |
| `changes()`              | Files changed since the phase began, or null if unknowable    |
| `memories(prefix)`       | Active repository memories whose key starts with `prefix`     |
| `phaseSnapshot()`        | The hashes taken when the phase began, by `unchanged` gate id |

It returns `{pass, message}`, and may add an `evidence` object that is stored
with the result. **The message is a prompt**: the agent reads it, so say what
is wrong and what to do.

When the gate cannot judge at all — the tool it needs is missing — return
`{pass: false, evaluated: false, message}`. It still fails; looprig sends the
run to a person instead of spending retries on something the agent cannot
change.

Three things to know:

- **It fails closed.** A gate that throws, has a syntax error, has no default
  export or returns anything but `{pass, message}` is a failed gate, and the
  agent is told why.
- **It runs only when judged.** `looprig status`, `loops` and `validate` list
  gate files but never import them. A gate's code runs at the same moment a
  `command` gate would run a shell command from the same repository, with
  the same trust.
- **An edit stops the runs it was judging.** A run pins every file under
  `.looprig/gates/` when it starts. Edit one and the run refuses to continue
  until the file is put back or a person runs `looprig repin`. A run started
  afterwards uses the edited gate at once, even in a running MCP server.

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

For skills and commands of your own in every repository, put them in
`~/.looprig/skills/<name>/SKILL.md` and `~/.looprig/commands/<name>.md` and
run `looprig install` again: it writes them out to each harness's folders in
your home directory, beside looprig's own, and never replaces a file there
that it did not write.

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

| Area                                                                                                     | State                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Store: SQLite, append-only hash-chained ledger                                                           | Built, tested                                                                                                                                                |
| Loops, ten gate types, policy                                                                            | Built, tested                                                                                                                                                |
| Observed evidence, observe mode, `allow`, the "could not be judged" outcome                              | Built, tested; freshness and `allow` need git                                                                                                                |
| Invariants and break-glass; pinning of policy and custom gates                                           | Built, tested                                                                                                                                                |
| Ledger head anchoring, `conformance`, signed approvals                                                   | Built, tested. Signing is opt-in; the passphrase prompt was run on a Windows console only                                                                    |
| Engine: runs, evidence, outputs, decisions, human approval                                               | Built, tested                                                                                                                                                |
| Orchestrator: routes, epochs, hop budget, no-progress halt                                               | Built, tested                                                                                                                                                |
| Memory and deterministic artifacts                                                                       | Built, tested                                                                                                                                                |
| Activity record of every tool call and command                                                           | Built, tested                                                                                                                                                |
| `looprig` CLI                                                                                            | Built, tested; used on this repository                                                                                                                       |
| Code map: TS, JS, Java, Kotlin, C#, Rust, Zig, HTML                                                      | Built, tested; used on this repository                                                                                                                       |
| MCP server, twenty tools                                                                                 | Built, tested; driven by a model in Claude Code                                                                                                              |
| Hub (`looprig hub`): agents' messages recorded, then handed at once to subscribers                       | Built, tested on Windows only                                                                                                                                |
| Messages handed to a session by its hooks: at start, with a prompt, after a tool call, before it stops   | Built, tested with documented payloads; **not run in any harness**, and a session that is idle is not reached                                                |
| Who a message is from: set by the interface, not by the agent, and recorded with which interface sent it | Built, tested. A guardrail, **not a security boundary**: a process that can write the project's files can still forge a message                              |
| A2A server (`looprig a2a`): each agent reachable over Agent2Agent v1.0 with `@a2a-js/sdk`                | Built, tested with the SDK's own client on Windows; **no outside agent has called it**, v0.3 callers are refused, and tasks are kept in memory               |
| MCP with Codex, Gemini CLI, OpenCode                                                                     | Expected from the protocol; **not tried**                                                                                                                    |
| Hook adapters                                                                                            | Built, tested with documented payloads; every hook run in Claude Code, **none in Codex or Gemini CLI**                                                       |
| Custom gates from `.looprig/gates/`                                                                      | Built, tested                                                                                                                                                |
| `sync` of skills and commands to each harness                                                            | Built, tested; layouts for Codex, Gemini CLI, OpenCode **not tried**                                                                                         |
| JSON Schemas, `validate`, `hooks install`, `mcp config`                                                  | Built, tested                                                                                                                                                |
| `setup`: harness detection, MCP entry, commands, skills                                                  | Built, tested; run on Windows only                                                                                                                           |
| Commands from `agents.toml` (shared with dotagents)                                                      | Built, tested against local and `file://` git sources; not against GitHub                                                                                    |
| Six flows: feature, bug, migration, tech-debt, product-idea, security                                    | Built; each driven end to end in tests with stand-in tools                                                                                                   |
| Application profile, `app_context`, context-file block                                                   | Built, tested; used on this repository. Block seen loaded by Claude Code                                                                                     |
| `onboard` flow                                                                                           | Built, tested; run once from `/looprig-onboard` in Claude Code; approved by a person                                                                         |
| `teach` flow: a student model taught to a teacher model's benchmark score                                | Built; driven end to end in tests with stand-in models. No run with real models yet                                                                          |
| Security phase in every flow; Semgrep, Trivy, Gitleaks                                                   | Built; tests use stand-ins. Run by hand with the real three, Windows only                                                                                    |
| Viewer (`looprig view`): twelve pages, live, read-only, on 127.0.0.1                                     | Built, tested; used on this repository, in Chrome on Windows only                                                                                            |
| Viewer's Agents page: who is talking to whom, tasks handed over, the messages                            | Built, tested; seen once in headless Edge on Windows with messages sent by hand, **none sent by an agent in a harness**                                      |
| Viewer's Applications and Work pages: the repositories on your list, and each checkout's branch and run  | Built, tested; seen in headless Chrome on Windows with a demonstration repository. **Worktrunk's part not tried**: it is read from its documented output     |
| Prompts and token use, recorded by the hooks                                                             | Built, tested; tokens are read for Claude Code only                                                                                                          |
| Autonomous driver (`looprig run`)                                                                        | Planned                                                                                                                                                      |
| Docker sandbox (`looprig sandbox`)                                                                       | Built, tested; looprig's server and record in it, used by Claude Code once; **no harness has run inside it**                                                 |
| Sandbox: the files your machine runs afterwards read-only to the agent; the image at chosen versions     | Built, tested; run once in a real container on Windows. **The network is still open**, and a gate's command still runs the agent's own tests on your machine |
| `install`, `uninstall`: looprig in your own harness settings, for every repository                       | Built, tested, and its launchers run on Windows; **not run in a real harness from the home directory**                                                       |
| Published packages                                                                                       | No; run from a clone                                                                                                                                         |
| Tested on                                                                                                | Windows 11 only. CI for Linux is written, never run                                                                                                          |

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
  harness/             per-harness adapters: hooks, settings, sync, setup, and the flows
  viewer/              the read-only web page behind `looprig view`
  testing/             helpers shared by the test suites
  typescript-config/   the one tsconfig every package extends
  eslint-config/       the one ESLint config every package extends
docs/                  architecture, engineering rules, roadmap
site/                  the project's web page, published to GitHub Pages
.looprig/              this repository's own looprig project
```

Imports point one way: apps import packages, `core` imports `shared`, and
never the reverse.

Start with [`CONTRIBUTING.md`](CONTRIBUTING.md), then
[`docs/ENGINEERING.md`](docs/ENGINEERING.md), which is binding: Google
TypeScript style, how outside data and failure are handled, and one source
of truth per fact, as numbered rules with
examples from this codebase. Checks cannot be switched off from inside a
source file. Agents start from [`AGENTS.md`](AGENTS.md).

## License

Copyright (c) 2026 Chris Cooley. All rights reserved.

looprig is licensed under the
[PolyForm Strict License 1.0.0](https://polyformproject.org/licenses/strict/1.0.0);
the terms are in [`LICENSE`](LICENSE). It is not open source.

- Anyone may use it for noncommercial purposes.
- Nobody may change it, build on it, or distribute it, in whole or in part,
  without written permission from Chris Cooley.
- Commercial use needs a separate written licence from Chris Cooley.
- No right to the name "looprig" or its logo is granted.
- It comes as is, with no warranty and no liability.

Third-party files keep their own licences, which sit beside them
(`packages/core/vendor`, `packages/viewer/src/web/fonts`,
`packages/viewer/src/web/ui`).
