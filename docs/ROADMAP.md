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
| `tsconfig.json` was copied byte-for-byte between packages.                            | **Fixed.** `packages/typescript-config` holds the options once. A package's `tsconfig.json` is a single `extends`, plus what that package alone needs.                                               |
| ESLint config lived only at the root, with one package's exceptions in a global file. | **Fixed.** `packages/eslint-config` holds the rules; each package has its own `eslint.config.js`, and its exceptions live with it. Rules and exception scoping were re-observed failing on fixtures. |
| `turbo.json` listed a `templates/**` build input that does not exist.                 | **Fixed.** Hand-written `inputs` removed; Turborepo's defaults hash every file in the package, which is correct. A change to a config package was confirmed to invalidate dependants' caches.        |
| `core` consumes `shared` through built `dist/`.                                       | **Decided: keep built outputs.** It is what gets published and what `^build` already orders. A `dev` task (`pnpm dev`) runs the compilers in watch mode.                                             |
| One flat `packages/` directory.                                                       | **Fixed in the workspace definition.** `apps/*` is registered for things that run. It now holds `apps/cli` and `apps/mcp`.                                                                           |
| `scripts` blocks are near-identical across packages.                                  | **Left as is.** Turborepo runs a task only where a package defines the script, so each package must name its own. The scripts carry no knowledge beyond the tool name.                               |
| No CI.                                                                                | **Written, never run.** `.github/workflows/ci.yml` runs `pnpm verify` on Windows and Linux. There is no remote to run it on yet.                                                                     |
| Not a git repository.                                                                 | **Done.** A git repository on `main`; there is no remote yet.                                                                                                                                        |

## 2. Port the engine

Order and rationale are in `ARCHITECTURE.md` §11: loops and gates → policy →
engine and cursor → orchestrator → memory and artifacts → MCP server → hook
adapters → CLI → `sync` → sandbox.

Libraries go in `packages/`; the CLI and the MCP server go in `apps/`.

