# Roadmap

Requirements that are agreed but not built, in the order they should be done.
Status of what exists is in `GUIDE.md`; the design is in `ARCHITECTURE.md`.

## 1. Restructure to monorepo best practice — done

Requested: restructure in line with monorepo best practice, judged from the
code and config, never from comments.

| Finding                                                                               | Outcome                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Packages ran tools they did not declare, reaching the root's.                         | **Fixed.** Each package declares what its scripts run. The root now holds only `turbo` and `prettier`, and `pnpm verify` passes from a clean state.                                                                                                                                            |
| Tool versions were stated per package.                                                | **Fixed.** One `catalog` in `pnpm-workspace.yaml`; packages reference `"catalog:"`.                                                                                                                                                                                                            |
| `tsconfig.json` was copied byte-for-byte between packages.                            | **Fixed.** `packages/typescript-config` holds the options once. A package's `tsconfig.json` is a single `extends`, plus what that package alone needs.                                                                                                                                         |
| ESLint config lived only at the root, with one package's exceptions in a global file. | **Fixed.** One config package holds the rules, and each package has its own config file with its exceptions in it. Since the move to Oxlint that is `packages/oxlint-config` and `oxlint.config.ts`. Rules and exception scoping were re-observed failing on fixtures, and again under Oxlint. |
| `turbo.json` listed a `templates/**` build input that does not exist.                 | **Fixed.** Hand-written `inputs` removed; Turborepo's defaults hash every file in the package, which is correct. A change to a config package was confirmed to invalidate dependants' caches.                                                                                                  |
| `core` consumes `shared` through built `dist/`.                                       | **Decided: keep built outputs.** It is what gets published and what `^build` already orders. A `dev` task (`pnpm dev`) runs the compilers in watch mode.                                                                                                                                       |
| One flat `packages/` directory.                                                       | **Fixed in the workspace definition.** `apps/*` is registered for things that run. It now holds `apps/cli` and `apps/mcp`.                                                                                                                                                                     |
| `scripts` blocks are near-identical across packages.                                  | **Left as is.** Turborepo runs a task only where a package defines the script, so each package must name its own. The scripts carry no knowledge beyond the tool name.                                                                                                                         |
| No CI.                                                                                | **Done.** `.github/workflows/ci.yml` runs `pnpm verify` on Windows and Linux, on GitHub, for every push and pull request (first seen passing 2026-12-01).                                                                                                                                      |
| Not a git repository.                                                                 | **Done.** A git repository, with its remote on GitHub; work is merged to `main` from `develop`.                                                                                                                                                                                                |

## 2. Port the engine

Order and rationale are in `ARCHITECTURE.md` §11: loops and gates → policy →
engine and cursor → orchestrator → memory and artifacts → MCP server → hook
adapters → CLI → `sync` → sandbox.

Libraries go in `packages/`; the CLI and the MCP server go in `apps/`.

