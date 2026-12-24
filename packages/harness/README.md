# @lilcaddie/harness

Translates one hook lifecycle for each agent harness. Depends on
`@lilcaddie/core` and `@lilcaddie/shared`.

| Module               | Holds                                                                                                                                                                                                                                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hooks.ts`           | `handleHook`: session-start, prompt, stop, pre-tool, pre-search, post-tool, post-tool-failure                                                                                                                                                                                                                                   |
| `shell_guard.ts`     | `discardingGit`, `discardRefusal`: a git command that throws working-tree changes away, refused where they may be another session's or agent's, saying what it would have taken. `watchShell`, `shellTouched`: other agents' reserved files noted before a shell command and compared after it                                  |
| `tokens.ts`          | `readTranscriptUsage`: tokens used, from the harness's transcript                                                                                                                                                                                                                                                               |
| `config.ts`          | `hookConfig`, `mcpConfig`: the settings each harness needs                                                                                                                                                                                                                                                                      |
| `scope.ts`           | `INSTALL_SCOPES`: `user` (the home directory, every repository) or `project` (one repository's files)                                                                                                                                                                                                                           |
| `user_install.ts`    | `installSharedFiles`, `writeLaunchers` and their removal: what lilcaddie keeps in `~/.lilcaddie`                                                                                                                                                                                                                                |
| `claude_plugin.ts`   | `claudePluginFiles`: what makes the npm package a Claude Code plugin, from the same functions `install` uses, with the plugin's own commands from `plugin/commands/`; `claudePluginEnabled`: whether Claude Code's settings turn it on                                                                                          |
| `install.ts`         | `installHooks`, `uninstallHooks`: merge those settings into a file; `hasLilCaddieHooks`, `installedHookCommand`; `installStatusLine`                                                                                                                                                                                            |
| `git_claim.ts`       | `installClaimStep`, `uninstallClaimStep`: lilcaddie's step in git's `prepare-commit-msg` hook, a step already there kept and run first. `addClaim`: the line naming a run, added to a commit's message                                                                                                                          |
| `sync.ts`            | `syncHarnesses`: skills and commands written out per harness                                                                                                                                                                                                                                                                    |
| `agents_toml.ts`     | Reads `agents.toml`, shared with dotagents; sources and trust                                                                                                                                                                                                                                                                   |
| `commands.ts`        | `installCommands`: fetches what `[[commands]]` declares                                                                                                                                                                                                                                                                         |
| `install_mcp.ts`     | `installMcp`, `uninstallMcp`, `hasMcpEntry`: the MCP entry in a harness's config                                                                                                                                                                                                                                                |
| `detect.ts`          | `detectHarnesses`: which harnesses a repository and machine use                                                                                                                                                                                                                                                                 |
| `flows.ts`           | `listFlows`, `findFlow`, `installFlow`, `scaffoldFlow`: flows                                                                                                                                                                                                                                                                   |
| `context_file.ts`    | `writeContextFiles`: lilcaddie's block in `CLAUDE.md` and the like                                                                                                                                                                                                                                                              |
| `sandbox.ts`         | The sandbox image's files and the `docker` arguments; starts nothing                                                                                                                                                                                                                                                            |
| `sandbox_disk.ts`    | What the sandbox takes on disk, read from `docker system df` and the person's own directory; `sandboxClearPlan`, `runClearPlan`: what old runs left, as steps a person agrees to                                                                                                                                                |
| `sandbox_kept.ts`    | The note that a run stopped on a record of its own and has not ended: `noteKeptRun`, `keptRuns`, `keptRun`, `forgetKeptRun`, and `keptVolumes` for `sandbox clear`. A note is parsed and every name in it checked; the volume is named again from the repository and the tag                                                    |
| `sandbox_memory.ts`  | What each running container uses, read from `docker stats`, and `sandboxStopPlan`: what stopping them would do                                                                                                                                                                                                                  |
| `egress_proxy.ts`    | `startEgressProxy`: the proxy that lets a sandbox reach only the hosts on a list                                                                                                                                                                                                                                                |
| `opencode_plugin.ts` | `opencodePluginText`: the plugin that calls the hooks from OpenCode                                                                                                                                                                                                                                                             |
| `user_path.ts`       | `addToUserPath`, `removeFromUserPath`: the launchers' folder on the person's own `PATH`                                                                                                                                                                                                                                         |
| `driver.ts`          | `HARNESS_DRIVERS`, `driverCommand`: how each harness is started with nobody there, for the sandbox only. `HARNESS_ACP`: how each is started as an Agent Client Protocol agent. `HARNESS_TRIALS`, `trialCommand`: how each is started for a trial, on the person's own machine and with no flag that skips its permission checks |
| `trial.ts`           | `makeTrialRepository`, `runTrial`: a throwaway repository with a one-phase loop and one harness's hooks and MCP entry, the harness started in it once, and trust in it taken back whatever happens. Starts a real program: only `lilcaddie harness try` calls it, and the tests give it a command that is not a harness         |
| `trial_checks.ts`    | `TRIAL_CHECKS`, `judgeTrial`, `trialPassed`: what a trial looks for in lilcaddie's record of the session, and the sentence said for each outcome. Starts nothing                                                                                                                                                                |
| `acp.ts`             | The package's `./acp` entry: one round of a driven harness over the Agent Client Protocol (`acpRound`, `acpAgent`), on `@agentclientprotocol/sdk`. Loaded only by the command that drives, never by a hook                                                                                                                      |
| `hook_server.ts`     | `startHookServer`, `askHookServer`: answers hooks from a process that stays up, in the sandbox's helper container                                                                                                                                                                                                               |
| `index.ts`           | The package's exports                                                                                                                                                                                                                                                                                                           |

## Two places to install

Every installer here takes a base directory and writes paths relative to it.
For a repository that is its root. For a person it is their home directory
(`userHome()`, which `LILCADDIE_USER_HOME` overrides), with `scope: 'user'`:

| What                   | In a repository                | In the home directory (`user`)                                     |
| ---------------------- | ------------------------------ | ------------------------------------------------------------------ |
| MCP entry, Claude      | `.mcp.json`                    | `.claude.json`                                                     |
| MCP entry, OpenCode    | `opencode.json`                | `.config/opencode/opencode.json`                                   |
| MCP entry, Copilot CLI | `.github/mcp.json`             | `.copilot/mcp-config.json`                                         |
| Hooks, Copilot CLI     | `.github/hooks/lilcaddie.json` | `.copilot/hooks/lilcaddie.json`                                    |
| OpenCode commands      | `.opencode/commands`           | `.config/opencode/commands`                                        |
| Everything else        | the same relative path         | the same relative path                                             |
| Sources for `sync`     | `<root>/.lilcaddie`            | `userDirectory()` (`~/.lilcaddie`), filled by `installSharedFiles` |

To support a harness, give both columns in `mcpEntry`, `hookConfig` and
`targetsOf` (`sync.ts`), and mark a shape `verified` only for the scope it
has been run in. No `user` shape has been run in its harness yet.

`~/.lilcaddie` has a project's layout and is never one: `findProjectRoot`
skips the home directory, or every folder below it would belong to a project
rooted there. Only `flows/shared`'s commands and skills are installed for a
person. A flow's own skills hold one repository's values (its test command),
so they are installed into that repository alone.

Tests never touch the real home directory: `clearLilCaddieEnv()` points
`LILCADDIE_USER_HOME` where nothing can be written, and a test that installs for
the user calls `stubHome()` from `@lilcaddie/testing`.

`flows/` holds the eighteen built-in flows, and `flows/shared/` the gates and
the commands they share. Two phases are written once and placed in each code
flow: the security review (`scripts/flows/security-phase.cjs`) and the
accessibility check (`scripts/flows/accessibility-phase.cjs`), whose gates
stand down for work with no user interface. The visual review
(`scripts/flows/visual.cjs`) is a command and a skill every flow shares; its
header lists the published rules it is written from, and it records evidence
of kind `visual-review`, which the viewer reads (`packages/viewer/src/visuals.ts`;
`apps/cli/src/visual_review.test.ts` holds the two to one form). The commands
a person types to have the agent run one of lilcaddie's own commands for them
(`/lilcaddie-view`, `/lilcaddie-brief`, `/lilcaddie-report`,
`/lilcaddie-doctor`) are in `scripts/flows/person.cjs`; a command only a
person may run gets none, since the agent may not run it. Each flow folder is installed into a project as it is; the root README,
"Flows", says what each does. The flows are driven end to end in
`src/flows.test.ts`.

**Every shipped skill and command is named `lilcaddie-<name>`.** They are
written into people's own harness folders, beside their skills and other
tools', so a bare `feature` would take someone else's name. `named()` in
`scripts/flows/lib.cjs` gives the prefix and `out()` refuses a skill or
command without it; `SHIPPED_PREFIX` in `src/flows.ts` is the same fact for
the TypeScript side, and `flows_generated.test.ts` holds both to it. Loop
names are not prefixed. `earlierName` knows what each file was called
before, so a forced install can take the old ones out.

**The flows are generated.** Everything under `flows/` except
`flows/shared/gates/` is written by `scripts/flows/`, because the flows
share most of their wording: a rule is written once there and each flow says
only how it differs. Never edit a generated file. Change the scripts, then:

```sh
pnpm --filter @lilcaddie/harness flows:generate   # write the flows
pnpm --filter @lilcaddie/harness flows:check      # fail if any file has drifted
```

The same check runs as a test (`src/flows_generated.test.ts`), so a hand edit or a stale file fails
`pnpm verify`. `scripts/flows/generate.cjs` says what each script holds. The
gates in `flows/shared/gates/` are ordinary hand-written source.

A harness runs `lilcaddie hook <harness> <event>` (in `apps/cli`) with its hook
payload on stdin; that command calls `handleHook` and prints the reply.

## How a hook flows

```
harness reaches a lifecycle point (the agent is about to stop, or to edit a file)
  │  runs: lilcaddie hook claude stop          payload as JSON on stdin
  ▼
