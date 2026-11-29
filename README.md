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
- [Flows](#flows): feature, bug, migration, tech-debt, product-idea, security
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
4. installs the hooks that enforce gates and answer searches from the code map
5. installs any commands `agents.toml` declares
6. writes skills and commands out in that harness's layout
7. builds the code map of your source tree, and from its manifests the
   application profile: packages, entry points, and the commands that build
   and test it
8. puts a short block into each harness's context file (`CLAUDE.md`,
   `AGENTS.md`, `GEMINI.md`) telling the agent to ask looprig where things
   stand and what the application is. Only what is between looprig's two
   markers is ever rewritten; the rest of the file is yours

| Option               | Does                                                              |
| -------------------- | ----------------------------------------------------------------- |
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

`setup` builds the derived part. For the judged part, run `/onboard` in
your harness (or `looprig start onboard`): the agent surveys the repository,
writes five notes as memory, and shows them to you to correct or approve.

Every status then opens with a few lines on the application, and
`app_context` (or `looprig context`) gives all of it. Every command looprig
ships calls `app_context` before it acts.

It is rebuilt whenever the code map is: `setup`, `update`, `index`, and
every map tool. When your packages or commands change after the notes were
written, looprig says the notes are out of date, and `/onboard` rewrites
them. It never rewrites them itself.

### After upgrading looprig

```sh
looprig update
```

brings a repository set up with an earlier looprig in line with this one. It
rewrites looprig's MCP entry and its own hooks (adding any that are new),
adds new files of the flows you have installed, writes skills and commands
out again, refreshes the code map and the application profile, and brings
its block in each context file up to date (`--no-context-files` leaves
those alone). It never replaces a file you changed:
where a flow's files differ from this version's, it says so and names the
command that takes the new version deliberately. It does not turn hooks on
where `setup --no-hooks` left them out.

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

## Flows

A flow is a ready-made way of working: a loop, the gates that judge each
phase, one skill per phase telling the agent exactly what to do, the commands
that start it, and a report template. looprig ships seven. `looprig init`
installs `feature` and `onboard`; install the others when you want them:

```sh
looprig flow list
looprig flow install bug --set test_command="pnpm test"
```

| Flow           | For                                                                  | Phases                                                                                                                                                                                           |
| -------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `feature`      | Building something new, from an idea                                 | idea → spec → investigate → research → impact → plan → architecture → plan audit → tests → build → run tests → code review → security → verify → audit → shipping approval                       |
| `bug`          | Fixing something broken                                              | report → reproduce (a failing test) → root cause → plan → fix → run tests → code review → security → verify → audit → shipping approval                                                          |
| `migration`    | Moving to another library, framework or version, behaviour unchanged | scope → investigate → research → impact → safety net → mutation testing → plan → plan audit → migrate → re-test and re-score → code review → security → parity check → audit → shipping approval |
| `tech-debt`    | Restructuring code, behaviour unchanged                              | the same as `migration`, with a refactor phase and a measured "done"                                                                                                                             |
| `product-idea` | Deciding whether an idea is worth building                           | idea → problem → market research → solution → first version → risks → security and privacy → brief → audit → go / no-go                                                                          |
| `security`     | Assessing a codebase by OWASP standards                              | scope and ASVS level → threat model → scans → manual OWASP Top 10 review → findings → remediation plan → regression tests → fix → re-scan → code review → audit → sign-off                       |
| `onboard`      | Recording what the application is, for every later session           | survey → write the five notes → a person confirms. Writes memory, no file                                                                                                                        |

Start one from the terminal, `looprig start bug --goal "<what is wrong>"`, or
from your harness after `looprig sync`: `/feature <idea>`, `/bug`, `/migrate`,
`/tech-debt`, `/product-idea`, `/security`, `/onboard`. `/loop-next`,
`/loop-status` and `/loop-audit` work with any of them, and `/loop-create`
helps you write a loop of your own. Every one of these
commands asks looprig what the application is (`app_context`) before it acts.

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

What is still the agent's word, and says so: the review, security and audit
verdicts, and the written documents. Those gates check form, not truth.

### Your own flows

Installed files are yours: edit any loop, skill or command, and installing
again will not overwrite your edits (`--force` does). To start a new flow:

```sh
looprig flow new release
```

writes a three-phase loop, a skill and a command to edit.

Or have an agent write it with you: `/loop-create` in your harness. It asks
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

