# @looprig/mcp

The MCP server: loop state, gates, routing and memory for any MCP-capable
agent harness, over stdio. Built on the official MCP SDK.

```sh
node dist/bin.js               # a harness starts this; see .mcp.json at the root
```

| Module       | Holds                                                               |
| ------------ | ------------------------------------------------------------------- |
| `bin.ts`     | The executable: serves the project in the current directory         |
| `server.ts`  | `createMcpServer`: the twelve tools                                 |
| `observe.ts` | Watches the transport so every call is recorded, even rejected ones |
| `serve.ts`   | `connectRecorded`: a server plus that recording                     |

**To add a tool:** register it in `server.ts`. Reuse the engine's input schema
for its arguments where one exists. A tool's description is a contract with
the agent; change one deliberately.

Three properties to keep: the project is opened per call and never held; a
tool never throws to the client, returning an error result instead; and
nothing but protocol messages is ever written to stdout.