apps/cli  commands/hooks.ts   reads stdin, calls handleHook
  ▼
handleHook (hooks.ts)
  │  parse the payload (zod; anything unreadable is an empty payload)
  │  projectDirectory: the session's project, unless the hook was called in
  │  another one outside the session's root, or that root holds none
  │  openProject(that folder)
  │
  ├─ session-start  → the status text, as context for the agent
  ├─ prompt         → record what was typed, and the tokens the session has
  │                   used so far (activity "prompt" and "tokens"). For the
  │                   names in it that the code map knows: add where they are
  │                   defined and what was learned about them, at most 6 and
  │                   3, nothing twice in a session (activity "briefing").
  │                   No model is asked and the prompt is never changed.
  ├─ stop           → engine.advance()
  │                     gates failing  → "block": the reason becomes the next prompt
  │                     phase passed   → "block": go on to the next phase
  │                     run ended      → engine.route(); keep working only if a loop started
  │                     escalated      → nothing: the agent may stop
  ├─ pre-tool       → is the file the tool names under a project invariant, with
  │                   no break-glass covering it? or protected in this phase? then deny.
  │                   a shell line holding a command a gate wants observed: deny,
  │                   and give the `lilcaddie observe` line to run instead, with
  │                   lilcaddie named as this repository's hooks run it
  ├─ pre-search     → a search for a name the map knows: add where it is defined
  │                   and used; otherwise point at the map tools, at most 3 times
  │                   in 30 minutes and never once the agent has used one.
  │                   Never refuses or changes the search.
  └─ post-tool*     → logActivity(source: harness)

  session-start, prompt, post-tool and stop also hand the session the
  messages other agents sent it since it last looked (see below)
  ▼
