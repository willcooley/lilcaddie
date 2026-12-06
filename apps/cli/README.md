# lilcaddie (CLI)

The human's interface: start and inspect loops, and the commands only a human
may issue — approve, reject, abort. Agents use the MCP server instead.

```sh
node dist/lilcaddie.js help      # from a clone, after `pnpm build`
```

## Layout

```
src/
  bin.ts        the executable: wires stdin/stdout to runCli
  cli.ts        finds the command, runs it, records it in the activity record
  command.ts    what a command is; exit codes; helpers commands share
  theme.ts      colours a line on its way to a terminal
  banner.ts     the name in block letters, shown to a person at a terminal by help and install
  secret.ts     reads a passphrase at a terminal, with nothing echoed
  self.ts       how to start this program and the MCP server, for install and setup
  index.ts      the package's exports
  commands/     one file per group of commands
  testing/      test support (not built)
```

`commands/README.md` shows how a command line runs, step by step.

## Two builds of the same program

`pnpm build` compiles `src/` to `dist/` with `tsc`, then
`scripts/bundle.mjs` bundles `dist/bin.js` and everything it imports into one
file, `dist/lilcaddie.js`. That file is what `lilcaddie` runs: it starts in about
a quarter of the time, which matters because a harness starts it for every
hook.

| File                    | Is                                                                                                                                     |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `dist/bin.js`           | The unbundled program; imports the other packages                                                                                      |
| `dist/lilcaddie.js`     | The same program in one file                                                                                                           |
| `dist/lilcaddie-mcp.js` | The MCP server in one file, from `apps/mcp/dist/bin.js`. Only the sandbox image runs it; the root `turbo.json` builds the server first |
| `dist/drizzle/`         | The store's migrations, copied beside the bundle                                                                                       |
| `dist/grammars/`        | The code map's tree-sitter grammars, likewise                                                                                          |
| `dist/viewer/`          | The viewer's page, copied from `packages/viewer/web`                                                                                   |
| `dist/flows/`           | The built-in flows, copied from `packages/harness/flows`                                                                               |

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