| Type        | Example                                                                 | Passes when                                           |
| ----------- | ----------------------------------------------------------------------- | ----------------------------------------------------- |
| `command`   | `{"type": "command", "run": "npm test"}`                                | It exits 0 (or `expectExit`) in time                  |
| `file`      | `{"type": "file", "path": "docs/adr/*.md"}`                             | A file matches (`"absent": true` inverts)             |
| `grep`      | `{"type": "grep", "path": "src/**", "pattern": "TODO", "absent": true}` | The pattern is found, or is not                       |
| `evidence`  | `{"type": "evidence", "kind": "test-run", "min": 2}`                    | That many records exist in this phase                 |
| `evidence`  | `{"type": "evidence", "kind": "test-run", "observed": true}`            | looprig itself saw that run pass, since the last edit |
| `approval`  | `{"type": "approval"}`                                                  | A human ran `looprig approve`                         |
| `artifact`  | `{"type": "artifact", "name": "report"}`                                | It is rendered and unedited                           |
| `output`    | added for you, one per required output                                  | The output is set and valid                           |
| `unchanged` | added for you by `protect`                                              | The paths match their hashes at phase entry           |
| `scope`     | added for you by `allow`                                                | Nothing outside the paths changed in the phase        |
| `custom`    | `{"type": "custom", "name": "my-gate"}`                                 | See [Extending](#extending-looprig)                   |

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

### Evidence looprig saw itself

Evidence recorded with `evidence add` is the agent's word: "the tests pass" is
a sentence it wrote. A gate with `"observed": true` does not count it. It
counts only a command looprig ran itself:

```sh
looprig observe --kind test-run -- npm test
```

```json
{"type": "evidence", "kind": "test-run", "observed": true}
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

**Say which command.** Without more, any observed command of the kind counts,
and `looprig observe --kind test-run -- true` exits 0. Name the run the gate
is asking for:

```json
{
  "type": "evidence",
  "kind": "test-run",
  "observed": true,
  "commands": ["npm test"]
}
```

Now only a run of exactly `npm test` counts: not `true`, and not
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
looprig ledger verify --expect-head 9f2c…e41a   # the first 12 characters are enough
```

exits 2 unless that hash is still in an intact chain.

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

| `C09` | Every human-only action since an approver was enrolled is validly signed |

`C04` reads who recorded each action. It catches an agent that got past the
"human only" refusal; it does not authenticate the person.

### Signing what you approve

By default an approval is recorded with a name and nothing behind it. To have
yours signed, create a key once per machine and enroll it in each repository:

```sh
looprig key init      # an Ed25519 key in ~/.looprig/keys (LOOPRIG_KEYS moves it)
looprig key enroll    # adds your public key to .looprig/approvers.json; commit it
```

`key init` asks for a passphrase when you run it in a terminal. Give it one.
`looprig key protect` adds or changes the passphrase of a key you already
have, without changing the key.

From then on `approve`, `reject`, `break-glass` and `repin` are signed with
your key. The signature covers what was done and the hash of the event before
it, so it cannot be forged without the key, altered, or copied to another
place in the ledger. `C09` then fails for any such action that is unsigned,
signed by a key that is not enrolled, or whose signature does not verify.
Actions from before the first enrollment are not asked for one.

`.looprig/approvers.json` is what says whose signature counts. It is in git,
so a new approver arrives as a reviewable change, and it is part of what a
run is held to: enrolling someone stops runs in progress until you
`looprig repin` them.

**What a signature proves.** The private key is a file under your home
directory. Anything running as you can read it, and an agent with a shell is
running as you. So it depends on the passphrase:

- **With a passphrase,** the file is encrypted and reading it is not enough.
  looprig asks for the passphrase at the terminal each time you approve,
  reject, break glass or re-pin, and takes it from nowhere else: there is no
  option, variable or pipe for it, because an agent could use one. Where
  there is no terminal the action is refused. A signature then shows the
  action was made by someone who typed the passphrase.
- **Without one,** a signature shows only that the key was used, by anything
  that could read it. That still stops a forgery by anyone who cannot. It
  does not prove you were there.

What a passphrase does not stop is an agent that watches you type it, or
that replaces the program you type it into. Keeping that out needs the
sandbox, which is not built. If you forget the passphrase the key is lost:
create a new one and enroll it. The old key's signatures still verify while
it stays in `approvers.json`.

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

The agent then has nineteen tools:

| Tool               | Does                                                                   |
| ------------------ | ---------------------------------------------------------------------- |
| `loop_status`      | Where the work stands and what to do now. Called first, every session  |
| `loop_route`       | Lets the orchestrator choose the next loop (`dry_run` to preview)      |
| `loop_start`       | Starts a named loop                                                    |
| `gate_check`       | Evaluates the gates without moving the run                             |
| `loop_advance`     | Declares the phase finished; looprig judges and decides                |
| `evidence_add`     | Records something observed                                             |
| `evidence_observe` | Has looprig run a command and record the result it saw itself          |
| `output_set`       | Sets a declared output                                                 |
| `decision_record`  | Records a choice, with reversibility and confidence                    |
| `memory_write`     | Keeps a lesson for future sessions                                     |
| `memory_recall`    | Searches what earlier sessions learned, and what is attached to a file |
| `map_search`       | Finds where a class, function or type is defined                       |
| `map_file`         | Outlines a file: definitions, imports, importers, attached memory      |
| `map_refs`         | Finds where a name is used (matched by name)                           |
| `map_affected`     | Lists the files that depend on a file                                  |
| `map_refresh`      | Brings the code map up to date and reports what it holds               |
| `app_context`      | What the application is: packages, commands, structure, written notes  |
| `artifact_render`  | Renders an artifact                                                    |
| `ledger_query`     | Reads the history                                                      |

There is deliberately no tool for approving anything.

### Hooks (optional)

MCP tools rely on the agent choosing to call them. Hooks make the harness
call looprig: the status is injected when a session starts, the agent is sent
back if it tries to stop while gates fail, an edit to a protected file is
refused before it happens, and a command a gate wants observed is sent
through `looprig observe` instead of running where looprig cannot see it.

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

| Command                                      | Does                                                                                                  |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `looprig init`                               | Creates `.looprig/` with an example loop                                                              |
| `looprig status`                             | Cursor, run, phase, gates and what is waiting                                                         |
| `looprig loops`                              | Lists the loops and their phases                                                                      |
| `looprig validate`                           | Checks every definition; changes nothing                                                              |
| `looprig flow list`                          | Lists the flows looprig ships                                                                         |
| `looprig flow install <name> [--set k=v]`    | Installs a flow; names any tool it needs that is missing. `--no-scanners` clears the scanner commands |
| `looprig flow new <name>`                    | Starts a flow of your own                                                                             |
| `looprig schema <kind>` / `--write`          | Prints a JSON Schema, or writes them all for editors                                                  |
| `looprig sync [--check] [--force]`           | Writes skills and commands out for each harness; keeps its block in a context file up to date         |
| `looprig setup [--harness] [--no-hooks]`     | Sets a repository up for the harnesses in use                                                         |
| `looprig update [--harness]`                 | After upgrading looprig, refreshes what it wrote here                                                 |
| `looprig index [--full]`                     | Builds or refreshes the code map of the source tree                                                   |
| `looprig context`                            | Shows what looprig knows about the application                                                        |
| `looprig view [--port] [--no-open]`          | Opens a live, read-only page of every workflow                                                        |
| `looprig map search\|file\|refs\|affected`   | Asks the code map where things are and what depends                                                   |
| `looprig commands install [--check]`         | Installs the commands `agents.toml` declares                                                          |
| `looprig start <loop> [--goal] [--force]`    | Starts a loop. `--force` aborts a live run first                                                      |
| `looprig route [--dry-run]`                  | Lets the orchestrator choose the next loop                                                            |
| `looprig check`                              | Evaluates the gates without moving the run                                                            |
| `looprig advance`                            | Evaluates the gates and applies the policy                                                            |
| `looprig pause` / `resume`                   | Holds and releases the active run                                                                     |
| `looprig abort [<run-id>] [--reason]`        | Ends a live run                                                                                       |
| `looprig reset [--goal]`                     | Begins a new epoch after `$done` or a halt                                                            |
| `looprig approve [<run-id>\|<decision-id>]`  | **Human only.** Approves a decision or a run                                                          |
| `looprig reject <decision-id>`               | **Human only.** Rejects a pending decision                                                            |
| `looprig break-glass --reason <text>`        | **Human only.** Allows a change to an invariant file: one run, limited time (`--path`, `--minutes`)   |
| `looprig repin [<run-id>]`                   | **Human only.** Accepts, for one run, a change to the policy, invariants or a custom gate             |
| `looprig evidence add <kind> <summary>`      | Records evidence                                                                                      |
| `looprig observe --kind <kind> -- <command>` | Runs a command and records what it did: evidence looprig saw itself                                   |
| `looprig output set <key> <value>`           | Sets an output                                                                                        |
| `looprig decide <question> ...`              | Records a decision                                                                                    |
| `looprig memory add <content>`               | Keeps a lesson (`--kind`, `--scope`, `--key`, `--tag`)                                                |
| `looprig memory recall [<query>]`            | Searches memory                                                                                       |
| `looprig artifact render <name>`             | Renders an artifact                                                                                   |
| `looprig artifact verify`                    | Checks every artifact is unedited and reproducible                                                    |
| `looprig ledger query`                       | Reads the history (`--kind`, `--run`, `--text`)                                                       |
| `looprig ledger verify [--expect-head <h>]`  | Checks the ledger has not been altered, and still holds a head hash you kept                          |
| `looprig conformance`                        | Checks the record backs what it claims: nine numbered checks                                          |
| `looprig key init` / `show` / `enroll`       | **Human only.** Your signing key: create it, print its public half, enroll it in this repository      |
| `looprig key protect`                        | **Human only.** Give your signing key a passphrase, or change it. Needs a terminal                    |
| `looprig activity [--errors]`                | Every tool call and command, newest first                                                             |
| `looprig activity summary`                   | Calls and errors per tool                                                                             |
| `looprig hook <harness> <event>`             | Called by a harness, payload on stdin                                                                 |
| `looprig hooks config <harness>`             | Prints hook settings for a harness                                                                    |
| `looprig hooks install <harness> [--all]`    | **Human only.** Merges the hooks into its settings                                                    |
| `looprig hooks uninstall <harness>`          | **Human only.** Removes them again                                                                    |
| `looprig mcp config <harness>`               | Prints the MCP server entry for a harness                                                             |
| `looprig --version`                          | Prints the version                                                                                    |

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

| `context.`               | Gives                                                        |
| ------------------------ | ------------------------------------------------------------ |
| `root`                   | Absolute path of the repository                              |
| `phase`                  | The current phase's definition                               |
| `exec(command, options)` | Runs a shell command; resolves to `{code, timedOut, output}` |
| `evidence(kind, scope)`  | Evidence records of that kind, in this `'phase'` or `'run'`  |
| `outputs()`              | Outputs recorded so far in this run                          |
| `approvals()`            | Human approvals granted in this phase                        |
| `artifact(name)`         | The latest render of an artifact: `{path, sha256}` or null   |
| `fingerprint()`          | The working tree's fingerprint now, or null outside git      |
| `changes()`              | Files changed since the phase began, or null if unknowable   |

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

| Area                                                                        | State                                                                                        |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Store: SQLite, append-only hash-chained ledger                              | Built, tested                                                                                |
| Loops, ten gate types, policy                                               | Built, tested                                                                                |
| Observed evidence, observe mode, `allow`, the "could not be judged" outcome | Built, tested; freshness and `allow` need git                                                |
| Invariants and break-glass; pinning of policy and custom gates              | Built, tested                                                                                |
| Ledger head anchoring, `conformance`, signed approvals                      | Built, tested. Signing is opt-in; the passphrase prompt has not been used at a real terminal |
| Engine: runs, evidence, outputs, decisions, human approval                  | Built, tested                                                                                |
| Orchestrator: routes, epochs, hop budget, no-progress halt                  | Built, tested                                                                                |
| Memory and deterministic artifacts                                          | Built, tested                                                                                |
| Activity record of every tool call and command                              | Built, tested                                                                                |
| `looprig` CLI                                                               | Built, tested; used on this repository                                                       |
| Code map: TS, JS, Java, Kotlin, C#, Rust, Zig, HTML                         | Built, tested; used on this repository                                                       |
| MCP server, nineteen tools                                                  | Built, tested; driven by a model in Claude Code                                              |
| MCP with Codex, Gemini CLI, OpenCode                                        | Expected from the protocol; **not tried**                                                    |
| Hook adapters                                                               | Built, tested with documented payloads; **never run in a real harness**                      |
| Custom gates from `.looprig/gates/`                                         | Built, tested                                                                                |
| `sync` of skills and commands to each harness                               | Built, tested; layouts for Codex, Gemini CLI, OpenCode **not tried**                         |
| JSON Schemas, `validate`, `hooks install`, `mcp config`                     | Built, tested                                                                                |
| `setup`: harness detection, MCP entry, commands, skills                     | Built, tested; run on Windows only                                                           |
| Commands from `agents.toml` (shared with dotagents)                         | Built, tested against local and `file://` git sources; not against GitHub                    |
| Six flows: feature, bug, migration, tech-debt, product-idea, security       | Built; each driven end to end in tests with stand-in tools                                   |
| Application profile, `app_context`, context-file block                      | Built, tested; used on this repository. Block seen loaded by Claude Code                     |
| `onboard` flow                                                              | Built, tested; followed once by a model through the CLI. **Not run from a harness**          |
| Security phase in every flow; Semgrep, Trivy, Gitleaks                      | Built; tests use stand-ins. Run by hand with the real three, Windows only                    |
| Autonomous driver (`looprig run`)                                           | Planned                                                                                      |
| Docker sandbox                                                              | Planned                                                                                      |
| Published packages                                                          | No; run from a clone                                                                         |
| Tested on                                                                   | Windows 11 only. CI for Linux is written, never run                                          |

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
site/                  the project's web page, published to GitHub Pages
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
