# activity

The record of what was **attempted**: every MCP tool call, every CLI command,
and (with hooks installed) every tool a harness ran itself. The ledger's
other events record what changed; this is the only place a refused, failed or
no-op call appears at all.

`activity.ts` holds the input schema, `recordActivity`, `queryActivity`,
`summarizeActivity` and `describeFailure`. `session_records.ts` defines the
records written as activity that are not calls: what was typed (`prompt`),
the tokens a session has used (`tokens`), what a status showed an agent
(`exposure`: the phase's instructions by hash and the memories by id,
written by `../engine/exposure.ts`), and what was sent along with a prompt
(`briefing`: the definitions by file and name and the memories by id,
written by `../engine/briefing.ts`). `../engine/tuning.ts` reads the last
two back. `usage.ts` adds the token readings up: by run and by phase
(`usageReport`, for `lilcaddie usage`), for one run since its last approval
(`tokensUsed`, what a token budget is held against), and by harness and by
hour (`usageByHour`, for the viewer's home page). `limits.ts` is beside the
record, not in it: what Claude Code tells its status line of a
subscription's 5-hour and weekly limits, kept in the person's own folder
(`~/.lilcaddie/limits.jsonl`) by `lilcaddie statusline` and read back for the
home page's burn-down. `fleet.ts` reads the
prompts and token readings back one session at a time (`fleetSessions`,
for the viewer's Who is working page): which harness, when it was first
and last heard from, what it used, and the run that was live. `run_graph.ts`
reads one run's calls back as a graph (`runGraph`, for the picture on the
viewer's run page): the tools, the files, documents and scripts their
arguments name, and the imports the code map holds among those files.
A code map of up to 600 files is given whole, each file with the part of
the repository it is in, so that the run can be drawn on all of it. It
names a command by its program and subcommand alone, and nothing outside
the repository.

## Where records come from

```
MCP tool call     apps/mcp/src/observe.ts watches the transport ─┐
CLI command       apps/cli/src/cli.ts wraps every command  ──────┤
harness tool      packages/harness (post-tool hooks)  ───────────┤
                                                                 ▼
                              ../project/log_activity.ts  logActivity(cwd, call)
                                 opens the store on its own, loads no definitions
                                                                 ▼
                              recordActivity(tx, input)
                                 one activity.recorded event + one activity row
```

Each record holds the source (`mcp`, `cli` or `harness`), the tool or command
name, its arguments (bounded), who made it, how long it took, the run that
was live, and the error code and message if it failed.

## Properties to keep

- **Recording never changes the outcome of the call.** `logActivity` does not
  throw. If recording fails, the call is still answered and the failure is
  reported, so the record can have a gap but never a silent one.
- **A call is recorded even when the project is broken.** Recording opens
  only the store, because a broken definition is exactly when an error most
  needs recording.
- **MCP calls are recorded at the transport, not in handlers.** The SDK
  rejects bad arguments and unknown tools before any handler runs; watching
  the transport records those too.
- **"Not yet" is not an error.** Gates failing is an answer. Only a call that
  could not do what was asked is recorded as failed.
- **Arguments are bounded** before they are stored: an agent can pass a very
  large string.

## Reading it

`lilcaddie activity` (`--errors`, `--tool`, `--source`, `--run`, `--before`,
`--limit`),
`lilcaddie activity summary`, or the `ledger_query` tool with kind
`activity.*`.
