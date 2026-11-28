# @looprig/harness

Translates one hook lifecycle for each agent harness. Depends on
`@looprig/core` and `@looprig/shared`.

| Module      | Holds                                                             |
| ----------- | ----------------------------------------------------------------- |
| `hooks.ts`  | `handleHook`: session-start, stop, pre-tool, post-tool            |
| `config.ts` | `hookConfig`: the settings each harness needs to call those hooks |

A harness runs `looprig hook <harness> <event>` (in `apps/cli`) with its hook
payload on stdin; that command calls `handleHook` and prints the reply.

## How a hook flows

```
harness reaches a lifecycle point (the agent is about to stop, or to edit a file)
  │  runs: looprig hook claude stop          payload as JSON on stdin
  ▼
apps/cli  commands/hooks.ts   reads stdin, calls handleHook
  ▼
handleHook (hooks.ts)
  │  parse the payload (zod; anything unreadable is an empty payload)
  │  openProject(payload.cwd)
  │
  ├─ session-start  → the status text, as context for the agent
  ├─ stop           → engine.advance()
  │                     gates failing  → "block": the reason becomes the next prompt
  │                     phase passed   → "block": go on to the next phase
  │                     run ended      → engine.route(); keep working only if a loop started
  │                     escalated      → nothing: the agent may stop
  ├─ pre-tool       → is the file the tool names protected in this phase? then deny
  └─ post-tool*     → logActivity(source: harness)
  ▼
reply shaped for that harness (Claude and Codex say "block", Gemini says "deny")
  │  printed as one JSON document on stdout; exit code always 0
  ▼
harness acts on it
```

**Hooks fail open.** A hook must never trap or break the agent, so any failure
yields an empty reply. Gates still fail closed: the stop hook only sends the
agent back when a gate has positively failed.

**To support another harness:** add it to `HARNESS_IDS` in `@looprig/shared`.
The compiler then points at every `switch` that needs a case — the reply
shapes in `hooks.ts` and the settings in `config.ts`.

Nothing here has been run inside a real harness yet; see
`docs/ARCHITECTURE.md` §8 for what is and is not established.