Done so far: loops, gates, policy, engine and cursor, orchestrator, memory,
artifacts, project loading, the MCP server, the CLI, the code map, the
application profile, the activity record, signed approvals, the flows,
`setup` and `update`, and the live viewer (`looprig view`). A model has driven a
loop through the MCP tools in a real harness (Claude Code, on this
repository's own `change` loop). Custom gates load from `.looprig/gates/`,
`sync` writes skills and commands out per harness, and `hooks install`
merges the hooks into a harness's settings. The CLI is bundled into one
file, which took a hook call from about 510 ms to about 120 ms. Remaining,
in order: run the hooks, and the synced skills and commands, in Codex, Gemini
CLI and OpenCode → a harness working inside the sandbox → autonomous driver.

Known rough edges:

- A run in the agent's own shell is never recorded as observed, and will
  not be: a hook payload carries no exit code, and anyone can write one.
  Instead, for a gate that names its `commands`, the pre-tool hook refuses
  the run and gives the `looprig observe` line to use. That routing has
  run in Claude Code twice and in no other harness. The shell-tool names and the shape of a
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
  agent kept in the sandbox, or a key held by a hardware token. A key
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
- `install` and `setup` write this checkout's full path into harness
  settings and into the launchers in `~/.looprig/bin`, because nothing is
  published. Once it is, those should name `looprig`.
- `looprig install` connects each harness in the person's own settings, for
  every repository. Those settings are covered by tests only: run each
  harness with them, Claude Code first, and mark the shapes `verified`.
  Two things to look at when that is done: Claude Code rewrites
  `~/.claude.json` while it runs, so an install during a session may be
  overwritten; and OpenCode's settings are assumed to be under
  `~/.config/opencode` on every platform.

- The MCP server is bundled for the sandbox image only
  (`apps/cli/dist/looprig-mcp.js`). On the host it still runs unbundled; it
  starts once per session, so its startup matters far less than a hook's.
- Every hook has run inside Claude Code 2.1.332 on Windows, in two headless
  sessions in throwaway projects (2026-11-28 and 2026-11-29). No hook has
  run in an interactive session, on macOS or Linux, or in Codex or Gemini
  CLI, and the layouts `sync` writes for Codex, Gemini CLI and OpenCode
  follow documentation only.
- The message that sends an agent to `looprig observe` names looprig the way
  the repository's own settings file runs its hooks. Hooks installed in the
  user's settings instead are not looked at, and the message then says
  `looprig`; where that is not on the agent's PATH, the agent has to work
  out the command or use the `evidence_observe` tool.
- The sandbox (`looprig sandbox build`, `looprig sandbox run`) was built and
  run once, on Docker Desktop on Windows (2026-11-29; `ARCHITECTURE.md` §9
  lists what was checked). No harness has worked inside it: Claude Code
  starts there but was not logged in, and Codex, Gemini CLI and OpenCode
  were only asked for their versions. Not run: a macOS or Linux host, where
  file ownership is the open question. No test starts a container, so CI
  does not cover it.
- `sandbox run` mounts the files the host runs afterwards read-only: loop
  definitions, custom gates, each harness's folder whole, the context files,
  git's configuration and hooks (`ARCHITECTURE.md` §9). Still open: the
  helper container has them writable, one that did not exist can be created
  (it is named when the run ends), and nothing asks a person to accept a
  change between runs. Its network is all or nothing.
- **`.git` and `.looprig` are writable in `sandbox run`, so what is mounted
  read-only inside them can be got round** by renaming the folder and making
  another (`mv .git .g && cp -a .g .git`). This is found out when the run
  ends and not prevented. Preventing it means the agent works on a copy of
  the repository, in a volume, and its work comes back as a branch the host
  fetches from a bundle: nothing of the agent's is then in the tree the
  host runs. Not built: it needs a harness working in the container to be
  tried, which has not happened yet.
- A sandbox with `--state volume` keeps its record where the host never
  opens it. That record cannot be approved, and nothing brings it into the
  repository's store.
- `looprig sandbox mcp` puts looprig's MCP server and its record in the
  sandbox while the harness stays on the host, with no API key. One headless
  Claude Code session has used it, and a second one with the host's
  commands and hooks sent to the sandbox as well (`looprig setup --sandbox`).
  Commands and hooks run in a helper container that is left running, a
  person's approvals in a container of their own with the key mounted
  read-only, and gate commands and `git` on the host through a runner.
  Open: a session-start hook still takes about 0.55 s against 0.35 s on the
  host; a custom
  gate that starts programs itself runs them in the container; the runner
  cannot be reached on a Linux engine without Docker Desktop; an agent on
  the host that runs `docker` can still reach the volume; and the one harness
  session run since the runner and the hook server were added did not
  exercise the pre-tool refusal.
  Codex, Gemini CLI and OpenCode are not installed on the machine this was
  written on, so only Claude Code has been tried.
- OpenCode gets no hooks: it loads plugins, and looprig does not generate one.
- `setup` and `update` keep a block in each harness's context file
  (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`), and `sync` keeps a block that
  is there in line with the recorded commands (`sync --check` reports one
  that is not). Claude Code has been seen to load the block, on this
  repository; the other three harnesses have not.
- `/looprig-onboard` and `/looprig-create` have each been run from their slash
  commands in Claude Code, headless, with the MCP tools: `/looprig-onboard` on this
  repository, where a person then approved its notes and the run completed,
  and `/looprig-create` on a copy of it,
  over three turns, with the person's answers typed in by the agent that
  was testing it. Before that, each was followed once through the CLI by a
  model that had not seen the repository, and what those found unclear was
  fixed. Neither has been used by a person in an interactive session, and
  neither has been run in Codex, Gemini CLI or OpenCode.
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

Built, with a broader scope than first written: eight flows ship in
`packages/harness/flows/` (feature, bug, migration, tech-debt,
product-idea, security, onboard, teach), installed with `looprig flow install`, and
`feature` and `onboard` are installed by `looprig init`. Each is driven from its first
phase to human approval in `packages/harness/src/flows.test.ts` (`teach` in
`flows_teach.test.ts`, with shell commands standing in for its teacher,
student and judge models; no teach run has been made with real models), with
stand-in commands for the tests and scanners. The shipped `security-scan`
gate has been run by hand with the real Semgrep 1.187, Trivy 0.76 and
Gitleaks 8.30 on Windows: clean and failing cases, and a scanner missing
from the PATH. The `tests-run` gate has been run the same way with Node's
own test runner and its JUnit report, and the `visual-check` gate with
Playwright 1.65 and Chromium: a missing baseline and a changed colour both
failed it, an unchanged page passed, and a picture placed by hand was not
counted. A model has taken the `bug` flow from report to shipping approval
through the CLI, with those gates and scanners. These are manual checks, not
tests in the suite; a CI job that installs the scanners and a browser is not
written.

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

## 4. Tuning what an agent is shown — step 1 built

Requested: research how teams tune prompts and loops, then propose how
looprig should tune its own context and prompts.

**What the research found** (November 2026):

- Teams treat harness text as code with tests: collect traces, turn the
  failures into frozen cases, change one thing, re-run against a baseline,
  keep the change only if the score moves. The optimizer may edit harness
  files and never the application.
- Offline prompt search (GEPA) mutates a prompt from a model's reading of
  failing traces and keeps several candidates, not one winner. Online
  context curation (ACE) edits a playbook one item at a time and never
  rewrites it whole, because rewrites drift toward short, generic text.
- Measured results argue for caution. Generated context files did not raise
  resolve rates and raised cost by over 20% (arXiv 2602.11988): agents follow
  the file literally, so each instruction costs steps. Guidance tuned for one
  model did not carry to another (arXiv 2606.20512). A rule that must hold
  belongs in a hook or a gate, not in prose.

looprig already records how an attempt came out: gate results, attempts,
refused calls, tokens, a person's rejection. It did not record what the
agent had been told when it made the attempt.

| Step                                                                                                                                                                                                                                                                                                                                                                               | Status                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **1. Exposure records.** A status served to an agent records the hash of the phase's instructions, the skill it named and the ids of the memories shown (`packages/core/src/engine/exposure.ts`). `looprig tune report` sets how phases came out beside each version of the instructions and each memory (`tuning.ts`).                                                            | **Built.** Covered by tests; not yet used on real runs |
| **2. Auto-context.** Rank recall by track record as well as by text match. Propose a `learning` memory when a gate fails repeatedly and then passes, held for a person through the decision path. Edit single memories, never the whole set. Promote: a memory that keeps mattering becomes a line in a skill; a rule that keeps being broken becomes a gate.                      | Not built                                              |
| **3. Auto-prompt.** A shipped `tune` flow: freeze cases from past runs (commit, goal, that run's gates as the grader) with a held-out split; a different model proposes one change to `.looprig/` text; baseline and candidate are replayed in the sandbox several times; the candidate must win on held-out cases without raising tokens past a limit; a person signs the change. | Not built; needs an agent in the sandbox and a driver  |

Known limits of step 1:

- A status printed by the CLI records nothing, so an agent driven through
  the CLI alone leaves no exposure. Only the MCP server and the hooks record.
- A skill is recorded by name, not by the hash of its text: a reworded skill
  is not yet told apart from the one before it.
- Gate messages, the code map briefing and the context-file block are shown
  to the agent and not recorded.
- The report counts and decides nothing. It has no measure of noise, and a
  phase shown two versions of the instructions counts under both.
- Tokens are recorded per session, not per phase, so the report leaves them
  out.

Step 3 should borrow GEPA's loop and not its code: it is a Python package,
and a one-change hill-climb fits the handful of cases one repository yields.
