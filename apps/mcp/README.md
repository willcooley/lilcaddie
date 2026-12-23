# @lilcaddie/mcp

**lilcaddie's MCP server**: the state of the work, its gates, routing and
memory, for any MCP-capable coding agent, over stdio.

lilcaddie is the control plane for coding agents. It keeps loops, gates and
memory in one SQLite file beside your repository, outside the agent harness,
so the same work goes on across Claude Code, Codex, OpenCode, Gemini CLI and
GitHub Copilot CLI. This package is the part an agent talks to. The agent
asks where the work stands, records what it did, and asks to advance;
lilcaddie runs the gates and answers.

> **You also need the `lilcaddie` command line.** This server serves a
> repository that `lilcaddie setup` has set up, and only once a person has run
> `lilcaddie trust` there. The [`lilcaddie`](https://www.npmjs.com/package/lilcaddie)
> package already includes this server as `lilcaddie-mcp`, and
> `lilcaddie install` adds it to each harness for you. Use this package on its
> own to point a harness at the server by package name, for example with
> `npx`.

## Use it

Requires Node 22.18 or newer. Set a repository up first, with the command line:

```sh
npm install -g lilcaddie
cd your-repository
lilcaddie setup
```

Then, to add the server to a harness yourself, start it with `npx`. In
Claude Code:

```sh
claude mcp add lilcaddie -- npx -y @lilcaddie/mcp
```

In a harness that takes a JSON entry:

```json
{
  "mcpServers": {
    "lilcaddie": {"command": "npx", "args": ["-y", "@lilcaddie/mcp"]}
  }
}
```

The server serves the repository in the directory the harness starts it in.
In one with no `.lilcaddie/`, every tool says there is no project and how to
make one.

Do not install this package and `lilcaddie` globally side by side: both
provide a command named `lilcaddie-mcp`, and npm refuses the second.

## What an agent does with it

1. `loop_status` first, in every session: where the work stands and what to do now.
2. `app_context` before working on the code: what the application is and how it is built and tested.
3. `map_search`, `map_file`, `map_affected` before reading source files: the code map.
4. `evidence_add`, `output_set`, `decision_record` while working.
5. `loop_advance` when the phase is done: lilcaddie runs the gates and decides what happens next.

## Learn more

| Read                                                                         | For                                          |
| ---------------------------------------------------------------------------- | -------------------------------------------- |
| [`lilcaddie` on npm](https://www.npmjs.com/package/lilcaddie)                | The command line, which includes this server |
| [The guide](https://github.com/willcooley/lilcaddie/blob/main/docs/GUIDE.md) | The full manual, every tool included         |
| [The repository](https://github.com/willcooley/lilcaddie)                    | Source, issues and how to contribute         |

MIT licensed.

## Developing this package

This package is `apps/mcp` in [the lilcaddie repository](https://github.com/willcooley/lilcaddie). From a
clone, after `pnpm build`, a harness starts the compiled server (see
`.mcp.json` at the root):

```sh
node dist/bin.js
```

`pnpm build` compiles `src/` to `dist/`, then `scripts/bundle.mjs` bundles
`dist/bin.js` and everything it imports into `dist/lilcaddie-mcp.js`, with
the store's migrations and the code map's grammars beside it. That bundle is
what this package publishes; the command line bundles the same server again
into its own `dist/`.

| Module       | Holds                                                                      |
| ------------ | -------------------------------------------------------------------------- |
| `bin.ts`     | The executable: serves the project in the current directory                |
| `server.ts`  | `createMcpServer`: the thirty-eight tools                                  |
| `build.ts`   | `watchBuild`: refuses once the code on disk is not what this server loaded |
| `observe.ts` | Watches the transport so every call is recorded, even rejected ones        |
| `serve.ts`   | `connectRecorded`: a server plus that recording                            |
| `index.ts`   | The package's exports                                                      |

### How a tool call flows

```
harness (Claude Code, Codex, ...)
  │  JSON-RPC over stdio: tools/call loop_advance {}
  ▼
observe.ts        notes the request and when it arrived
  ▼
MCP SDK           checks the arguments against the tool's schema;
  │               a bad call is answered here and never reaches a handler
  ▼
server.ts  run()  openProject(cwd)         definitions + store + engine, per call
  │               handler → engine method  (engine.advance(), ...)
  │               close                    on every path
  │               text result, or { isError: true, text: "what happened → what to do" }
  ▼
observe.ts        sees the reply; serve.ts records it:
                  logActivity(name, arguments, duration, error code)
  ▼
harness
```

The tools are workflow-shaped, not CRUD: `loop_status`, `loop_route`,
`loop_start`, `gate_check`, `loop_advance`, `evidence_add`, `evidence_observe`, `output_set`,
`decision_record`, `waiver_record`, `waiver_list`, `standards_obligations`, `standards_explain`, `standards_check_binding`, `memory_write`, `memory_recall`, `memory_retire_request`, `artifact_render`,
`instructions_issue`, `ledger_query`, and the code map's `map_search`, `map_file`, `map_refs`,
`map_affected` and `map_refresh`, the architecture map's `map_part`, `map_propose` and `map_check`, `app_context`, which says what the
application is, the work queue's `work_list`, `work_propose`, `work_claim`, `work_release` and
`work_done`, `files_reserve` and `files_release`, which hold files for one agent, and
`insights_report`. `instructions_issue` writes a reviewer's instructions from the
specification and the change alone, so the session that built the work cannot
word its own review; it answers with the file's path and fingerprint, not the
text, which can be longer than a tool's answer. `evidence_add` takes an optional `method`, `separate` or `author`, saying whether a session that did not write the work made the evidence; a review that states one is answered with what the run's checks let through, its waivers used and the caveats on its evidence. `agent_send` sends a message to another agent, under the session's own
name and never one the agent picks, through the
hub; it opens no engine, so it works while a definition is broken, and it is
offered only when the server is given a way to send. The map tools and `app_context` refresh the map before they
answer, so they are not marked read-only. `map_check` runs the project's own commands, so it is refused until a person has run `lilcaddie trust`, also where nothing is defined under `.lilcaddie/`. A server in the sandbox asks the machine that runs the commands whether a person has agreed there, and that machine looks again before each command. Where it refuses one, `map_check`, `loop_advance`, `gate_check` and `evidence_observe` answer with an error that says why, and record no result. `loop_advance` and `gate_check` write the phase's documents before its gates run, so those may have been written by then. There is no tool for approving anything: approval is
human-only, and an MCP server runs inside the agent's process tree.

**To add a tool:** register it in `server.ts`. Reuse the engine's input schema
for its arguments where one exists. A tool's description is a contract with
the agent; change one deliberately.

Three properties to keep: the project is opened per call and never held; a
tool never throws to the client, returning an error result instead; and
nothing but protocol messages is ever written to stdout.
