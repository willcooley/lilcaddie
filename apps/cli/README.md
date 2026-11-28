# looprig (CLI)

The human's interface: start and inspect loops, and the commands only a human
may issue — approve, reject, abort. Agents use the MCP server instead.

```sh
node dist/bin.js help          # nothing is published yet
```

## Layout

```
src/
  bin.ts        the executable: wires stdin/stdout to runCli
  cli.ts        finds the command, runs it, records it in the activity record
  command.ts    what a command is; exit codes; helpers commands share
  commands/     one file per group of commands
  testing/      test support (not built)
```

`commands/README.md` shows how a command line runs, step by step.

**To add a command:** add an entry to the group it belongs to in `commands/`.
It is listed in `help` and dispatched automatically. A new group is a new file
plus one line in `cli.ts`.

`runCli` takes its arguments, working directory and output as parameters and
returns an exit code, so commands are tested in-process without starting one.

Exit codes: `0` success · `1` error · `2` "not yet" (gates failing, run not
advanced).