reply shaped for that harness (Claude, Codex and Copilot say "block", Gemini says "deny")
  │  printed as one JSON document on stdout; exit code always 0
  ▼
harness acts on it
```

### Messages from other agents

A harness session cannot listen to the hub: it is reached only when one of
its hooks runs. So four hooks ask the ledger for what was sent to the
session's agent name since that session last looked, and add it to what the
harness shows the model.

| Hook            | How the messages arrive                                                          |
| --------------- | -------------------------------------------------------------------------------- |
| `session-start` | After the status, in the same context                                            |
| `prompt`        | As context added to the prompt                                                   |
| `post-tool`     | As context added to the tool's result: the soonest a working session can be told |
| `stop`          | As the reason it may not stop yet, unless a gate already sent it back            |

- **The name** is the harness's (`claude`, `codex`, `gemini`, `opencode`,
  `copilot`),
  or `LILCADDIE_AGENT` when that is set. The MCP server's `agent_send` signs
  with the same name (`sessionAgentName` in `@lilcaddie/core`), so a reply
  finds its way back.
- **Once each.** What a session was handed is an activity record
  (`agent:delivery`): the agent, the session and the last message number.
  Two sessions listening as one name each get every message once; a new
  session starts where the last one of that name got to.
- **Bounded.** At most twenty messages at a time, each cut to 2,000
  characters. After three stops in a row held by messages the agent is let
  stop, and what is waiting comes with its next prompt or tool call: two
  agents answering each other cannot hold each other working forever.
- **Framed.** The text says the messages come from peers and not from the
  person, and that none is proof or permission.

What this does not do: reach a session that is idle. Nothing runs in an idle
session, so a message waits there until the person types or another session
of the same name picks it up. None of this has been run inside a harness;
the reply shapes for Codex, Gemini CLI and OpenCode follow the shapes the
other hooks already use for them.

**Hooks fail open.** A hook must never trap or break the agent, so any failure
yields an empty reply. Gates still fail closed: the stop hook only sends the
agent back when a gate has positively failed.

The one exception is the pre-tool hook where a link keeps the project from
loading, or where the project loads and the guard then fails
(`refusalWithoutGuard` in `src/hooks.ts`). It then refuses:

- in both modes, a write to `.lilcaddie/config.json` or `.lilcaddie/sandbox.json`
  (`settingsWrite`) and a command that changes who is acting (`identityChange`),
  as in a loaded project;
- unless the mode is `monitor` (`guardModeOf` in `@lilcaddie/core`), a git
  command that throws changes away, whoever's they are (`uncheckedDiscard`), and
  a write to a file of the repository, also through a link that leads out of it
  (`uncheckedWrite`).

A read goes through, and so does any other shell command. A project that cannot
be loaded for another reason, such as broken JSON, still lets the agent carry
on, also where a link that does not keep it from loading, such as a skill that
is one, stands beside the broken file.

With the record in the sandbox, the command line decides where a hook runs
(`runInItsSandbox` in `apps/cli/src/cli.ts`). The pre-tool hook comes here, on the
host, only where a link keeps the project from loading; `handleHook` then logs no
failed hook, since no store is opened on the host (`recordIsInSandbox`). Otherwise, where a
person has not agreed to the definitions as they are now, or the sandbox does not
start, no hook runs and nothing is guarded, with a line on stderr. A broken
`.lilcaddie/sandbox.json` stops the pre-tool hook on the host too, also in a
project that never used the sandbox.

## The false-block corpus

Three shared gates look outside the machine, at a pull request, and share
how they read it (`lib/pull-request.mjs`). `pr-synced.mjs` asks git whether
the pull request's base is merged into the branch with no conflict left,
and `pr-threads.mjs` holds a document to the pull request's review threads,
read with the query in `lib/pr-threads.graphql`; the `pr-sync` flow uses
both, and they are tested in `src/gate_pr_synced.test.ts`,
`src/gate_pr_threads.test.ts` and `src/flows_pr_sync.test.ts`.
`pr-ready.mjs` runs two
read-only commands from its options, GitHub's `gh pr view` and `gh pr
checks` unless told, and decides from the JSON they print, never from an
exit code. `lib/answers.mjs` finds that JSON among the other lines a tool
prints (`jsonAnswer`) and puts outside text on one bounded line (`shown`).
Whatever it cannot read is reported as not judged (`evaluated: false`), so
a missing tool never fails correct work. The `pr-sync` flow ends on it;
in any other loop a person adds the phase. Its tests (`src/gate_pr_ready.test.ts`) call it with recorded
answers, and set the pause between looks with an `intervalMs` option that
exists for them: a loop file has no reason to set it.

`detector.mjs` runs an outside detector the loop file names and judges the
SARIF 2.1.0 report it writes to a file. `lib/sarif.mjs` is the one SARIF
reader (`readSarif`, `looksLikeSarif`): it checks every shape by hand,
because a gate file is copied into a repository and can import nothing but
Node's own modules and `./lib/`, and gives back plain results with their
levels. A gate that needs SARIF uses it; none parses a report itself. The
gate hands its findings to the engine one by one, so waivers apply to them,
and anything that is not a finding (no report, an unreadable one, a
detector that says it failed) is not judged. It is tested in
`src/gate_detector.test.ts`, against a script that stands in for a
detector, and in `src/gate_detector_engine.test.ts`, judged by the engine
with waivers. No shipped loop names it.

`citations-resolve.mjs` holds a document to the places it cites. It reads each
`path:line` in code marks outside code blocks (ranges, lists of lines and
columns too) and fails when the file has no such line, or when git has never
held the file. It runs git only for a path that is not there as written, to
find a shortened path or a deleted file, and is not judged when git cannot
run, fails or takes longer than a minute: it then names the paths it was
looking for. Where there is no git repository it judges by the disk alone. A
path whose first folder is a host name (`registry.local/app.web:2`) and no
folder here is not held against the work.
A finding whose code has since been removed is cited by its path with no line.
The review phases (`withRework` in `scripts/flows/lib.cjs`), the investigations
of the feature, migration, tech-debt and spike flows and the security findings
name it. It is tested in `src/gate_citations_resolve.test.ts`.

`findings-answered.mjs` reads a review document for the engine to remember.
It takes the findings from the table rows of the "Findings" section (id
first, severity second, the problem from the column headed "Problem") and
hands them back as `review`, which the engine keeps in the event of the
judging. On a later visit the engine gives it the findings kept before
(`context.earlierFindings()`), and it fails until each has a line under
"Earlier findings" saying `closed` or `open` and why, and fails an approving
verdict while one first kept as Critical or Important is answered open. It
also fails on two rows with one id, a severity that is not one of the three,
more than 200 findings, and a review that sends the work back with no finding
row, since nothing would then be kept. A review that fails for its table is
still kept by the rows that can be read (a known severity, an id of at most
20 characters, the first row of each id, up to 200), so that work sent back
by a badly written review still leaves the next one findings to answer. Whether a finding is really closed is
the reviewer's word; the gate does not check it. The review phase of the
feature, task, bug, migration, security and tech-debt flows names it
(`withRework` in `scripts/flows/lib.cjs`). It is tested in
`src/gate_findings_answered.test.ts`, with the earlier findings given by
hand, in `src/gate_findings_answered_engine.test.ts`, judged by the engine
through two and three visits, and in `src/flows_finding_ids.test.ts`.

A gate that blocks correct work is worse than one that misses a fault: it
sends the agent to fix what is right, and people stop trusting it.
`fixtures/false-blocks/` holds work that was correct and that a shared flow
gate must therefore pass, one JSON file per case, and
`src/false_blocks.test.ts` runs them all. When a gate is found blocking
correct work, the input goes there in the same change that fixes the gate,
and it is never removed. `fixtures/false-blocks/README.md` has the format.

## How sync flows

```
`definitions`, as they were read      none given: .lilcaddie/ on the disk
            │                              │
            └──────── readSources ─────────┘      skills/<name>/** and commands/<name>.md:
                          │                       names checked, commands parsed,
                          │                       binary files refused; from definitions,
                          │                       a link refused by name
                          ▼
                   plan(sources, harnesses)       every target file and its content
                          │
          compare each with the disk and .lilcaddie/sync.lock.json
                          ▼
   current · missing · stale · edited · foreign · orphan
                          │
     --check ─► report, exit 2 if anything is not current; write nothing
                          │
     edited or foreign, and no --force ─► E_SYNC_CONFLICT; write nothing
                          │
                          ▼
     write targets, remove orphans, then write the lockfile last
```

A skill or a command becomes what every session in a harness is told, so the
command line writes out a repository's own only once a person has agreed to
its definitions (`lilcaddie trust`; inside the sandbox nobody is asked), and
gives `syncHarnesses` the very definitions that were checked, as the option
`definitions`. The text comes from that one reading: a file changed on the
disk after it is not written out. `sync --check`, which writes nothing, needs
no agreement.

The first link at or below `.lilcaddie/skills` or `.lilcaddie/commands` in those
definitions is refused by its own name (`E_INVALID_DEFINITION`), before anything is
compared or written: a whole folder, a folder inside a skill, or one file. Nothing
behind a link is read, so all that was written out of it would seem left over.
`sync --check` refuses it too. `lilcaddie sync` without `--check` asks first whether
a person agreed, which nobody can have while there is a link, so it stops there.
Inside the sandbox, where nobody is asked, the link is refused here.

Without the option the folder on the disk is read, and a link in it is passed
over or followed, not refused: that is for lilcaddie's own flows in the home
directory, and for the throwaway copy in which a finished run's work is measured again.

The lockfile is what makes "ours" a fact. A file sync wrote and nobody
touched may be replaced or removed; anything else stops the sync.

## Installing commands from agents.toml

```
agents.toml  [[commands]]            readAgentsToml: strict for lilcaddie's tables,
        │                            loose for everything dotagents owns
        ▼
parseCommandSource → distrust        every command, before any network
        ▼
fetchAll                             a local folder, or one shallow git fetch per
        │                            repository and ref, read with no working tree
        ▼
compare with .lilcaddie/commands/ and commands.lock.json
        │   edited or foreign, and no --force → E_SYNC_CONFLICT; nothing written
        ▼
write commands, remove undeclared ones lilcaddie installed, write the lock last
```

From there a command is an ordinary file in `.lilcaddie/commands/`, and
`syncHarnesses` writes it out. Nothing fetched is ever executed.

## Installing hooks

`installHooks` merges `hookConfig`'s entries into the harness's settings file:
it adds what is missing, brings the matcher of lilcaddie's own entries up to
date, keeps every other key in the order the user wrote it, and changes
nothing the second time. `uninstallHooks` removes entries
whose command ends in `hook <harness> <event>`, whatever lilcaddie was invoked
as. Both refuse inside an agent process, and both leave a file they cannot
read as a JSON object exactly as it was.

An entry has one of two shapes, and both installers read either: a list of
hooks inside it (Claude Code, Codex, Gemini CLI), or the command on the
entry itself (Copilot CLI). Copilot CLI's file is lilcaddie's own
(`ownFile`), so it is written with the `version` its documentation asks for
and removed when the last of lilcaddie's entries leaves it and nothing else
is there. Its payloads are in camel case; `parsePayload` in `hooks.ts`
reads them as the names the other harnesses use. `copilot.test.ts` holds
all of this.

**To support another harness:** add it to `HARNESS_IDS` in `@lilcaddie/shared`.
The compiler then points at every `switch` that needs a case — the reply
shapes in `hooks.ts`, the settings in `config.ts` and the layout in
`sync.ts`.

Every hook has run inside Claude Code and none in any other harness, Copilot
CLI included; see
`docs/ARCHITECTURE.md` §8 for what is and is not established.
