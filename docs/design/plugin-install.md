# Installing lilcaddie into Claude Code as a plugin

**Status: the plugin was built on 2026-12-21; [What was built](#what-was-built)
says how it differs from this design. The npm package carries it from 0.1.9;
there is no marketplace yet.** The rest is the design as proposed on 2026-12-18, when a hand-made
copy of the plugin was tried in Claude Code 2.1.337 on Windows the same
day; [What was tried](#what-was-tried) says what passed and what did not.
The claims about lilcaddie were read from the code
at `origin/develop` (`c96779f`) and are cited by `path:line`. The claims
about Claude Code were read from its documentation on 2026-12-18 and are
cited by page; the pages are listed [at the end](#pages-read). Where
something is a guess, or was not checked, it says so.

## What was built

The npm package is the plugin, as proposed. `apps/cli/scripts/stage.mjs` lays
out what is published in `apps/cli/npm/`, before every `pnpm pack`, so the
release workflow did not have to change. The differences:

- **How lilcaddie knows it runs from the plugin.** The design looked for a
  `.claude-plugin/plugin.json` beside `dist/`. A globally installed package
  has that file too, since it is the same package. The plugin instead starts
  a program of its own, `dist/lilcaddie-plugin.js`, and the name of the
  program that was started is what tells the two apart. That program also
  checks that `better-sqlite3` loads before anything else does.
- **Why the dependencies were not installed** (question 4 of
  [What was tried](#what-was-tried)): Claude Code's loading reference, read
  on 2026-12-21, says it skips the install when `package.json` and the
  lockfile do not list the same dependencies.
- **A command and a skill of one name**: the plugin ships only the skill,
  which is a slash command too. That is `/lilcaddie:help`.
- **The launchers are not rewritten at session start**, which question 5 asks
  the owner about. `/lilcaddie:update` rewrites them, and `doctor` reports one
  whose version is gone.
- **What has to outlive a version** (a command written into a loop, git's
  commit step) names the launcher, not the plugin's folder.
- **`setup` from the plugin refuses** `--project`, `--hooks`, another harness
  and a sandboxed repository, each of which would write the plugin's folder
  for this version into a settings file.
- **The hook runner does not look for `.orphaned_at`**; only the server does.
- **The harness trial has no plugin mode**, and CI does not run
  `claude plugin validate`.

Tried on Windows with Claude Code 2.1.337, in a separate configuration folder,
from a registry on the same machine that served the packed file: the npm
source installed with its two dependencies in 11 seconds, an update from one
version to the next left `.orphaned_at` in the old folder, and
`claude plugin validate --strict` passed. In headless sessions the hooks
stood aside for the ones already in the person's settings; with only the
plugin there, the session-start hook gave the session its run, the stop hook
judged nothing because nobody had agreed to the definitions, and the
plugin's server answered about the session's repository. `setup` and `doctor`
ran from the installed copy. Not tried: `trust` and a gated run from the
plugin, `/reload-plugins`, an interactive session, macOS, Linux, and an
install from npm itself.

## What it is for

A competitive review on 2026-12-18 found that the most adopted process
tools install in one line as a harness plugin, and that adoption follows
ease of install more than depth of design. lilcaddie's first run is six to
eight steps, two of which only a person may type.

The request: install lilcaddie into Claude Code in one step, as a plugin
from a marketplace, without writing its files twice and without giving up
`trust`, which is what separates lilcaddie from a bundle of unreviewed hook
scripts.

## The recommendation in short

1. **The plugin is the npm package.** The published `lilcaddie` package
   gains five generated things (a manifest, a hooks file, an MCP file, and
   the commands and skills it already ships, in a plugin's layout) and a
   lockfile. A small marketplace file points at that package by exact
   version. There is one artifact and one version number.
2. **The plugin does not need a global install.** Claude Code copies the
   package into its own cache and installs its one dependency there. The
   hooks and the MCP server run from that copy.
3. **`trust` stays a person's, at a terminal, once per repository.** The
   plugin removes `npm install -g`, `lilcaddie install` and the person-only
   hook install. It does not remove `trust`.
4. **An upgrade never changes a running copy.** Each plugin version has a
   folder of its own, so the "server is older than the lilcaddie on disk"
   refusal does not happen. A quieter problem takes its place, and the
   design names a fix.
5. **The experiment that decides whether 1 and 2 hold was run on
   Windows, and they hold, with one change**: the published `package.json`
   must stop listing development dependencies. See
   [What was tried](#what-was-tried).

## What lilcaddie writes for Claude Code today

### `lilcaddie install`: your own settings, for every repository

`install` calls `installForUser` (`apps/cli/src/commands/install.ts:110`),
which does four things (`apps/cli/src/commands/wiring.ts:175-263`):

| What                     | Where                                                             | From                                                                                                                                                                                                       |
| ------------------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ten commands, two skills | `~/.lilcaddie/`, then `~/.claude/commands` and `~/.claude/skills` | The package's `flows/shared` folder (`packages/harness/src/user_install.ts:73-88`), copied, then written out by `sync` in Claude Code's layout (`packages/harness/src/sync.ts:157-162`)                    |
| Two launchers            | `~/.lilcaddie/bin/lilcaddie`, `lilcaddie-mcp`                     | Each starts `node` on the built script by its full path (`packages/harness/src/user_install.ts:216-225`)                                                                                                   |
| The MCP entry            | `mcpServers.lilcaddie` in `~/.claude.json`                        | `{command, args}` (`packages/harness/src/config.ts:185-192`); the command is `node` and the full path of the built server (`apps/cli/src/self.ts:36-42`)                                                   |
| Five hooks               | `hooks` in `~/.claude/settings.json`                              | `SessionStart`, `UserPromptSubmit`, `Stop` and two `PreToolUse` entries (`packages/harness/src/config.ts:57-72`); each runs `node "<full path>" hook claude <event>` (`packages/harness/src/config.ts:54`) |

Two more hooks, which record every tool call, are written only when asked
for (`packages/harness/src/config.ts:73-78`,
`packages/harness/src/install.ts:139-144`).

Installing hooks is refused inside an agent process
(`packages/harness/src/install.ts:53-64`), so `install` run by an agent
leaves them out and names the command a person runs
(`apps/cli/src/commands/wiring.ts:116-121`).

### `lilcaddie setup`: one repository

`setup` runs `install` first unless `--project` is given
(`apps/cli/src/commands/setup.ts:351-357`, `docs/GUIDE.md:662-663`). Then,
in the repository:

1. creates `.lilcaddie/` with an example loop and two flows
   (`apps/cli/src/commands/setup.ts:322-332`)
2. creates or extends `agents.toml` (`apps/cli/src/commands/setup.ts:333`)
3. installs the commands `agents.toml` declares
   (`apps/cli/src/commands/setup.ts:397-401`)
4. writes the repository's own skills and commands to `.claude/skills` and
   `.claude/commands`, **only if a person has agreed to its definitions**
   (`apps/cli/src/commands/setup.ts:402-414`)
5. builds the code map and the application profile
   (`apps/cli/src/commands/setup.ts:415`)
6. puts lilcaddie's block into `CLAUDE.md`
   (`apps/cli/src/commands/setup.ts:416`)

With `--project` the MCP entry goes to `.mcp.json` and the hooks to
`.claude/settings.json` in the repository instead
(`packages/harness/src/config.ts:59`, `packages/harness/src/config.ts:187`).

### `lilcaddie sync` and `lilcaddie update`

`sync` reads `.lilcaddie/skills` and `.lilcaddie/commands` and writes them
out for each harness, keeping a lockfile of what it wrote so that it never
replaces a file it does not own (`packages/harness/src/sync.ts:335-466`).
For Claude Code a command is copied as it is and a skill folder is copied
whole (`packages/harness/src/sync.ts:150-162`).

`update` refreshes all of the above after an upgrade: your own
installation if there is one, the repository's MCP entry and hooks where
they exist, installed flows, skills and commands, the code map and the
context files (`apps/cli/src/commands/update.ts:59-151`).

### What only a person may do

- `trust`: the command is marked human-only
  (`apps/cli/src/commands/approval.ts:204-209`) and is refused when nobody
  is at a terminal (`apps/cli/src/cli.ts:563-570`). What is agreed to is a
  hash of the repository's definitions, kept in `~/.lilcaddie/trusted.json`
  (`packages/core/src/project/trust.ts:27-39`,
  `packages/core/src/project/trust.ts:84-86`). A change to any of those
  files is asked about again (`packages/core/src/project/trust.ts:219-221`).
- Installing or removing hooks (`packages/harness/src/install.ts:53-64`).
- Putting the launchers' folder on the `PATH`
  (`apps/cli/src/commands/install.ts:108`).

`doctor` is not a person's: it only reads, and it has a slash command
(`apps/cli/src/commands/doctor.ts:366-374`,
`packages/harness/flows/shared/commands/lilcaddie-doctor.md`).

## The steps today

From a machine with Claude Code and nothing else, to a first run held by a
gate, following `docs/GUIDE.md:473-482` and `docs/GUIDE.md:625-691`:

| #   | Step                                                        | Who                                                              |
| --- | ----------------------------------------------------------- | ---------------------------------------------------------------- |
| 1   | Install Node 22.18 or newer                                 | The person                                                       |
| 2   | `npm install -g lilcaddie`                                  | The person (an agent should not install programs)                |
| 3   | `lilcaddie install`                                         | **Only a person**, for the hooks. Can be skipped: step 4 does it |
| 4   | In the repository: `lilcaddie setup`                        | **Only a person**, if step 3 was skipped; otherwise an agent may |
| 5   | `lilcaddie trust`, after reading what it lists              | **Only a person**                                                |
| 6   | `lilcaddie doctor`                                          | Anyone. A check, not a requirement                               |
| 7   | Start, or restart, Claude Code so the server and hooks load | The person                                                       |
| 8   | `/lilcaddie-feature <idea>`, or `lilcaddie start … --goal`  | The person                                                       |

That is six steps at the least (1, 2, 4, 5, 7, 8) and eight at the most.
Two can only be typed by a person: the one that installs hooks (3 or 4)
and `trust` (5). **How long this takes has not been measured**, here or
anywhere.

## What Claude Code offers

- **A plugin is a folder.** Its default layout is `skills/`, `commands/`,
  `hooks/hooks.json` and `.mcp.json` at its root, with an optional manifest
  at `.claude-plugin/plugin.json` whose only required key is `name`
  ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference.md)).
- **Its hooks file has the shape of `hooks` in `settings.json`**, under a
  top-level `"hooks"` key, so that an existing settings hook can be copied
  in unchanged
  ([components](https://code.claude.com/docs/en/plugins/components.md)).
  That is the shape lilcaddie already writes.
- **Its `.mcp.json` has the shape of a project's `.mcp.json`**
  ([components](https://code.claude.com/docs/en/plugins/components.md)).
  That is also what lilcaddie already writes.
- **`${CLAUDE_PLUGIN_ROOT}`** is the plugin's installed folder. It is
  substituted in hook commands and in an MCP server's `command`, `args`
  and `env`, and exported to both processes
  ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference.md)).
- **Everything is named under the plugin.** A skill or command is
  `/<plugin>:<name>`; the server is `plugin:<plugin>:<server>` and its
  tools are `mcp__plugin_<plugin>_<server>__<tool>`
  ([components](https://code.claude.com/docs/en/plugins/components.md)).
- **A marketplace is one JSON file**, `.claude-plugin/marketplace.json`,
  with a name, an owner and a list of plugin entries. An entry's `source`
  may be a folder in the same repository, a git repository, a zip archive
  with a SHA-256 pin, or **an npm package at a version**
  ([marketplace reference](https://code.claude.com/docs/en/plugins/marketplace-reference.md)).
- **An npm source is fetched with the person's npm client, and no install
  script of the package runs**
  ([marketplace reference](https://code.claude.com/docs/en/plugins/marketplace-reference.md)).
- **Claude Code installs a plugin's Node dependencies itself** when the
  plugin's root has a `package.json` and an npm lockfile: registry packages
  only, exact versions, no lifecycle scripts, a 60-second limit. For an
  npm-source plugin the lockfile must be `npm-shrinkwrap.json`
  ([loading reference](https://code.claude.com/docs/en/plugins/loading.md)).
- **A person adds a marketplace and installs from it in one line**, in a
  session or from a shell:
  `/plugin install <plugin> --marketplace <owner>/<repo>`. In a session
  this needs Claude Code v2.1.275 or later
  ([install](https://code.claude.com/docs/en/plugins/install.md)).
- **Each installed version has a folder of its own**,
  `~/.claude/plugins/cache/<marketplace>/<plugin>/<version>/`. On an update
  the previous folder is marked `.orphaned_at` and removed after 14 days,
  unless a session still uses it
  ([loading reference](https://code.claude.com/docs/en/plugins/loading.md)).
- **Third-party marketplaces do not update by themselves** unless the
  person turns that on; a running session keeps the previous version's
  hooks and server until `/reload-plugins`
  ([loading reference](https://code.claude.com/docs/en/plugins/loading.md)).
- **A plugin's hooks and servers run with the person's full permissions,
  outside the sandbox**, and Claude Code tells people to read a plugin
  before installing it
  ([security](https://code.claude.com/docs/en/plugins/security.md)).

## The design

### What the plugin contains

The plugin is named `lilcaddie`. Its root is the root of the published npm
package, which today ships `dist/` and nothing else
(`apps/cli/package.json:31`). It gains:

| File                         | Content                                                                                   | Generated from                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `.claude-plugin/plugin.json` | `name`, `version`, `description`, `author`, `homepage`, `repository`, `license`           | `apps/cli/package.json`                                                                           |
| `hooks/hooks.json`           | The five hooks, each `node "${CLAUDE_PLUGIN_ROOT}/dist/lilcaddie.js" hook claude <event>` | `hookConfig('claude', …)` (`packages/harness/src/config.ts:46-81`)                                |
| `.mcp.json`                  | `mcpServers.lilcaddie`: `node` with `${CLAUDE_PLUGIN_ROOT}/dist/lilcaddie-mcp.js`         | `mcpConfig('claude', …, 'project')` (`packages/harness/src/config.ts:243-262`)                    |
| `commands/*.md`              | The ten shared commands                                                                   | `flows/shared/commands`, through the mapping `sync` uses (`packages/harness/src/sync.ts:150-162`) |
| `skills/*/SKILL.md`          | The two shared skills                                                                     | `flows/shared/skills`, the same way                                                               |
| `npm-shrinkwrap.json`        | `better-sqlite3` and its one dependency, at exact versions                                | The workspace's lockfile, at release                                                              |

It does **not** contain a flow's skills or a repository's commands. Those
hold one repository's values and are covered by that repository's trust
(`docs/GUIDE.md:588-591`, `docs/GUIDE.md:2858-2865`), so `sync` goes on
writing them into the repository after `trust`, as now.

It has no `bin/` folder, no monitors and no code that runs at install. The
whole of what runs is five hook entries and one server, all the same
program. That is worth saying on the plugin's page, because the criticism
this work answers is of frameworks whose hook scripts had to be counted.

### How it is generated

The rule is that nothing is written twice. The hooks, the MCP entry, the
commands and the skills each already have one function that produces
them. The plugin's files are those functions' output, written to a folder
instead of to a settings file:

- A new function in `packages/harness`, beside `sync.ts`, returns the
  plugin's files as a map of path to content. It calls `hookConfig`,
  `mcpConfig` and the reader `install` already uses for the shared files.
  It writes nothing.
- The CLI's bundle step, which already copies the flows into `dist/`
  (`apps/cli/scripts/bundle.mjs:26-29`, `apps/cli/scripts/bundle.mjs:115`),
  writes that map into the package root.
- The manifest's `version` is the package's. Claude Code computes no
  version for an npm source, so without it the plugin would never update
  ([loading reference](https://code.claude.com/docs/en/plugins/loading.md)).

The marketplace file is the one thing written by hand, once: a name, an
owner and one entry.

```json
{
  "name": "lilcaddie",
  "owner": {"name": "…"},
  "plugins": [
    {
      "name": "lilcaddie",
      "source": {"source": "npm", "package": "lilcaddie", "version": "0.1.7"}
    }
  ]
}
```

Its `version` is the last one published. A test holds it to
`apps/cli/package.json`, as one already holds `mise.toml` to
`package.json`.

### How it is tested

1. **Equal by construction.** A unit test asserts that the plugin's
   `hooks/hooks.json` holds exactly the events and commands `hookConfig`
   returns, and its `.mcp.json` exactly what `mcpConfig` returns, with only
   the program's path differing.
2. **Not stale.** A check like the existing `flows:check` fails when the
   generated files on disk differ from what the generator returns.
3. **Valid to Claude Code.** `claude plugin validate --strict <folder>` is
   the check its documentation calls authoritative
   ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference.md)).
   It needs Claude Code where the check runs. Whether CI should have it is
   a question for the owner, below.
4. **Run for real.** `claude --plugin-dir <folder>` loads a plugin for one
   session without installing it
   ([install](https://code.claude.com/docs/en/plugins/install.md)). The
   existing harness trial (`packages/harness/src/trial.ts`) gains a mode
   that loads the plugin that way, in the sandbox, and checks what it
   checks today: every hook fired, a stop was sent back, the run completed.
5. **Installed for real, once per release**, from the marketplace, on a
   machine with no global lilcaddie. This is the step that proves the
   dependency install; it cannot be done before a version is published.

### How the server and hooks are found

By `${CLAUDE_PLUGIN_ROOT}`, and never by name on the `PATH`.

Today's settings name the built scripts by their full path
(`apps/cli/src/self.ts:25-45`), and `doctor` reports hooks that call
`lilcaddie` by name on a machine where it is not on the `PATH` as a
problem (`apps/cli/src/commands/doctor.ts:268-273`). The plugin keeps the
full-path rule: Claude Code fills in the folder.

The program needs one package that cannot be bundled: `better-sqlite3`,
which is native (`apps/cli/scripts/bundle.mjs:58`,
`apps/cli/package.json:52`). The version in use ships its prebuilt
binaries inside the package and has no install script
(`pnpm-workspace.yaml:37-41`). That is exactly the case Claude Code's
scripts-off dependency install can handle, so the plugin should work with
no bootstrap code of its own.

**The plugin should not require the global package.** Requiring it would
keep two of the steps this work exists to remove, and would bring back the
question of which of two copies a hook runs. A person who also wants
`lilcaddie` in their own terminal by name can still install it; see
[Both installed](#both-installed).

Two things about this were unproven when the design was written. Both
were tried ([What was tried](#what-was-tried)):

- **The automatic install does not accept the published package as it
  is.** Its `package.json` lists development dependencies, some of them
  workspace packages (`apps/cli/package.json`). With them present, Claude
  Code installed nothing and said nothing. With them removed, it installed
  `better-sqlite3` and the program ran. So the package that is published
  must carry no `devDependencies`: the release strips them from the copy
  it packs.
- **The server's working directory is the repository.** The server reads
  the repository from `process.cwd()` (`apps/mcp/src/bin.ts:14`), and when
  Claude Code started it for the plugin that was the session's folder.
  `CLAUDE_PROJECT_DIR` was set to the same folder. Nothing needs to
  change.

### What the person is still asked, and when

**`trust`: once per repository, and again when its definitions change.**
Nothing about this changes. The plugin makes hooks and tools present in
every repository, and in one that nobody has agreed to, the tools and the
stop hook refuse and run nothing, as now (`docs/GUIDE.md:2853-2856`,
`apps/mcp/src/bin.ts:15`, `apps/mcp/src/bin.ts:35`).

The plugin is what the person agreed to by installing it: lilcaddie's own
program, commands and skills, the same for everyone. `trust` covers what a
repository adds: its loops, gates, skills and commands
(`packages/core/src/project/trust.ts:27-39`). The two do not overlap, and
the plugin's page should say which is which.

The practical difficulty is that `trust` needs a terminal, and after a
plugin install there is no `lilcaddie` on the person's `PATH`. Proposed:

- `setup`, when it runs from inside a plugin, writes the two launchers to
  `~/.lilcaddie/bin` as `install` does. Writing them is not restricted to
  a person; only the `PATH` change is
  (`packages/harness/src/user_install.ts:245-281`,
  `apps/cli/src/commands/install.ts:108`).
- `setup` then prints the one line to type:
  `~/.lilcaddie/bin/lilcaddie trust`.
- Because a launcher names a script by full path
  (`packages/harness/src/user_install.ts:216-225`) and the plugin's folder
  changes with each version, the session-start hook rewrites launchers
  that name an earlier version's folder.

**`doctor`: nobody has to type it.** It becomes the last thing the setup
command does, and stays available as a slash command. It has to learn
about the plugin, or it will report a correctly installed plugin as two
problems: no MCP entry in `~/.claude.json`
(`apps/cli/src/commands/doctor.ts:257-262`) and no hooks
(`apps/cli/src/commands/doctor.ts:285-289`).

**Setting a repository up** is asked for, never done unasked. A new shared
command, `/lilcaddie:setup`, has the agent run `setup` from the plugin's
folder. `setup` must then leave the wiring alone: when the running script
is inside a plugin (a `.claude-plugin/plugin.json` beside its `dist/`), it
skips `installForUser`, so no second MCP entry or second set of hooks is
written to the person's settings
(`apps/cli/src/commands/setup.ts:351-357`). In a repository that is not
set up, the hooks stay silent, as now
(`packages/harness/src/hooks.ts:1455`, `docs/GUIDE.md:593-595`).

### How an upgrade works

Today a rebuilt or upgraded lilcaddie changes the files a running server
was started from. The server notices, because it hashes its own folders
(`apps/mcp/src/bin.ts:25-31`, `apps/mcp/src/build.ts:10-29`), and refuses
every call with `E_STALE_SERVER` until the person reconnects it
(`apps/mcp/src/build.ts:43-56`). The guide tells people to close their
sessions before upgrading (`docs/GUIDE.md:729-735`).

Under the plugin:

1. The owner publishes a version and the marketplace file names it.
2. The person updates: `/plugin marketplace update lilcaddie`, then
   `claude plugin update lilcaddie@lilcaddie`, or turns automatic updates
   on for the marketplace.
3. Claude Code copies the new version into a new folder. **The old folder
   is not changed**, so a running server's hash still matches and it does
   not refuse. Nothing is overwritten while in use, which also removes the
   Windows problem of a running copy holding its files.
4. A running session keeps the old hooks and the old server until
   `/reload-plugins`, or until it is restarted. On reload the server's
   configuration has changed, because its path has, so Claude Code
   reconnects it
   ([components](https://code.claude.com/docs/en/plugins/components.md)).

The problem that takes the refusal's place: a session left open goes on
running the old version without saying so, and it may open a record that
a newer version, in another session, has already brought up to date. An
older lilcaddie opening such a record has not been tried
(`docs/GUIDE.md:765-770`).

Proposed fix: the server and the hook runner treat an `.orphaned_at` file
in their own plugin folder as "a newer version is installed", and answer
with the existing `E_STALE_SERVER` refusal, its hint changed to name
`/reload-plugins`. Claude Code writes that file on every update. The
build hash ignores it, because it reads code files only
(`apps/mcp/src/build.ts:8`).

After an upgrade a repository still needs `update`, for its flows, its
written-out skills and its context file (`docs/GUIDE.md:745-763`). That
becomes `/lilcaddie:update`. Where the upgrade added files to an installed
flow, the definitions have changed, so `trust` is asked again
(`docs/GUIDE.md:2866-2869`). That is correct and should be said plainly in
the release notes of any version that changes a flow.

### Both installed

A person may have run `lilcaddie install` and also install the plugin.
Every hook would then run twice, and a stop judged twice uses two of a
phase's attempts (`apps/cli/src/commands/wiring.ts:70-74`). The server
would appear twice under two names.

Proposed: a hook started from a plugin does nothing when the person's own
settings already hold lilcaddie's hooks, and says so once at session
start. `doctor` reports both being present, as it already does for hooks
in two places (`apps/cli/src/commands/doctor.ts:274-279`), and names
`lilcaddie uninstall` as the fix. `lilcaddie install` says the same when
it finds the plugin.

## The steps, before and after

| #   | Today                       | Who             | With the plugin                                                | Who                     |
| --- | --------------------------- | --------------- | -------------------------------------------------------------- | ----------------------- |
| 1   | Install Node 22.18 or newer | Person          | The same. npm must be on the `PATH` too                        | Person                  |
| 2   | `npm install -g lilcaddie`  | Person          | `/plugin install lilcaddie --marketplace willcooley/lilcaddie` | Person                  |
| 3   | `lilcaddie install`         | **Person only** | Gone                                                           |                         |
| 4   | `lilcaddie setup`           | **Person only** | `/lilcaddie:setup`, which ends with `doctor`                   | Person asks, agent does |
| 5   | `lilcaddie trust`           | **Person only** | `~/.lilcaddie/bin/lilcaddie trust`                             | **Person only**         |
| 6   | `lilcaddie doctor`          | Anyone          | Gone: part of step 4                                           |                         |
| 7   | Restart Claude Code         | Person          | Gone: the install reloads plugins                              |                         |
| 8   | `/lilcaddie-feature <idea>` | Person          | The same                                                       | Person                  |

Six to eight steps become five. Two that only a person may type become
one, and that one is `trust`. Whether step 2 is truly one line with no
confirmation depends on the person's Claude Code version (v2.1.339 or
later for no confirmation,
[install](https://code.claude.com/docs/en/plugins/install.md)).

## What was measured, and what was not

| Measure                                  | Value                                                                                                                 |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Steps today                              | 6 to 8; 2 a person's only                                                                                             |
| Steps with the plugin                    | 5; 1 a person's only                                                                                                  |
| Hook entries the plugin adds             | 5, all one program (`packages/harness/src/config.ts:63-72`)                                                           |
| Commands and skills it adds              | 10 and 2 (`packages/harness/flows/shared/`)                                                                           |
| Size of what the package ships           | 31.8 MB in 358 files, packed from a build of `c96779f`; the packed file is 5.3 MB                                     |
| Size of the installed dependencies       | 26.9 MB in 88 files: `better-sqlite3` 13.2.0, with prebuilt binaries for every platform, and `node-addon-api`         |
| Size of the plugin once installed        | 58.7 MB                                                                                                               |
| Time for Claude Code to install it       | 3 seconds from a folder on the same disk, the dependency install included; not timed from npm                         |
| Time one hook takes                      | 268 to 355 ms, median 316 ms, over 14 runs in one session, half the plugin's copy and half the globally installed one |
| **Time to a first gated run**            | **Not measured**, before or after                                                                                     |
| **Whether the plugin installs and runs** | **Yes on Windows**, hand-made, from a local marketplace; not from npm, and not on macOS or Linux                      |

To measure the time: in a fresh container with Node and Claude Code, time
each path from the first command to the first `retry: Gates failed` line
of the example loop (`docs/GUIDE.md:797-808`), three times each, and
report the steps a person typed.

## What was tried

On 2026-12-18, on Windows 11 with Node 24.7 and Claude Code 2.1.337. The
package was packed with `pnpm pack` from a build of `c96779f`, and the
plugin's files were added to the unpacked copy by hand, in a scratch
folder. Nothing in this repository was changed and nothing was published.
The marketplace installs went into a separate, empty Claude Code
configuration folder (`CLAUDE_CONFIG_DIR`), so the machine's own settings
were not touched. The numbers below are those of the list under
[What to try first](#what-to-try-first).

| #   | Question                                                      | Result                                                                                                                                                                                                                                                                                                                       |
| --- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Does it load and validate?                                    | **Yes.** `claude plugin validate` passed. With `--strict` it failed on one warning, a missing `author`, which the hand-made manifest left out.                                                                                                                                                                               |
| 2   | Does every hook fire, and does the server answer here?        | **Yes.** In one short session started with `--plugin-dir` in a throwaway repository, all seven hook entries ran and exited 0, and the plugin's `loop_status` answered about that repository ("No .lilcaddie directory found at or above" its path). The working directory of each hook and of the server was the repository. |
| 3   | Does the scripts-off install give a working `better-sqlite3`? | **Yes, on Windows.** `claude plugin install` from a local marketplace made `node_modules` with the two packages; the program ran from the cache and SQLite opened. macOS and Linux were not tried.                                                                                                                           |
| 4   | Does it still do so with the published `devDependencies`?     | **No.** The same folder with the `devDependencies` that `pnpm pack` leaves in `package.json` was installed and reported as installed, with no `node_modules` and no warning from `claude plugin install` or `claude plugin list`. Its hooks and server would fail at first use.                                              |
| 5   | A command and a skill of the same name?                       | Both `lilcaddie-help` files are listed by `claude plugin details`. A session shows one name, `lilcaddie:lilcaddie-help`. Which of the two it runs was not checked.                                                                                                                                                           |

What this settles:

- The recommendation stands: the package can be the plugin, and no global
  install is needed.
- The release has to pack a `package.json` without `devDependencies`, with
  `better-sqlite3` at an exact version, beside an `npm-shrinkwrap.json`.
  Why the install was skipped was not isolated. It may be the workspace
  packages, or it may be that the lockfile did not list the development
  dependencies; either way they have to go.
- A failed dependency install is silent. The plugin's session-start hook
  should check that `better-sqlite3` loads and say what to do when it does
  not, because Claude Code will not.

What else was seen:

- **Names.** The tools were `mcp__plugin_lilcaddie_lilcaddie__…`, and the
  commands `/lilcaddie:lilcaddie-status` and so on, with the name twice.
  That supports dropping the prefix (question 2).
- **Both installed.** The machine has lilcaddie installed for the person
  already. In the session, every event ran the plugin's hook and the
  settings' hook, and both servers were listed. The case in
  [Both installed](#both-installed) is real and happens with no warning.
- **The tools arrived late.** The plugin's server was still connecting
  when the session started, so the agent had to look its tool up before
  calling it. The session-start text should not assume the tools are
  loaded.

Not tried: an install from the npm registry (it needs a published version
with these files), an update from one version to the next and the
`.orphaned_at` file, `/reload-plugins`, a repository that is set up and
trusted (`setup` and `trust` are a person's), and the time to a first
gated run.

## What to try first

This is the list the experiment above followed. Before any code: an afternoon's experiment with a hand-made folder and
`claude --plugin-dir`, then a local marketplace. In order, stopping at the
first that fails:

1. Does a plugin whose `hooks/hooks.json` and `.mcp.json` are copied from
   what `lilcaddie hooks config claude` and `lilcaddie mcp config claude
--project` print, with the path replaced by `${CLAUDE_PLUGIN_ROOT}`,
   load and pass `claude plugin validate --strict`?
2. Does every hook fire, and does the server answer `loop_status` for the
   repository the session is in? This settles the working-directory
   question.
3. Does the automatic dependency install produce a working
   `better-sqlite3` from a `package.json` and `npm-shrinkwrap.json`, with
   scripts off, on Windows, macOS and Linux?
4. Does it still do so when `package.json` has the workspace
   `devDependencies` the published package has?
5. What does a person see for a command and a skill of the same name?
   Today both a command and a skill are called `lilcaddie-help`.

If 3 or 4 fails, the fallbacks, in order of preference:

- **A zip archive with a SHA-256 pin**, attached to each release, that
  already holds `node_modules/better-sqlite3`. Nothing is installed on the
  person's machine at all, and the marketplace entry pins the bytes. It
  costs a second artifact, built from the same files, and its size.
- **An install into `${CLAUDE_PLUGIN_DATA}` from a session-start hook**,
  which Claude Code documents for this case
  ([components](https://code.claude.com/docs/en/plugins/components.md)).
  It means lilcaddie's plugin runs `npm install` on the person's machine
  by itself, and the first session has no server until it finishes. It is
  the least good option.
- **Requiring the global package.** Always works, and saves one step
  instead of three.

## The same idea for the other harnesses

Each paragraph below is **not investigated in depth**: none of these
harnesses' documentation was read for this design, and no lilcaddie hook
has run in any of them (`docs/GUIDE.md:3242-3248`). What they say about
each harness is recollection, to be checked before anything is planned.

**Codex CLI.** lilcaddie writes its MCP entry as a TOML table and its
hooks to `.codex/hooks.json` (`packages/harness/src/config.ts:82-100`,
`packages/harness/src/config.ts:201-208`), and Codex has no command files
(`packages/harness/src/sync.ts:163-164`). Whether Codex has a plugin or
marketplace format that carries an MCP server and hooks together is not
known here. If it does not, the nearest thing to one step is a single
command that the person pastes.

**Gemini CLI.** It has an extension format that, as recalled, carries MCP
servers, commands and a context file, installed from a git address.
Whether an extension can carry hooks is the question that decides it,
because lilcaddie's hooks there are settings entries
(`packages/harness/src/config.ts:101-120`). Its commands are TOML, which
`sync` already produces (`packages/harness/src/sync.ts:119-131`), so the
same generator would serve.

**OpenCode.** It loads plugins that are code, and lilcaddie already
generates one and deliberately installs none, because it has never been
run there (`packages/harness/src/install.ts:73-80`,
`docs/GUIDE.md:3225-3228`). OpenCode can, as recalled, load a plugin from
an npm package named in its configuration, which would make the published
package the plugin there too. The roadmap already lists running that
plugin in OpenCode as open (`docs/ROADMAP.md:240-249`); that comes first.

**Copilot CLI.** It reads skills from `.agents/skills`, has no command
files, and takes hooks from a file of lilcaddie's own
(`packages/harness/src/sync.ts:182-186`,
`packages/harness/src/config.ts:123-153`). It is recalled to have a
plugin and marketplace system close to Claude Code's. If that is right,
the same generated folder might serve both with a second manifest, but
its hook file has a different shape, so it would not be the same files.

For all four the order should be the roadmap's: prove the hooks in the
harness first, then package them.

## Risks

1. **The dependency install may refuse the package**, or produce a
   `better-sqlite3` with no binary for some platform. Everything in
   "the plugin is the npm package" rests on this. Tried first, with
   fallbacks above.
2. **A lockfile in the published package also governs
   `npm install -g lilcaddie`.** It pins `better-sqlite3` for people who
   install the old way too. That is arguably an improvement, but it is a
   change to a published package's behaviour and to how it is released.
3. **An agent can install a plugin.** `claude plugin install` is a shell
   command. Today lilcaddie refuses to install hooks from inside an agent
   (`packages/harness/src/install.ts:53-64`); it cannot refuse this.
   Installing adds enforcement and does not remove any, and removing the
   plugin is likewise Claude Code's to guard, not lilcaddie's. The guide
   should say that with the plugin, who may add or remove the hooks is
   decided by Claude Code's permissions.
4. **The tools' names change**, from `mcp__lilcaddie__…` to
   `mcp__plugin_lilcaddie_lilcaddie__…`. Permission rules a person wrote
   for the old names stop matching. In lilcaddie's own code one place
   names the prefix, in the sandbox driver
   (`packages/harness/src/driver.ts:80`), which uses a repository's own
   wiring and is not affected.
5. **The commands' names change**, to `/lilcaddie:…`. No flow's text
   names a shared command (a search of `packages/harness/flows` for the
   ten names found none), but the guide does throughout.
6. **Two installs at once** double every hook. Handled above, and it must
   be handled before release, not after.
7. **A session left open across an upgrade runs old code silently.**
   Handled above with the `.orphaned_at` check, which relies on a
   documented but incidental behaviour of Claude Code.
8. **Claude Code's plugin format moves quickly.** The pages read give a
   minimum version on many features (v2.1.275, v2.1.281, v2.1.323,
   v2.1.339). The plugin should use only the oldest, plainest parts: the
   default layout, a five-key manifest, no `engines` field, which older
   versions reject
   ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference.md)).
9. **Present in every repository.** The server starts and five hooks run
   in repositories that have nothing to do with lilcaddie, at about 120 ms
   a hook call (`docs/GUIDE.md:3249`). This is already true of
   `lilcaddie install`; a plugin makes it the default experience.
10. **The home-directory settings have never run in a real harness**
    (`docs/GUIDE.md:599-602`). The plugin is a third way of connecting and
    is equally untried. It should not be published before the trial in
    "How it is tested" has passed.

## What is left out

- Anthropic's own plugin directory. The pages read mention submitting to
  it; the page that says how was not read.
- The status line (`packages/harness/src/install.ts:319-341`). Whether a
  plugin can set one was not looked up.
- The two hooks that record every tool call. The plugin ships the default
  five; a plugin option could add the other two later.
- A repository that keeps its record in the sandbox. It is connected by
  its own files, because that server is its alone
  (`docs/GUIDE.md:670-672`); the plugin's hooks must stand aside there,
  by the same rule as [Both installed](#both-installed).
- Enabling the plugin for a whole team through a repository's settings.
  Claude Code supports it
  ([install](https://code.claude.com/docs/en/plugins/install.md)); it
  needs its own look at what a clone then runs before anyone has typed
  `trust`.
- Cloud sessions and claude.ai. A local stdio server does not run there
  ([components](https://code.claude.com/docs/en/plugins/components.md)).
- Asking for `trust` through a prompt inside Claude Code. See question 4.

## Questions only the owner can answer

1. **Is the plugin the npm package, with a lockfile added to what is
   published and `devDependencies` removed from it?** Recommended: yes.
   The experiment passed on Windows with exactly that. It changes the
   published package and the release workflow, which are yours to change.
2. **What are the commands called?** `/lilcaddie:lilcaddie-status`, by
   leaving the files exactly as `sync` writes them, or `/lilcaddie:status`,
   by having the generator drop the prefix. Recommended: drop it, since
   these are typed every day; the guide then gives both names.
3. **Where does the marketplace file live, and what is it called?** In
   this repository, so that `--marketplace willcooley/lilcaddie` works, or
   in a small repository of its own, or as a file on the project's web
   page. This repository's default branch is `develop`, so a file here
   would be read from `develop` unless the person adds `#main`.
   Recommended: a small repository of its own, named for the marketplace,
   updated by the release. It keeps a whole monorepo out of every
   person's plugin folder and keeps an unreleased version from being
   named.
4. **May `trust` ever be given inside Claude Code**, for instance through
   a permission prompt that a hook raises? Recommended: no. A prompt can
   be answered by whatever permission mode the session is in, and "a
   person, at a terminal, read the list" is the claim the product rests
   on. The cost is one typed line with a path in it.
5. **May `setup` write launchers to `~/.lilcaddie/bin` when an agent runs
   it from the plugin, and may the session-start hook keep them current?**
   Both write to the home directory without the person typing anything.
   Recommended: yes to the first, since `install` does it today; ask
   before the second.
6. **Should CI run `claude plugin validate`?** It needs Claude Code in the
   CI image, which is a new tool there and a change to a workflow file.
   Recommended: not at first; run it in the release checklist by hand.
7. **Does the guide lead with the plugin?** Recommended: only after one
   real install from the marketplace on each of Windows, macOS and Linux.
   Until then it is a second way, marked untried, like the home-directory
   settings are today.
8. **Is the 59 MB a plugin install takes acceptable**, or should the
   viewer and the grammars be left out of the plugin and fetched when
   first used? Recommended: accept it; one artifact is worth more than
   the space.

## Pages read

All on 2026-12-18. The older single page for plugins now redirects to the
first of these.

- Plugin manifest reference:
  <https://code.claude.com/docs/en/plugins/manifest-reference.md>
- Add components to a plugin:
  <https://code.claude.com/docs/en/plugins/components.md>
- Marketplace reference:
  <https://code.claude.com/docs/en/plugins/marketplace-reference.md>
- Install and manage plugins:
  <https://code.claude.com/docs/en/plugins/install.md>
- Plugin loading reference:
  <https://code.claude.com/docs/en/plugins/loading.md>
- Plugin security and trust:
  <https://code.claude.com/docs/en/plugins/security.md>

Not read, though the pages above point to them: hosting a marketplace,
publishing to Anthropic's directory, the plugin command reference, plugin
dependencies, and troubleshooting.