Done so far: loops, gates, policy, engine and cursor, orchestrator, memory,
artifacts, project loading, the MCP server, the CLI, the code map, the
application profile, the activity record, signed approvals, the flows,
`setup` and `update`, and the live viewer (`lilcaddie view`). A model has driven a
loop through the MCP tools in a real harness (Claude Code, on this
repository's own `change` loop). Custom gates load from `.lilcaddie/gates/`,
`sync` writes skills and commands out per harness, and `hooks install`
merges the hooks into a harness's settings. The CLI is bundled into one
file, which took a hook call from about 510 ms to about 120 ms. Remaining,
in order: run the hooks, and the synced skills and commands, in Codex, Gemini
CLI and OpenCode → Codex, Gemini CLI and OpenCode working inside the
sandbox.

**A harness has worked inside the sandbox** (2026-11-30, Claude Code 2.1.330,
Docker Desktop on Windows, a throwaway repository). The owner logged it in
there once, with `lilcaddie sandbox run --network allow -- claude`; the home
volume kept the login, and no key was passed in. After that, with
`--network allow` each time:

- `claude -p` answered through the allow-list proxy.
- `lilcaddie drive` took a one-phase loop with a command gate to completed in
  one round, and a two-phase loop (two command gates, then an evidence
  gate) to completed in two, starting Claude Code again for the second
  phase. Each run's change came back as a branch with one commit.

The first driven round failed, and what it found is fixed:
`--mcp-config` takes every word after it as another file, so Claude Code
read the prompt as one. The driver's line now ends that list with `--`
(`packages/harness/src/driver.ts`).

Not established by this:

- `lilcaddie run` itself was not typed: it is human-only, and the rounds were
  started as `lilcaddie sandbox run -- lilcaddie drive`, which is what it runs.
- The MCP server in the container: Claude Code was started with
  `/opt/lilcaddie/mcp.json` and, as the driver's prompt tells it, used the
  `lilcaddie` commands instead. The record shows `status`, `output set`,
  `decide`, `evidence add` and `map affected`, all from the command line,
  and no call to a tool. No hook ran: the copy had no hooks installed.
- A gate that fails first, a run that stops for a person, a long run, a
  repository with dependencies to install, and the `bridge` network.
- Whether the list of hosts is the least Claude Code needs: it worked with
  the list from its documentation, and no host was taken off to see.
- Codex, Gemini CLI and OpenCode: none has a login in the sandbox.

What the record of those runs showed, open:

- After a phase passes, the driver judged the next one at once, before the
  harness had been started on it, so a phase with work to do began on
  attempt 1 of 4 and not 0. The same happened when the harness ran
  `lilcaddie advance` itself and left its phase before the driver judged.
  **Fixed:** the driver notes the phase a round was started on, and any
  other phase is looked at with `checkGates`, which decides nothing, and is
  left for the next round when its gates do not pass (`judgeRun` in
  `packages/core/src/project/drive.ts`). Where they do pass they are run a
  second time, to leave the phase. Driven again with Claude Code in a real
  container (2026-11-30): the second phase completed on attempt 0. A case
  replay (`replay.ts`) does not say which phase a round was started on, so
  it still counts the attempt when its command leaves a phase itself.
- In each run the harness tried `lilcaddie observe --kind test -- <the gate's
command>` first and was refused (`E_INVALID_INPUT`: the phase has no gate
  that asks for observed evidence). It went on, so one step was lost.
  **Fixed in the wording:** every status named `evidence_observe`, whatever
  the phase's gates. It is now named only where a gate asks for observed
  evidence, and a phase with a `command` gate is told lilcaddie runs that
  itself when the gates are judged (`howGatesAreRun` in
  `packages/core/src/engine/describe.ts`). Not driven again with a harness
  to see that the step is no longer tried.
- In the second round the harness ran `lilcaddie advance` itself, though the
  prompt tells it to stop. Nothing was lost: lilcaddie judged the gates
  either way.
- The note that a harness's command line is untried was printed after the
  first round's line, not before it. Claude Code no longer gets it.
  **Fixed:** it is said as the first round starts (`onStart` of `driveRun`),
  after everything that can refuse the driving.

The autonomous driver was built ahead of that order (2026-11-30), for the
sandbox only, which the owner chose: `lilcaddie run` (human-only) starts the
sandbox on a copy with `lilcaddie drive` in it.

Known rough edges:

- A run in the agent's own shell is never recorded as observed, and will
  not be: a hook payload carries no exit code, and anyone can write one.
  Instead, for a gate that names its `commands`, the pre-tool hook refuses
  the run and gives the `lilcaddie observe` line to use. That routing has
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
  the passphrase or replaces the lilcaddie program. Closing that needs the
  agent kept in the sandbox, or a key held by a hardware token. A key
  without a passphrase proves only that the key was used. The prompt reads
  the terminal in raw mode. It was run once on a real Windows console, with
  keys written to the console's input; it has not been run on macOS or
  Linux, where only its tests against a stand-in terminal cover it.
- The false-block corpus (`packages/harness/fixtures/false-blocks/`) holds
  18 cases: 5 seeds, 9 faults found by reading the shared gates and
  reproduced before they were fixed, and 4 foreseen while a gate was designed. None comes from a run: no gate has yet
  been recorded blocking someone's actual work.

- Commands from `agents.toml` have only been fetched from local and
  `file://` sources. Fetch one from GitHub, and run dotagents itself against
  a file that carries lilcaddie's tables.
- `install` and `setup` write the installed package's full path into harness
  settings and into the launchers in `~/.lilcaddie/bin`, so a Node installed
  elsewhere needs `install` again.
- `lilcaddie install` connects each harness in the person's own settings, for
  every repository. Those settings are covered by tests only: run each
  harness with them, Claude Code first, and mark the shapes `verified`.
  Two things to look at when that is done: Claude Code rewrites
  `~/.claude.json` while it runs, so an install during a session may be
  overwritten; and OpenCode's settings are assumed to be under
  `~/.config/opencode` on every platform.

- The MCP server is bundled into one file, which the npm packages install as
  `lilcaddie-mcp` and the sandbox image runs. A clone can still run it
  unbundled (`apps/mcp/dist/bin.js`); it starts once per session, so its
  startup matters far less than a hook's.
- Every hook has run inside Claude Code 2.1.332 on Windows, in two headless
  sessions in throwaway projects (2026-11-28 and 2026-11-29). No hook has
  run in an interactive session, on macOS or Linux, or in Codex or Gemini
  CLI, and the layouts `sync` writes for Codex, Gemini CLI and OpenCode
  follow documentation only.
- The message that sends an agent to `lilcaddie observe` names lilcaddie the way
  the repository's own settings file runs its hooks. Hooks installed in the
  user's settings instead are not looked at, and the message then says
  `lilcaddie`; where that is not on the agent's PATH, the agent has to work
  out the command or use the `evidence_observe` tool.
- What the sandbox takes on disk can be seen (`lilcaddie sandbox usage`) and
  what old runs left can be removed by a person (`lilcaddie sandbox clear`,
  2026-12-03). `usage` was run against Docker Desktop on Windows.
  **`clear` has not removed anything from a real Docker**: it refuses where
  nobody is at a terminal, so only its tests have run it. Not built: a run
  cleaning up after a `lilcaddie` that died (the cause of the leftover
  containers), `--json`, the sizes in the viewer, a limit on the build cache
  set at build time, and sizes for `sandbox/…` branches.
- The sandbox (`lilcaddie sandbox build`, `lilcaddie sandbox run`) was built and
  run once, on Docker Desktop on Windows (2026-11-29; `ARCHITECTURE.md` §9
  lists what was checked). Claude Code has since worked inside it (above);
  Codex, Gemini CLI and OpenCode were only asked for their versions. Not run: a macOS or Linux host, where
  file ownership is the open question. No test starts a container, so CI
  does not cover it.
- `sandbox run` mounts the files the host runs afterwards read-only: loop
  definitions, custom gates, each harness's folder whole, the context files,
  git's configuration and hooks (`ARCHITECTURE.md` §9). Still open: the
  one that did not exist can be created (it is named when the run ends),
  and nothing asks a person to accept a change between runs. The helper
  container, `sandbox mcp` and the viewer now mount the repository
  read-only, but for where lilcaddie writes its reports.
- `sandbox run --network allow` gives a run a list of hosts and a proxy
  that is its one way out. Built, and tried once in a real container with
  Node's `fetch`. Still open: it is not the default, because only Claude
  Code has been run through it (2026-11-30, two driven runs) and whether the
  other three honour the proxy variables is not known; and the list of hosts each harness needs is from their
  documentation, not from watching one work.
- **`.git` and `.lilcaddie` are writable in `sandbox run`, so what is mounted
  read-only inside them can be got round** by renaming the folder and making
  another (`mv .git .g && cp -a .g .git`). This is found out when the run
  ends and not prevented, unless the run is on a copy: `sandbox run --copy`
  gives the agent a clone and fetches its commits back as a branch, so
  nothing of the agent's is in the tree the host runs. A copy is now what
  `sandbox run` works on unless `--in-place` is given; it brings
  uncommitted work along as a commit, and `--include` copies in a named
  file git ignores. Tried in a real container with a shell command. Still
  open: only Claude Code has worked in a copy, in a repository with nothing
  to install; dependencies are not provided
  (the run installs them, or `--include` copies them where the host is
  Linux too); and the helper container and `sandbox mcp` mount the
  repository itself, now read-only.
- The image: Debian's packages, the base image's own included, come from
  its dated archive, npm is replaced by a version lilcaddie names, npm's install
  scripts run as the unprivileged user, a sandbox is started from the
  identity recorded at the build, and `lilcaddie sandbox scan` runs Trivy.
  Still open: nothing scans without being asked, an image passed with
  `--image` is not checked against anything, and a clean scan lasts only until the next fix is published: the first
  scan found 16 high-severity findings in the base image's Debian packages
  and its npm, cleared by a later `SANDBOX_DEBIAN_AT` and a newer
  `SANDBOX_NPM_VERSION` (`ARCHITECTURE.md` §9). Nothing tells a person
  when those should move again.
- A run has a processor limit, is stopped after an hour idle, and its
  output is kept. Each was watched once in a real container. Still open:
  the log is whatever the run printed, kept unredacted in the person's own
  directory.
- A sandbox with `--state volume` keeps its record where the host never
  opens it. That record cannot be approved, and nothing brings it into the
  repository's store.
- `lilcaddie sandbox mcp` puts lilcaddie's MCP server and its record in the
  sandbox while the harness stays on the host, with no API key. One headless
  Claude Code session has used it, and a second one with the host's
  commands and hooks sent to the sandbox as well (`lilcaddie setup --sandbox`).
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
- OpenCode takes its hooks as a plugin, which is code. `lilcaddie hooks config
opencode` prints one (`packages/harness/src/opencode_plugin.ts`): a file
  with no dependency that calls `lilcaddie hook opencode <event>` before a
  tool call and before the model is called. It is written from OpenCode's
  documentation of its first plugin interface (read 2026-11-29) and has
  never been run in OpenCode, which is not installed where it was written.
  That documentation says plugins of the first interface do not run under
  the second, and does not say a refusal's reason reaches the model. So
  nothing installs it: a person reads it and saves it. Open: run it in
  OpenCode; a plugin for the second interface; `hooks install` for it.
- `setup` and `update` keep a block in each harness's context file
  (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`), and `sync` keeps a block that
  is there in line with the recorded commands (`sync --check` reports one
  that is not). Claude Code has been seen to load the block, on this
  repository; the other three harnesses have not.
- `/lilcaddie-onboard` and `/lilcaddie-create` have each been run from their slash
  commands in Claude Code, headless, with the MCP tools: `/lilcaddie-onboard` on this
  repository, where a person then approved its notes and the run completed,
  and `/lilcaddie-create` on a copy of it,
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

- Status and gate messages named MCP tools ("call loop_advance", "the
  output_set tool") even when a person read them in a terminal. **Built:**
  the command line rewords lilcaddie's own sentences from one table of tool to
  command (`packages/core/src/engine/wording.ts`): the status, a gate's
  message and an error's hint. A memory is shown as it was written. Still
  open: what a hook injects is worded for the tools whether or not the
  harness has them, and a skill's own text is never reworded.
- The CLI was not installable by name. **Done:** it is published on npm as
  `lilcaddie` (0.1.0 on 2026-12-06), with the MCP server bundled in as
  `lilcaddie-mcp`, and the server on its own as `@lilcaddie/mcp` (from
  0.1.1); `.github/workflows/release.yml` stages both from a
  `release/v<version>` branch cut from `main`, and each goes live only when
  the owner approves it with their two-factor code.

## 3. Firestarter — the default flow: built as `flows`

Built, with a broader scope than first written: eighteen flows ship in
`packages/harness/flows/` (quick, task, feature, bug, incident, migration, tech-debt,
product-idea, security, onboard, teach, tune, perf, spike, testing, pr-sync, agent-instructions, bind), installed with `lilcaddie flow install`, and
`quick`, `feature` and `onboard` are installed by `lilcaddie init`. Each is driven from its first
phase to human approval in `packages/harness/src/flows.test.ts` (`task` in `flows_task.test.ts`; `pr-sync` in `flows_pr_sync.test.ts`, in a git repository with a local remote and recorded answers standing in for `gh`; `incident` in `flows_incident.test.ts`; `spike` in `flows_spike.test.ts`, with written documents standing in for the investigation; `perf` in `flows_perf.test.ts`, with scripts that wait standing in for the algorithm; `testing` in `flows_testing.test.ts`, with a script standing in for a test runner, one of whose tests fails on every other run; `tune` in
`flows_tune.test.ts`, with a printed file standing in for each replay; `teach` in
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
end-to-end test proving lilcaddie works.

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

**How it should be built, to fit lilcaddie:**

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

## 4. Tuning what an agent is shown — built; run once start to finish with a real agent and a person

Requested: research how teams tune prompts and loops, then propose how
lilcaddie should tune its own context and prompts.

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

lilcaddie already records how an attempt came out: gate results, attempts,
refused calls, tokens, a person's rejection. It did not record what the
agent had been told when it made the attempt.

| Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **1. Exposure records.** A status served to an agent records the hash of the phase's instructions, the skill it named and the ids of the memories shown (`packages/core/src/engine/exposure.ts`). `lilcaddie tune report` sets how phases came out beside each version of the instructions and each memory (`tuning.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | **Built.** Used on four real runs (below)                                            |
| **2. Auto-context.** The memories a status and a prompt briefing choose are moved a few places by how the phases they were shown in came out (`track_record.ts`): at most three places, only on three judged phases or more, against how phases come out in general, and a warning or a correction is never moved down. A check that fails twice or more in a phase and then passes drafts a `learning` memory from its own results, held as a decision that belongs to no run (`learning.ts`); a person keeps it with `lilcaddie approve` or turns it down. Each lesson has a key of its own, so a later one replaces only that memory. `lilcaddie tune report` lists the drafts, the memories shown in five phases of three runs or more (candidates for a line in a skill), and the kept lessons whose check went on failing repeatedly where they were shown (candidates for a gate). | **Built.** On four real runs it had nothing to act on                                |
| **3. Auto-prompt.** A shipped `tune` flow: freeze cases from past runs (commit, goal, that run's gates as the grader) with a held-out split; a different model proposes one change to `.lilcaddie/` text; baseline and candidate are replayed in the sandbox several times; the candidate must win on held-out cases without raising tokens past a limit; a person signs the change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | **Built** (2026-12-03), as below. Run with a real agent once: no candidate could win |

Known limits of step 1:

- `lilcaddie status` records what it showed only when an agent's process ran
  it (a harness's own shell, or one the driver started). An agent whose
  harness sets none of the markers lilcaddie knows leaves no exposure there.
- A skill is recorded by name, not by the hash of its text: a reworded skill
  is not yet told apart from the one before it.
- Gate messages, the code map briefing and the context-file block are shown
  to the agent and not recorded.
- The report counts and decides nothing. It has no measure of noise, and a
  phase shown two versions of the instructions counts under both.
- Tokens are recorded per session, not per phase, so the report leaves them
  out.

Known limits of step 2:

- A drafted lesson is mechanical: which check, how many times, and what it
  last said. It does not say what the agent changed to make it pass. No
  model is asked, and the agent is not asked either.
- Promotion is a list for a person. Nothing writes a line into a skill or
  adds a gate to a loop: both are definitions a person trusts, and lilcaddie
  does not edit them.
- The order moves on how phases came out, which is not the same as a memory
  having helped. It is bounded for that reason, and it has not been measured
  on real runs.
- A status reads the newest 500 exposures to rank its memories, on every
  call. The cost on a long record has not been measured.
- Drafts are listed by `lilcaddie tune report` only: not in the viewer, and
  not in a status, which an agent reads.
- The `memory_recall` tool and `lilcaddie memory recall` rank by text alone.

Step 3 borrows GEPA's loop and not its code: it is a Python package, and a
one-change hill-climb fits the handful of cases one repository yields.

**Step 3 as built** (2026-12-03). The `tune` flow
(`packages/harness/flows/tune`, generated from `scripts/flows/tune.cjs`):
cases a person approves → a baseline → one candidate at a time → approval.
`lilcaddie tune replay` does one case again on a clone at the case's commit
(`packages/core/src/project/tune.ts`), and `lilcaddie tune apply`
(human-only) puts a candidate that won in place. What differs from the row
above:

- The copy is a folder in the temporary directory with one commit, not a
  sandbox. The sandbox is
  where the default agent command runs (`sandbox run --in-place` on the
  clone, with `lilcaddie drive` in it); a person may name a command that
  runs the agent on the machine itself.
- "A different model proposes" is not enforced. The measured agent is the
  command in the loop file; whoever runs the `tune` loop proposes. The
  guide says to use another model.
- There is no separate confirming measurement. Every case is done three
  times under each text, and the held-out cases decide.
- A candidate may reword a loop's `instructions` or a skill. A gate's
  message, the context-file block and a command's text are not tunable.

**Steps 1 and 2 on real runs** (2026-12-03, after the owner logged Claude
Code in to the rebuilt sandbox). Four runs of a one-phase loop in a
throwaway repository, each driven with `lilcaddie drive` on a copy: a small
function to add, a test gate, and a second gate for three house rules the
instructions do not state. What the record showed:

- One exposure record a run, each naming the instructions' hash and the
  memories shown. `tune report` counted them: shown 4, passed 4, first try 4.
- **Claude Code never failed a gate.** A status lists the commands its gates
  run, and the agent ran them itself before it stopped. So no check failed
  twice and then passed, no lesson was drafted, and the order of memories
  had nothing to move on: every phase came out the same. Steps 1 and 2
  recorded correctly and had nothing to say. A repository where agents do
  fail gates is still needed to see either do its work.
- **A run's decisions are shown to later runs.** Each `lilcaddie decide`
  becomes a memory in the loop's scope, so by the fourth run six of the
  eight memories shown were earlier runs' answers to their own questions
  (what `titleCase` does with whitespace). One carried a house rule forward
  usefully; the rest were about other work. Since 2026-12-04 a run's
  decision is shown to three later runs of its loop and then left out
  (`memory.decisionRuns`, `packages/core/src/memory/decay.ts`); searching
  still finds it.
- **No token reading was recorded.** A copy has no hooks, and the driver
  reads none. So in the sandbox the token limit of step 3 has nothing to
  compare, and says so.
- In two of the four runs the agent ran `lilcaddie advance` itself.

**A tuning with a real agent** (the same day). The four runs were frozen
as cases, one held out. The gates were run with `lilcaddie gate test`
inside one sandbox container, each starting the real `lilcaddie tune
replay` on clones, with `claude --print --model claude-haiku-5-5` and the
driver's prompt as the agent command. 24 sessions in all (8, then 8
for a baseline and 8 for a candidate):

- The baseline scored 1.00 on every replay, and `tune-baseline` answered
  that there is nothing to tune. That is the true result here, for the
  reason above.
- With that limit lifted for the trial (`maxBaseline`), a candidate adding
  "run the house rules before you stop" to the instructions was measured:
  1.00 against 1.00, and `tune-won` answered that it does not win, naming
  each open case and withholding the held-out one. No clone was left
  behind.

What that found, each fixed with a test:

- The gate handed the agent command to `tune replay` as loose words, so a
  quoted prompt lost its quoting. It now writes the command to a file and
  names it with `--command-file`.
- A baseline that was not judged left the held-out replays readable. They
  are removed as soon as they are scored.

**A review of the whole change found nine faults before anything was
committed** (2026-12-03), each fixed with a test. The two that mattered
most would have made the flow useless on every loop lilcaddie ships, and
the trial could not show them: its loop had one phase and no approval.

- Every shipped loop ends in a person's approval, which nobody gives in a
  copy, so every replay scored 0. Approval gates are now left out of the
  copy's loops.
- The judge's look ahead at the next phase's gates was counted as a failed
  evaluation, so a flawless run of three phases scored 0.33. Only an
  evaluation an advance made counts now, and only a gate that blocks.
- A replay whose command failed (a usage limit, a lost login) was scored 0
  and averaged in. It now measures nothing and the gate stops.
- `tune apply` took `results.json`, which an agent can write, as proof. It
  now asks the record for a completed tune run in which that candidate won.
- The copy was a full clone, with the commits that did the work the first
  time one `git log --all` away. It now has one commit and no history.
- The copy had nothing git ignores and no way to bring it: `--include`,
  and `include` on the measuring gates.
- The copy's commit was signed where the person signs commits, which
  fails with no terminal. Signing is off in the copy.
- A `--candidate` folder that was not there was measured as no change. It
  is refused.

Four smaller ones from the same review, fixed after those: one replay
with no token reading no longer switches the cost limit off, and readings
for one text only stop the gate; a replay's time limit follows its rounds,
and settings that cannot fit in an hour are refused; the gate finds a
replay's result by its schema name, whatever else was printed around it;
and `lilcaddie update` fills in how lilcaddie is run as `flow install`
does, so it no longer takes the tune flow for one a person changed.

**A candidate won with a real agent** (2026-12-03, a second throwaway
repository). Its three house rules are in a custom gate that names one
broken rule at a time, so no agent can run the check beforehand.

- Claude Code on its default model still passed four driven runs at the
  first try: it took the rules from the one function already there, and
  ran `lilcaddie check` itself before stopping. Nothing to tune for it.
- Haiku, measured on those four runs as cases (two replays each, in one
  container): 0.75 over all four and 0.50 on the held-out one. Every
  failure was the same rule, a missing changelog line.
- A candidate adding one sentence to the phase's instructions, to add
  that line, scored 1.00 over all four and 1.00 on the held-out case.
  `tune-won` recorded the win and `tune-kept` held.
- Two replays a case is few: one more first-try pass by chance would have
  put the baseline at 0.81. The size of the gain is not established; that
  the gates carry a real win through is.
- The default agent command was started by hand from the machine itself,
  on a clone with a run another process had started and the driver's mark
  set as a replay sets it: Claude Code in the sandbox completed the run,
  and the machine read it as completed.

**The whole flow, from the machine, with a person** (the same day, the
same repository, after the owner's `lilcaddie trust`). A run of the `tune`
flow, the proposing done by a session on a stronger model and the
measured agent Haiku, driven in the sandbox by the agent command the loop
file names (`sandbox run --in-place` on each copy, with `lilcaddie drive`
in it), started by the gates themselves:

- The owner approved the four cases. The baseline gate did eight replays:
  0.69 over all four, 0.75 on the held-out one, every failure the missing
  changelog line. Each copy was removed.
- One candidate, the sentence above, was measured: 1.00 over all four and
  1.00 held out, needing 0.80. `tune-won` passed at the first candidate.
- The owner approved the ship phase and the run completed, its report
  rendered and its protected files unchanged.
- The owner's first approval of the ship phase went to another run: typed
  in another repository's folder, it approved the run waiting there.
  `lilcaddie approve` names the run it approved; it does not ask.

Still not established:

- No token reading has been compared: a copy has no hooks. (The owner
  then ran `lilcaddie tune apply`: it changed the one line of the loop
  file, and the definitions still load.)
- Copies left in the temporary folder. Ten were found there, none from
  these replays: all date from runs of the whole test suite on a busy
  machine, and neither test file leaves one when run alone. Not explained.
- On the machine itself, a clone is not a repository anyone has agreed to
  run, so an agent's own `lilcaddie advance` there is refused; lilcaddie's
  judging is not. Whether a harness then stops cleanly has not been seen.
- The token limit is skipped where no reading was recorded, and the gate
  says so. `requireTokens` refuses instead.
- A skill reworded by a candidate reaches the agent because `tune replay`
  runs `sync` in the clone, for every harness. Seen in a test for the loop
  file only.
- **A run's starting commit** was recorded only where the run entered a
  phase with an `allow` list, so a run of a loop with no such phase froze
  to a case that could not be measured on. Found by the trial above.
  **Fixed** (2026-12-03, the owner's yes): every run records the commit it
  starts at in its `run.started` event (`headCommit`), where it starts in
  a git repository, and `case freeze` reads that. A run started before
  this has a commit only by the old rule. Work not yet committed when a
  run starts is still not part of the case.

**Tried for real, with a stand-in agent** (2026-12-03, Docker Desktop on
Windows, a throwaway repository, everything inside one sandbox container
so that no definition needed a person's `lilcaddie trust`). A shell script
stood in for the agent: it makes the change, and writes the changelog line
a check asks for only where the status it reads names the changelog. Three
runs of a one-phase loop were done by it and frozen. Then the four gates
were run in order with `lilcaddie gate test`, each starting the real
`lilcaddie tune replay`: the baseline scored 0.50 on every case (one failed
evaluation each), a candidate that adds the changelog to the phase's
instructions scored 1.00, it won on the held-out case, `tune-kept` held,
and no clone was left in the temporary folder. Not covered by that: a
person's two approvals and `tune apply`, which `gate test` does not reach.

What trying it found, each fixed with a test that fails on the old code:

- `sandbox run --network allow` had failed for every run since options
  were first checked before Docker is asked, as "a fault in lilcaddie".
  The check did not give the run the stand-in proxy the copy's check did
  (`apps/cli/src/cli_sandbox.test.ts`).
- `lilcaddie case replay` failed in any project with a loop that renders a
  report, which is every project `lilcaddie init` makes: the engine a
  replay judges with was never given the report templates
  (`scratchEngine`; `packages/core/src/project/replay.test.ts`).

And one thing about the rig, not fixed: cloning a repository mounted into
the container from Windows is refused by git as owned by someone else,
until the container's own git settings name it safe. `tune replay` is
meant to run on the machine, where the default agent command starts the
sandbox on the clone; inside a container it needs that setting.

## 5. Developer-first gaps — built

Requested (2026-11-29): review the framework for what stops a developer
adopting it, and close each gap without loosening a security rule.

| Gap                                                                                                               | Outcome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The CLI had no output a script could read.                                                                        | **Built.** `--json` on the read commands: one versioned document, the same exit code, a failure as a document, and text a session wrote marked `untrusted` (`apps/cli/src/json.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Prompts went into the append-only record with any secret in them, and a memory could not be withdrawn.            | **Built.** One redactor (`packages/shared/src/redact.ts`) on prompts, recorded calls, memories, goals and evidence; `record.prompts: false`; `memory list` and a human-only `memory retire`. Built after it: an agent asks for a memory to be retired with `memory_retire_request`, which files a decision that waits for a person and changes nothing until they approve it (`engine/retirement.ts`). Not built: forgetting text already recorded (it would mean encrypting recorded text per record and deleting keys).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Nothing judged a pull request.                                                                                    | **Built.** `lilcaddie ci` runs a loop's repository-only gates, and only when the definitions are exactly the base branch's. Built after it: a commit status from the job (`lilcaddie ci --status`) and a run's gate evidence as one comment on the pull request (`lilcaddie pr evidence --post`), both tested against recorded answers of `gh` and never tried on a real pull request. Not built: carrying a run's record into a pull request and checking its signatures there. Never run in a real CI job.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| A custom gate could only be tried inside a run, and had no types.                                                 | **Built.** `lilcaddie gate test` with case files covered by `lilcaddie trust`; `gate.d.ts` from `lilcaddie schema --write`. Built after it: `lilcaddie rehearse <loop> [--phase <id>]` judges one phase's gates on the working tree in a store that is thrown away, rendering no artifact (`project/rehearse.ts`). Not built: resuming a run after its loop was edited, which would be a recorded skip of gates and was left out on purpose.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| The flows were all heavy.                                                                                         | **Built.** The `quick` flow, kept small by a gate that measures the change (`change-size`), never by the agent's own estimate of risk. The gate counts the files changed since the run began. The `task` flow is the same idea for work of at most 25 files; it has not been run by a model.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Tokens were per session only.                                                                                     | **Built in part.** `lilcaddie usage` adds the recorded readings up by run and by phase. Built after it: a token budget in the policy (`policy.maxTokens`, off by default; a failing phase escalates once the run has used that many recorded tokens; a brake on cost, not proof of it). Built after that (2026-11-30): the viewer's home page counts Codex and Gemini CLI from the session files they keep, and reads Codex's limits from them (`packages/viewer/src/transcripts.ts`); written from each project's source and tested against lines made to match it, never read from a real session of either. Not built: the same in the hooks, so `lilcaddie usage`, the token budget and the `limit` notice still read Claude Code only; any export beyond `--json`.                                                                                                                                                                                                                                                                                                                                                                       |
| The code map has no Python or Go.                                                                                 | **Built**, with the owner's yes to two dependencies (2026-11-29): `tree-sitter-python` and `tree-sitter-go` 0.25.0, read as `.wasm` only, under `ignoredBuiltDependencies` like the others. Python imports of the project's own modules are resolved (relative, and absolute from the root or `src/`); a Go import names a package, which is a directory, and is left unresolved. Cargo-style workspaces and Go modules are not followed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A long-running MCP server kept running gates after `lilcaddie trust` was built, because it was started before it. | **Built.** The server notes a hash of its own built code at start and refuses every call with `E_STALE_SERVER` once the code on disk differs (`apps/mcp/src/build.ts`). Also built in the same pass: MCP tools for the queue (`work_list`, `work_propose`, `work_claim`, `work_release`, `work_done`) and `lilcaddie demo`. Built after it: `lilcaddie work start` (human-only; one of the three git commands lilcaddie runs that write), run bundles (`lilcaddie bundle export`, `bundle verify`, `bundle import`, and `work done --bundle`), and `lilcaddie case freeze`. Built after those: `lilcaddie case replay` (human-only; it starts a command the person names as the agent, judges the run's gates itself after each round, in a store that is thrown away, and prints each gate's failures then and now; `project/replay.ts`), and the queue on the viewer's Work page (the Token use page was there already). Not built: several replays set side by side with a measure of their spread, a scripted session per harness, a comment on a pull request. The replay has been run with stand-in commands only, never with an agent. |
| No work queue, and one run at a time per checkout.                                                                | **Built.** `lilcaddie work`: work items as `work.*` events with a `work_items` table (`packages/core/src/work`), an agent's work held as a proposal until a person accepts it, claims as leases with an expiry, at most eight claimed at once, and work done on a completed run or by a person. A worktree whose definitions are exactly a trusted repository's, and which that repository's git lists, is not asked for `lilcaddie trust` again. Built after it: the MCP tools, `work start`, bundles, and the limit on claims set by `work.maxClaimed` in `config.json`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Still open, gathered from the rows above, section 6 and the status table in
`GUIDE.md`:

- **Publishing.** The CLI is on npm as `lilcaddie`. Still open: `install` and
  `setup` write the installed package's full path into settings, so a Node
  installed elsewhere needs `install` again. Releases go through
  `release.yml` and its staged approval.
- **Installing as a Claude Code plugin.** The npm package is built as one
  ([`docs/design/plugin-install.md`](design/plugin-install.md)). Still open:
  a release that carries it, the marketplace that names it, a try on macOS
  and Linux, and `claude plugin validate` in CI. Anthropic's own directory
  would refuse it today: two files in `dist/` are over its 5 MiB limit.
- **The other three harnesses.** A scripted session per harness is not
  built, and Codex, Gemini CLI and OpenCode have not been tried.
- **Pull requests.** `lilcaddie ci` has never run in a real CI job, and a
  run's record is not carried into a pull request. A summary of a run's gate
  evidence can be posted there as one comment when a person asks for it
  (`lilcaddie pr evidence --post`), and a CI job can set a commit status
  (`lilcaddie ci --status`); both are tested against recorded answers of
  `gh` and neither has been tried on a real pull request.
- **Cost.** The hooks read tokens for Claude Code only, so `lilcaddie usage`,
  the token budget and the `limit` notice do too; there is no export beyond
  `--json`.

## 6. Working away from the machine — part built

Requested (2026-11-29), after lilcaddie was first driven from a phone:
propose what would make that way of working better, and build it.

| Idea                                                                            | Outcome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A person who has been away has to read a long status to find out what happened. | **Built.** `lilcaddie brief` (`packages/core/src/engine/catch_up.ts`): what needs you, what is running, what ended since the last brief.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Work left running still has to be watched.                                      | **Built.** Notices (`packages/core/src/project/notify.ts`): one line to an address in the person's own `notify.json` when a run stops for them, completes or fails. Never from the repository; says nothing of the work; fails open. Not tried against a real push service.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Proposals pile up while a person is away, and are accepted one at a time.       | **Built.** `lilcaddie work accept <id>...`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A session without hooks is not held to its gates, and nothing says so.          | **Built** as a line in `lilcaddie brief`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Two sessions in one checkout overwrite each other.                              | **Built**, off unless asked for: with `checkout.oneWriter` in `config.json` the first session to write holds the checkout (`packages/core/src/work/checkout.ts`) and the pre-tool hook refuses a second one's file writes; a claim ends after 30 minutes in which its session does nothing, or when a person runs `lilcaddie checkout release`. `lilcaddie brief` still warns either way. Writes made by a shell command are not refused; a git command that throws working-tree changes away is, while another session holds the checkout or another agent has files reserved, and an agent is told after a shell command which of another's reserved files changed. Tried with hook payloads in tests, not with two live sessions. |
| Approve from the phone.                                                         | **Built since**, as approval from a device the person holds (§7). As first written: documented, not built. A terminal on the machine reached over SSH already counts as one. Anything beyond that, such as a passkey or a signed approval from a device, changes who lilcaddie takes to be a person. It needs a design the owner agrees before any code.                                                                                                                                                                                                                                                                                                                                                                             |
| Approve a kind of thing in advance ("any run whose gates pass may merge").      | **Not built.** It is a standing approval, which is a policy change and belongs in the definitions a person trusts. Needs the same design.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| When one harness hits its usage limit, hand the work to another.                | **Built since**: `lilcaddie run` given more than one `--harness` hands the work to the next when a round ends with an error, and `--waits` starts them again after a wait (§8). Tested with stand-ins for the harnesses. As first written: not built. The driver that would start the second harness now exists (`lilcaddie run`); it stops, unjudged, when a round ends with an error, and hands the work to nobody.                                                                                                                                                                                                                                                                                                                |
| The other three harnesses.                                                      | **Not tried.** None is installed on the machine this was built on.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## 7. Several agents, seen and steered from a phone — built

Requested (2026-11-30): review lilcaddie as a product owner would, for a
developer away from the machine with several harnesses on several
subscriptions, and propose what would help them work together and be seen
doing it. Six of seven proposals were chosen. The one left out was reading
token use from each harness's OpenTelemetry export; the hooks still read
tokens for Claude Code only, and the viewer's home page has since read
Codex's and Gemini CLI's from their session files (§5).

In the order they should be done:

| Idea                                               | What it is                                                                                                                                                                                                                                                                                                                               | Borrow from                                                                                                                                                  | Outcome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The viewer, reachable from the phone.              | The viewer listens on `127.0.0.1` only, so the Inbox cannot be opened from the device the work was started on. A documented way to reach it over a private network the person already has, with the host allowlist the server has now; the Inbox laid out for a phone; a notice that carries a link to it and still nothing of the work. | CC Pocket (open source): a phone, a bridge on the person's own machine, the harness behind it.                                                               | **Built** (2026-11-30): `lilcaddie view --host <name>` and `--keep-key`, and `viewer` in `notify.json`. lilcaddie still listens on the loopback address unless `--listen` is given; what carries a request there is the person's. Not opened from a phone, and the Inbox was not laid out again: it uses the layout the pages already have for a narrow screen.                                                                                                                                                                                                                                                                                                                                                                                                    |
| A Fleet page: one row per agent.                   | Harness, subscription, checkout, run and phase, when it last acted, whether it is working or waiting, and its tokens where they are recorded. Built from what is already in the record: sessions, claims, runs, messages.                                                                                                                | Boards of agents by worktree, as Vibe Kanban and Claude Squad show them.                                                                                     | **Built** (2026-11-30) as the **Who is working** page (`#/fleet`), from the prompts and token readings the hooks record (`fleetSessions`). It shows a harness, never a subscription, which nothing records. Not seen in a browser with real sessions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Drive harnesses through the Agent Client Protocol. | One adapter for the driver in place of a command line per harness, and with it a way to hand a message to an agent nobody is typing into. Handing a run to a second harness when the first reaches its limit (§6) is then "start the next one on the same run".                                                                          | The Agent Client Protocol: Claude Code through an adapter, Codex CLI and Gemini CLI are listed; OpenCode was not confirmed, and a draft of version 2 is out. | **Built** (2026-11-30), with the owner's yes to `@agentclientprotocol/sdk` (2.9.1, the newest a week old). `lilcaddie run --via acp` (`packages/harness/src/acp.ts`), several harnesses in one driving, a harness per phase by `by`, and handing on when a round fails (`packages/core/src/project/drive.ts`). Claude Code and Codex use the protocol project's adapters (`@agentclientprotocol/claude-agent-acp` 0.107.0, `@agentclientprotocol/codex-acp` 2.6.0: the ones first named here, under `@zed-industries`, had been superseded), put into the image by `sandbox build --acp`. Claude Code's adapter was started in a real image as far as a refused prompt; no harness has done a turn over it. A message is not yet handed to an idle agent this way. |
| A harness or a role for a phase.                   | A phase may say who does it (`"by": "reviewer"`), and a gate refuses a review recorded by the session that did the build. Work is built on one subscription and reviewed on another because the loop says so.                                                                                                                            | Common practice: one model reviews another's work.                                                                                                           | **Built** (2026-11-30): `by` and `apartFrom` on a phase (`packages/core/src/engine/roles.ts`). An agent the phase is not for is refused its advance, evidence, outputs and observed commands, and spends no attempt. A guardrail, not proof of who did the work. The driver has since chosen a harness by `by`: a round goes to the first harness named that may do the phase.                                                                                                                                                                                                                                                                                                                                                                                     |
| File reservations.                                 | A claim on a piece of work names the paths it holds, as a lease with an expiry, and the pre-tool hook refuses a second writer. This closes what §6 left as a warning.                                                                                                                                                                    | MCP Agent Mail: reservations with an expiry and a guard at commit. Beads, for work that is ready because what it depends on is done.                         | **Built** (2026-11-30), apart from the queue: `files_reserve` and `files_release`, `lilcaddie files`, and a pre-tool refusal (`packages/core/src/work/reservations.ts`). A claim on a piece of work does not name paths, and Beads' ready-work idea was not taken up. Hooks fail open, so a harness without them is not held.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Approval from a device the person holds.           | An approval signed on the phone by a passkey or a key kept there, shown in the Inbox, in place of a terminal reached over SSH.                                                                                                                                                                                                           | Signed approvals, which exist here; WebAuthn.                                                                                                                | **Built** (2026-11-30), after the owner agreed the design with its three recommendations (`docs/design/device-approval.md`): `lilcaddie device add`, `device confirm`, `device approve`. A passkey is checked with Node's own `crypto`; no dependency. Tested with a passkey made in software. Not used with a real phone, and `device approve` not run in a container.                                                                                                                                                                                                                                                                                                                                                                                            |

None of the projects named has been read closely or run here. Each was
found by a search on 2026-11-30, except Vibe Kanban and Claude Squad, which
are named from memory. Check a licence before borrowing more than an idea.

Built after the six, for the same person (2026-11-30): `lilcaddie report` and
the `insights_report` tool (`packages/core/src/engine/report.ts`). One page
on what happened over a day: what is worth a look, the runs, the checks
that failed, who worked, what was refused. Counted from the record; no
model is asked. Not built: the same across every checkout and application
at once, which the viewer's pages do and this does not; and sending it
with a notice, which would put the work itself into a push service.

Built after that (2026-11-30): what a run reached for, drawn as a network
that lights up, on the run's page of the viewer
(`packages/core/src/activity/run_graph.ts`,
`packages/viewer/src/web/run_graph.tsx`). The agent, its tools, the files,
documents and scripts they were used on, and the imports among those
files; a pulse for each call as it is recorded, and a replay. Read from
the activity record and the code map; no dependency was added. A code
map of up to 600 files is the ground the run is drawn on, gathered by
part of the repository; on a copy of this repository that is 469 files
and 1,771 imports. Tried in a
browser at a phone's width on a made-up run. Not tried: a real run with a
harness's hooks recording, a run of thousands of calls, or more than one
agent on a run, which is drawn as one.

## 8. Development on the go — built

Requested (2026-11-30): review lilcaddie as a product owner would, for ideas
that improve a developer's experience of working away from the machine, and
build them. §6 and §7 built the pieces; this is what lay between them.

| Idea                                              | Outcome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nothing says, before you leave, what is missing.  | **Built.** `lilcaddie doctor --away` and the first lines of `lilcaddie away` (`apps/cli/src/commands/readiness.ts`): the notice file and why it is not used, the viewer's key, a heartbeat, the usage limits, and how an approval can be given from where you are. `lilcaddie notify test` sends a notice that says only that it is one.                                                                                                                                                                                                                                                                                                                                                                                                  |
| Silence looks like work.                          | **Built.** A notice was sent from one place, when gates are judged. `lilcaddie away` keeps watch (`packages/core/src/project/watch.ts`): a `stalled` notice for an active run nothing has been recorded in, a `limit` notice for a usage limit that is close, each once for as long as it stays true, and a `heartbeat` address asked for every five minutes. Quiet hours hold notices back and send a count of them afterwards.                                                                                                                                                                                                                                                                                                          |
| A notice opened the Inbox, whatever it was about. | **Built.** A notice about a run links to that run's page (`noticeLink`). The run's id is in the line already, so the link says nothing new.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The viewer was a tab in a browser.                | **Built.** A web manifest and an icon, written by the bundle in the theme's colours, so a phone can keep the page on its home screen; it opens at what is waiting. No service worker: the page still needs the machine. An iPhone wants a PNG icon, which is not made.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Deciding from a small screen meant opening a run. | **Built in part.** An Inbox item for a held run shows each check of its phase and how it last came out, with a failing check's message. The commands were there already. Not built: the changed files on the item.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A usage limit ended a driving.                    | **Built.** `lilcaddie run --waits <n> [--wait-minutes <n>]` (`packages/core/src/project/drive.ts`): once every harness has ended a round with an error, the driving waits and starts them all again, at most twelve times. It does not know when a limit starts again: inside the sandbox nothing says. The wait must be shorter than `--idle`, and `lilcaddie run` refuses one that is not.                                                                                                                                                                                                                                                                                                                                              |
| Leaving meant several commands.                   | **Built.** `lilcaddie away [--host <name>]...` checks, starts the viewer with a kept key, and keeps watch. It does not keep the machine awake, and shows no QR code: that wants a dependency, or an encoder written here.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| The daily report was read only through a session. | **Built.** The viewer's **The last day** page (`#/report`), the text `lilcaddie report` prints. It still is not sent with a notice.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Drive accepted work from the queue while away.    | **Built** (`docs/design/away-queue.md`, agreed 2026-11-30): `lilcaddie run --from-queue [--pieces <n>]` takes accepted work oldest first, drives each piece on a copy of its own and brings it back on `sandbox/<work id>`. A piece whose run completes is marked done on the driving's exit code; any other is given back with a note. No bundle comes back from the container, a piece that waits on one just completed is left, and it does not look again for work accepted later. One piece has been driven in a real container, with Claude Code on Windows: a one-phase loop in a throwaway repository, which came back on its branch and was marked done; more than one piece, and a piece that does not complete, have not been. |
| An approval page that is there when you are not.  | **Built** (`docs/design/standing-approval.md`, agreed 2026-11-30): `lilcaddie device listen [--hours <n>]` keeps the device page open, 8 hours unless told and 24 at most. Each opening shows the run that waits then and signs that one, good for five minutes, up to twelve runs. Only where the record is kept in the sandbox. Left out: a link to it in a notice, accepting proposed work with the device, and the checks on the page. Not used with a real phone, and not run in a container.                                                                                                                                                                                                                                        |

What none of this has had:

- A real phone, a real push service, or a real heartbeat service. Every
  test stands in for the network and sets the clock.
- `lilcaddie away` left running for more than one look. The loop that waits
  a minute between looks is not covered by a test: with nothing to wait
  for a stop, the command looks once and ends, and that is what is tested.
- A harness waited for at a real usage limit.
- The Inbox's checks and the report page seen in a browser.

Known limits:

- "Nothing heard from" is the newest entry in the activity record, which a
  person's own `lilcaddie status` also writes. A harness with neither hooks
  nor the MCP server records nothing, so its run reads as stalled while it
  works.
- `lilcaddie away` watches the repository it was started in. The viewer
  shows every application on the list; the watch does not.
- A `limit` notice needs Claude Code's status line to have run
  (`lilcaddie statusline install`); no other harness says what it has used.
- The count sent after quiet hours is of notices, not of runs: a run that
  stalled twice in the night is counted twice.

## 9. Ideas from similar projects — built

Requested (2026-12-03): survey open-source projects near lilcaddie and bring
in what is worth having. Eight ideas were chosen, each to be built with
lilcaddie's own `feature` loop on this repository.

| Idea                                              | Borrowed from         | Outcome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A monitor mode for the guard.                     | Turnstile, Gatekeeper | **Built** (2026-12-03): `"guard": {"mode": "monitor"}` in `config.json`; the pre-tool hook lets through what it would have refused, tells the agent, and keeps a would-be refusal (`packages/core/src/guard/would_refuse.ts`, table `would_be_refusals`, event `guard.would-refuse`); `lilcaddie guard` lists them, and `doctor` and `brief` say the mode is on. The hook now refuses a file-tool write to `.lilcaddie/config.json` in both modes. Documents of the run: `docs/features/hook-monitor-mode/`. Tried with hook payloads in tests, and in a sandbox container on a throwaway repository with the hook called as a harness calls it (`docs/features/hook-monitor-mode/verification.md`); not in a live session of any harness.                                                                                                                                                                                                                                                                    |
| Carry the run record with the commit.             | Entire CLI            | **Built** (2026-12-04): `lilcaddie claim on` has each commit made while a run is live name it (`LilCaddie-Run: <run-id>`, through git's `prepare-commit-msg` step, `packages/harness/src/git_claim.ts`); `lilcaddie bundle attach <run-id>` keeps a completed run's record under `refs/lilcaddie/runs/<run-id>` with the commits it names (`run.attached`); `lilcaddie bundle check <range>` gives each claiming commit `verified`, `missing`, `invalid` or `unnamed`. `lilcaddie ci` is unchanged; a CI job calls both. Documents of the run: `docs/features/run-record-in-git/`. Tried with real repositories and real commits on Windows. **Untried: a push to or fetch from a real remote, a code host's squash or rebase, a CI job, and macOS or Linux**; attaching from the sandbox is refused.                                                                                                                                                                                                         |
| Stall recovery and failure classes in the driver. | Symphony, Archon      | **Built** (2026-12-03): see "The driver recovers from a stalled or failed round" below, with what is not established.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Memory decay for a run's decisions.               | Beads                 | **Built** (2026-12-04), on unless changed: a decision memory that came from a run is shown to that run and to the next three runs of its loop, then left out of a status and of a prompt's briefing (`packages/core/src/memory/decay.ts`); the status says how many were left out, and searching and listing still find them. `"memory": {"decisionRuns": n}` in `config.json` sets the number, 0 to 50, or `"always"`. Nothing is written or deleted. The count reads the newest 200 runs of every loop together, so a loop that runs rarely beside a busy one can have a decision shown for longer. Three rests on one trial of four runs; how often an old decision helps has not been measured. Documents of the run: `docs/features/decision-memory-decay/`. Tried in tests, the command line's among them. With the built command line on a throwaway repository only a decision's own run was seen: ending a run there needs a person's `lilcaddie trust`. Not tried in a live session of any harness. |
| One attention item per stop.                      | Archon                | **Built** (2026-12-03): see "One attention item when a run stops for a person" below, with what is not established.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A gate on the pull request.                       | Agent Orchestrator    | **Built** (2026-12-03): see "A gate that judges the pull request" below, with what is not established.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A harness conformance suite.                      | Symphony              | **Built** (2026-12-04) as a trial, not a suite: `lilcaddie harness try <harness>` (human only) makes a throwaway repository, starts the harness in it once on a fixed instruction, and reports seven checks from lilcaddie's own record of the session (`packages/harness/src/trial.ts`, `trial_checks.ts`; the start lines are `HARNESS_TRIALS` in `driver.ts`). Documents of the run: `docs/features/harness-trial/`. Tested with stand-ins only: **no trial has been run with any harness**, and none of the four start lines has been run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| A landing queue for returned branches.            | Gas Town              | **Built** (2026-12-03): `lilcaddie land <branch>... --onto <base> --loop <loop>` combines finished branches in a scratch worktree, judges them together with a loop's gates, bisects a failing combination, and leaves a branch `landing/<time>` of those that hold. Documents in `docs/features/landing-queue/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Known limits of the landing queue:

- It has landed branches of test repositories, on Windows. It has not
  landed real work brought back by `lilcaddie run --from-queue`.
- It moves no branch: the person fast-forwards the base to the landing
  branch. Nothing sends a left-out branch back to an agent.
- A scratch worktree has no installed dependencies; `--prepare` names the
  command that installs them, and a base whose gates need them fails
  without it.
- A landing is not recorded in the ledger.
- A candidate is left out when the failure follows it in the order given;
  candidates are not re-ordered and conflicts are not resolved.

Known limits of monitor mode:

- A would-be refusal is a refusal by the pre-tool hook. It is not a case of
  the false-block corpus (`packages/harness/fixtures/false-blocks/`), which
  holds gates that failed wrongly; nothing turns one into the other.
- A refusal that is enforced is still recorded nowhere.
- Only Claude Code has been seen to show a pre-tool hook's advice to its
  model. In Codex, Gemini CLI and OpenCode the would-be refusal is kept and
  the agent may not be told.
- A shell command that writes a file is not seen by the hook, in either
  mode, the settings file included.
- Would-be refusals are not on the viewer's pages.
- `store.test.ts` does not name the new table `would_be_refusals` among
  those a migrated store must hold; `would_refuse.test.ts` proves it exists.

### A gate that judges the pull request — built

Borrowed from Agent Orchestrator (a failed check or a review goes back to
the agent that owns the branch) and Archon (a merge gate on the review
verdict and CI). `pr-ready`, a shipped gate
(`packages/harness/flows/shared/gates/pr-ready.mjs`; documents of the run in
`docs/features/pr-ready-gate/`): a phase with it passes only when the
branch's pull request has every check passed, no reviewer asking for
changes and no conflict. It runs GitHub's `gh` through two read-only
commands in the loop file and holds no credential.

Not established:

- It has asked GitHub about one public pull request, in the verification of
  its run. It has never judged a pull request of a real run, one with a
  failing check, or one a reviewer asked changes on: those were tested with
  recorded answers.
- The words `gh` prints when a branch has no pull request, and when it is
  not signed in, were matched from its documentation and not seen.
- Only the `pr-sync` flow has the phase, and nothing opens the pull request.
- Hosts other than GitHub.
- **The gate does not compare the pull request's head commit with the
  checkout's.** Work committed and not pushed, or pushed after the checks
  ran, can pass on an earlier commit's checks. The head commit is kept as
  evidence; a comparison is a follow-up.

### The driver recovers from a stalled or failed round — built

Borrowed from Symphony (retry with a growing wait, stall detection) and
Archon (a fixed list of ways to fail). `lilcaddie run --retries <n>
--stall-minutes <n>`, both off unless given
(`packages/core/src/project/drive.ts`; documents of the run in
`docs/features/driver-stall-recovery/`). Every round ends as `worked`,
`not-started`, `error`, `timed-out` or `stalled`; a failed round is tried
again with the same harness after 10 seconds doubling to 300; a round that
has recorded nothing for the stall time is stopped.

Not established:

- No harness has been retried or stopped for quiet. The tests use stand-in
  agents, and one real shell command for the stop.
- What Codex, Gemini CLI and OpenCode record under the driver, and so
  whether a stall time can be used with them.
- A failed round is still not judged: work a harness finished before it
  hung is found by the next round, not counted.
- Why a round failed is not read from what it printed: a usage limit and a
  lost login both end as `error`.
- A command sent to the person's machine through the sandbox's runner is
  not stopped by the signal; a driving is refused there already.
- A retry and a stop for quiet are printed by the driving and not written
  to the record, so `lilcaddie report` does not show them.

### One attention item when a run stops for a person — built

Borrowed from Archon (an item with what, why, a recommendation and the
choices; the answer becomes what the agent works from). `lilcaddie brief`
shows a held decision with its reason and numbered options and a command
for each choice, and a stopped run with the checks that failed;
`lilcaddie approve <decision-id> --option <n>` or `--choose <text>` approves
with a choice of the person's own (`packages/core/src/engine/catch_up.ts`,
`records.ts`; documents of the run in `docs/features/attention-item/`).

Not built, and not established:

- The web viewer's Inbox does not show the new parts: it does not use the
  catch-up, and was left alone.
- An answer with a choice on the device page: `lilcaddie device approve`
  signs a run's approval and carries no choice. A held decision has since
  been answerable from a phone with `lilcaddie device link` and
  `device answer` (`docs/features/approve-while-away/`), not yet tried on a
  real phone.
- A signed approval with a choice has been tested with a stand-in signer
  that records what it was asked to sign, not with a real key.
- A run stopped by failing checks has no recommendation: the agent is not
  asked for one.

## The run's documents and its system design, on the run's page

Requested (2026-12-04): a person should see and read, in the dashboard, the
documents a run creates; and a run should leave a system design, with
diagrams, saying from a distance what was done.

**Built** (2026-12-04): the run's page lists the reports lilcaddie rendered
and the text files in the run's folder, and opens each to read
(`packages/viewer/src/documents.ts`). The `feature` flow's architecture
phase writes `design.md` with at least one Mermaid diagram, its final audit
brings it up to what was built, and the run's page shows it as **System
design** with the diagrams drawn (`packages/viewer/src/web/diagram.tsx`;
`mermaid` 12.3.0 was added to the viewer for this, agreed by the owner).

Not built, and known limits:

- Only the `feature` flow writes a design. The bug, migration, tech-debt and
  other flows do not.
- No real run has written a `design.md`: the gates ran in tests, and the page
  drew diagrams written by hand.
- A repository set up before this has the new gates and skills only after
  its flows are updated; a run already past architecture there has no
  `design.md` and its audit will ask for one.
- The run's folder is found from the `area` option of the workflow's custom
  gates and the run's `slug` output. A workflow that names no area shows
  only rendered reports.
- A document is shown as it is in the checkout now, not as it was when the
  run wrote it. A run done in a worktree of its own is read from that
  worktree's record, not from the main checkout's page.
- The Markdown reader is lilcaddie's own and small: no images, no nested
  quotes, no HTML. Mermaid's script is 5 MB and is fetched the first time a
  document holds a diagram.
- A wide flowchart is drawn small at phone width; it does not zoom.

## Driven runs beside each other in the sandbox — built in part

Requested (2026-12-05): find out whether several sessions can use one
container and whether runs can go at once, then build what lets them.

**Found:** several sessions already share a repository's helper container.
Two driven runs of one repository could not go at once: a record holds
one live run, and every copy mounted the same record. Seen in real
containers before anything was changed.

**Built** (2026-12-05, design agreed the same day,
`docs/design/parallel-runs.md`): `--own-record` on `lilcaddie sandbox run`
and `lilcaddie run`, which gives a run on a copy a new, empty record in a
volume of its own and brings its bundle back; and `lilcaddie run
--from-queue --at-once <n>`, four at most, which drives that many pieces
at the same time and marks a piece done on its bundle. `sandbox usage` and
`sandbox clear` know the new volumes.

Tried in real containers, on Docker Desktop on Windows, with a shell
script as the agent: two `sandbox run --own-record` at once both completed
and came back as branches with their bundles noted in the repository's
record; one that did not complete kept its record.

Not built, and not established:

- **A run that stops for a person on a record of its own** is now kept
  and can be read, answered and driven on (`--kept`, built 2026-12-05,
  `docs/design/answering-a-kept-record.md`). In real containers a run was
  kept and read from its own record, and the owner approved it and drove
  it on to completion, with a shell script as the agent. Its record was
  not settled afterwards at a real terminal; the cause is fixed, and
  the record was settled there on a second try. **`abort --kept` and any
  real harness have not been tried**. Not built:
  answering from the dashboard or a device, and the same commit-bound
  approval for a run on the repository's own record.
- `--at-once` has not been typed: it is a person's command. Its pool is
  tested with stand-ins for the driving.
- No harness has been driven on a record of its own, and two harnesses
  have not used one login in the sandbox at once.
- A record of a run's own starts empty: no memory, no decisions, no code
  map. Nothing carries what the run learned back but the bundle's events.
- How a run that stopped for approval on a copy is finished at all, with
  or without this, was not traced.
- `lilcaddie drive -- sh -c "…"` loses the quoting of a stand-in command
  on its way through `sandbox run`; `tune replay` takes `--command-file`
  for that, and `drive` does not.

## Built through the `feature` flow, and not listed above

Each of these has a folder of documents from the `feature` run that built
it on this repository. The [status table](GUIDE.md#status) says how far
a feature has been tried.

| What is now true                                                                                                                             | Its documents                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| The specification phase of `feature` asks the person about what is unclear.                                                                  | [`docs/features/spec-clarify-step`](features/spec-clarify-step)         |
| A gate reads the acceptance criteria and fails the ones that cannot be tested.                                                               | [`docs/features/spec-criteria-quality`](features/spec-criteria-quality) |
| Code review checks each acceptance criterion against the code before it looks at code quality.                                               | [`docs/features/review-spec-first`](features/review-spec-first)         |
| lilcaddie writes a reviewer's instructions itself, from the specification and the change alone (`instructions_issue`).                       | [`docs/features/review-prompt`](features/review-prompt)                 |
| Every review recorded in a run says how it was made: by a separate session, or by the session that wrote the code.                           | [`docs/features/review-method`](features/review-method)                 |
| A review's findings are on the record under ids, and the next review is held to them.                                                        | [`docs/features/finding-ids`](features/finding-ids)                     |
| A finding a gate reports can be set aside by a recorded waiver: what it covers, the reason and who decided (`waiver_record`, `waiver_list`). | [`docs/features/finding-waivers`](features/finding-waivers)             |
| A gate can hold a phase to an outside detector's findings, each told to the agent with its file and line.                                    | [`docs/features/detector-gate`](features/detector-gate)                 |
| A quick check speaks after an edit: the agent is told of a finding before the phase is judged.                                               | [`docs/features/edit-time-checks`](features/edit-time-checks)           |
| `lilcaddie doctor` lists each note and memory that names a file or a symbol that no longer exists.                                           | [`docs/features/note-drift`](features/note-drift)                       |
| A piece of work names where it came from, this machine or a GitHub issue: step 1 of the team board (`docs/design/team-board.md`).            | [`docs/features/team-board-link`](features/team-board-link)             |
| A new worktree is made ready by the setup commands and files a repository names in its trusted config.                                       | [`docs/features/worktree-setup`](features/worktree-setup)               |
| The dashboard shows the runs going at once, across checkouts and applications.                                                               | [`docs/features/parallel-runs-view`](features/parallel-runs-view)       |
| The dashboard's components come from an openly licensed kit.                                                                                 | [`docs/features/open-component-kit`](features/open-component-kit)       |
| Each gate result says what it rests on, and a person sees what a run rested on before approving it.                                          | [`docs/features/honest-verdicts`](features/honest-verdicts)             |
| A run's gate evidence can be put on its pull request, and a CI job can set a commit status.                                                  | [`docs/features/pr-evidence`](features/pr-evidence)                     |
| A person away from the computer can approve a run, or approve or reject a held decision, by signing on a phone.                              | [`docs/features/approve-while-away`](features/approve-while-away)       |
| The process fits the change: the `task` flow, a default flow for `start`, and a size limit counted over the whole run.                       | [`docs/features/flow-sizing`](features/flow-sizing)                     |

Also built, with no folder of documents: rule packs, the `standards` gate
and the `bind` flow, designed in
[`docs/design/rule-packs.md`](design/rule-packs.md), which work is held to
published standards through fixed checks; the gate `citations-resolve`,
which holds each `path:line` a review, an investigation or a findings
document cites to a line that exists; and the gate `criteria-verified`,
which passes a verification only when every criterion has a passing row that
names evidence that is there.
