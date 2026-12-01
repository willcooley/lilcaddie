# @lilcaddie/mcp

The MCP server: loop state, gates, routing and memory for any MCP-capable
agent harness, over stdio. Built on the official MCP SDK.

```sh
node dist/bin.js               # a harness starts this; see .mcp.json at the root
```

| Module       | Holds                                                                      |
| ------------ | -------------------------------------------------------------------------- |
| `bin.ts`     | The executable: serves the project in the current directory                |
| `server.ts`  | `createMcpServer`: the twenty-nine tools                                   |
| `build.ts`   | `watchBuild`: refuses once the code on disk is not what this server loaded |
| `observe.ts` | Watches the transport so every call is recorded, even rejected ones        |
| `serve.ts`   | `connectRecorded`: a server plus that recording                            |
| `index.ts`   | The package's exports                                                      |

## How a tool call flows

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
`decision_record`, `memory_write`, `memory_recall`, `memory_retire_request`, `artifact_render`,
`ledger_query`, and the code map's `map_search`, `map_file`, `map_refs`,
`map_affected` and `map_refresh`, and `app_context`, which says what the
application is. `agent_send` sends a message to another agent, under the session's own
name and never one the agent picks, through the
hub; it opens no engine, so it works while a definition is broken, and it is
offered only when the server is given a way to send. The map tools and `app_context` refresh the map before they
answer, so they are not marked read-only. There is no tool for approving anything: approval is
human-only, and an MCP server runs inside the agent's process tree.

**To add a tool:** register it in `server.ts`. Reuse the engine's input schema
for its arguments where one exists. A tool's description is a contract with
the agent; change one deliberately.

Three properties to keep: the project is opened per call and never held; a
tool never throws to the client, returning an error result instead; and
nothing but protocol messages is ever written to stdout.
