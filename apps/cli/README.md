<p align="center">
  <img src="https://raw.githubusercontent.com/willcooley/lilcaddie/main/site/lilcaddie-mascot.png" width="320" alt="LilCaddie" />
</p>

# lilcaddie

**Leave your coding agents working. Come back to work that passes its checks.**

lilcaddie is the control plane for coding agents. It keeps the state of the
work, its checks and what agents learned in one SQLite file beside your
repository, outside the agent harness, so the same work goes on across Claude
Code, Codex, OpenCode, Gemini CLI and GitHub Copilot CLI.

- **An agent says "done" when it is not.** lilcaddie runs the tests and checks
  itself, and sends the agent back with what is missing.
- **What an agent learned dies with the session.** Memory, context and where
  the work stands are kept outside the harness. Stop in one tool, pick up in
  another.
- **You end up babysitting.** A run goes on phase by phase and stops only
  where a decision is yours: an approval, a spent budget.

> **Early.** Claude Code is the only harness a model has driven a loop in;
> the others are untried. The [status table](https://github.com/willcooley/lilcaddie/blob/main/docs/GUIDE.md#status)
> says what is built and tested, row by row.

## Install

Requires Node 22.18 or newer. No C++ toolchain is needed: the SQLite driver
ships prebuilt binaries.

```sh
npm install -g lilcaddie
lilcaddie install
```

The first line puts two commands on your `PATH`: `lilcaddie`, for you, and
`lilcaddie-mcp`, the MCP server a harness starts. `lilcaddie install` finds the
harnesses on your machine and adds lilcaddie's MCP server, hooks, commands and
help skill to each one's own settings in your home directory, so every
repository is served. `lilcaddie install --dry-run` says what it would change;
`lilcaddie uninstall` takes it out again.

## Try it

```sh
lilcaddie demo
```

Runs one small loop in a temporary folder and prints each step. Nothing in the
folder you are in is touched.

## Use it in a repository

```sh
cd your-repository
lilcaddie setup     # .lilcaddie/, the example loop and the flows, for the harnesses you use
lilcaddie doctor    # check it is set up to work
lilcaddie view      # the dashboard, in your browser
```

Then ask your agent to call `loop_status`, or start a piece of work yourself:

```sh
lilcaddie start feature --goal "what you want built"
lilcaddie status
```

## Upgrade

Close your harness sessions and `lilcaddie view` first: they run this
package, and on Windows a running copy holds its files.

```sh
npm install -g lilcaddie@latest
lilcaddie update    # in each repository you set up
```

## Learn more

| Read                                                                         | For                                     |
| ---------------------------------------------------------------------------- | --------------------------------------- |
| [The web page](https://willcooley.github.io/lilcaddie/)                      | What it is, in a few minutes            |
| [The guide](https://github.com/willcooley/lilcaddie/blob/main/docs/GUIDE.md) | The full manual                         |
| `lilcaddie help`, `lilcaddie ask "<question>"`                               | Every command; an answer from the guide |
| [The repository](https://github.com/willcooley/lilcaddie)                    | Source, issues and how to contribute    |

MIT licensed.

## Developing this package

This package is `apps/cli` in [the lilcaddie repository](https://github.com/willcooley/lilcaddie). From a
clone, after `pnpm build`:

```sh
node dist/lilcaddie.js help
```

### Layout

```
src/
  bin.ts        the executable: wires stdin/stdout to runCli
  cli.ts        finds the command, runs it, records it in the activity record
  command.ts    what a command is; exit codes; helpers commands share
  theme.ts      colours a line on its way to a terminal
  banner.ts     the name in block letters, shown to a person at a terminal by help and install
  secret.ts     reads a passphrase at a terminal, with nothing echoed
  self.ts       how to start this program and the MCP server, for install and setup
  plugin_bin.ts    the executable the Claude Code plugin starts: checks SQLite loads, then runs bin.ts
  plugin_start.ts  what that executable says when SQLite does not load
    guide.ts      searches the guide, for `lilcaddie ask`
  json.ts       what `--json` prints
  suggest.ts    the nearest name to one that was mistyped
  index.ts      the package's exports

  commands/     one file per group of commands
  testing/      test support (not built)
```

`commands/README.md` shows how a command line runs, step by step.

### Two builds of the same program

`pnpm build` compiles `src/` to `dist/` with `tsc`, then
`scripts/bundle.mjs` bundles `dist/bin.js` and everything it imports into one
file, `dist/lilcaddie.js`. That file is what `lilcaddie` runs: it starts in about
a quarter of the time, which matters because a harness starts it for every
hook.

| File                        | Is                                                                                                                                                                                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dist/bin.js`               | The unbundled program; imports the other packages                                                                                                                                                     |
| `dist/lilcaddie.js`         | The same program in one file                                                                                                                                                                          |
| `dist/lilcaddie-mcp.js`     | The MCP server in one file, from `apps/mcp/dist/bin.js`. It is installed as `lilcaddie-mcp`, which a harness starts, and the sandbox image runs it too; the root `turbo.json` builds the server first |
| `dist/wide_reads_worker.js` | The script of the three threads in which `lilcaddie view` reads across checkouts, in one file, from `packages/viewer/dist/wide_reads_worker.js`. The viewer starts it from beside `dist/lilcaddie.js` |
| `dist/drizzle/`             | The store's migrations, copied beside the bundle                                                                                                                                                      |
| `dist/grammars/`            | The code map's tree-sitter grammars, likewise                                                                                                                                                         |
| `dist/viewer/`              | The viewer's page, copied from `packages/viewer/web`                                                                                                                                                  |
| `dist/flows/`               | The built-in flows, copied from `packages/harness/flows`                                                                                                                                              |
| `dist/guide.md`             | The guide, copied from `docs/GUIDE.md`, which `lilcaddie ask` searches                                                                                                                                |

`dist/lilcaddie-plugin.js` is a third, small file: the plugin's entry, which
loads `dist/lilcaddie.js` after checking that `better-sqlite3` is there.

What is published is not this folder. `pnpm pack` first runs
`scripts/stage.mjs`, which lays the package out in `npm/` (ignored by git):
the files above, what makes the package a Claude Code plugin, a
`package.json` without this repository's own fields, and an
`npm-shrinkwrap.json`. To look at it, run `pnpm --filter lilcaddie stage`
after a build, then `claude plugin validate apps/cli/npm --strict`.

`pnpm dev` keeps both up to date: `tsc --watch` recompiles `dist/`, and
`scripts/bundle.mjs --watch` rewrites the bundle whenever a compiled file
changes, here or in a package it imports. Without the second half, a hook
would go on running the bundle from the last `pnpm build`.

`better-sqlite3` is a native addon and stays outside the bundle, which is why
this package declares it as a dependency although no source file here imports
it. Tests run against `src/`, never the bundle; after changing how the bundle
is built, run a command through `dist/lilcaddie.js` by hand.

One script does run the bundle: `scripts/ci-trial.mjs`, which the `trial` job
of `.github/workflows/ci.yml` runs after a build. It makes a throwaway
repository and four pull requests against it, runs `lilcaddie ci` on each as a
process of its own, and checks the exit code, the verdict line and what was
written to the job's summary. It matches the verdict lines `commands/ci.ts`
prints, so a change to their wording is a change to the script. Inside an
agent's process `lilcaddie ci` refuses, and every case is reported as failed
for that reason.

**To add a command:** add an entry to the group it belongs to in `commands/`.
It is listed in `help` and dispatched automatically. A new group is a new file
plus one line in `cli.ts`.

`runCli` takes its arguments, working directory and output as parameters and
returns an exit code, so commands are tested in-process without starting one.

Exit codes: `0` success · `1` error · `2` "not yet" (gates failing, run not
advanced).
