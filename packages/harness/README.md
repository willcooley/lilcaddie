# @looprig/harness

Translates one hook lifecycle for each agent harness. Depends on
`@looprig/core` and `@looprig/shared`.

| Module           | Holds                                                              |
| ---------------- | ------------------------------------------------------------------ |
| `hooks.ts`       | `handleHook`: session-start, stop, pre-tool, post-tool             |
| `config.ts`      | `hookConfig`, `mcpConfig`: the settings each harness needs         |
| `install.ts`     | `installHooks`, `uninstallHooks`: merge those settings into a file |
| `sync.ts`        | `syncHarnesses`: skills and commands written out per harness       |
| `agents_toml.ts` | Reads `agents.toml`, shared with dotagents; sources and trust      |
| `commands.ts`    | `installCommands`: fetches what `[[commands]]` declares            |
| `install_mcp.ts` | `installMcp`: merges the MCP entry into a harness's config         |
| `detect.ts`      | `detectHarnesses`: which harnesses a repository and machine use    |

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

## How sync flows

```
.looprig/skills/<name>/**      .looprig/commands/<name>.md
            │                              │
            └──────── readSources ─────────┘      names checked, commands parsed,
                          │                       binary files refused
                          ▼
                   plan(sources, harnesses)       every target file and its content
                          │
          compare each with the disk and .looprig/sync.lock.json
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

The lockfile is what makes "ours" a fact. A file sync wrote and nobody
touched may be replaced or removed; anything else stops the sync.

## Installing commands from agents.toml

```
agents.toml  [[commands]]            readAgentsToml: strict for looprig's tables,
        │                            loose for everything dotagents owns
        ▼
parseCommandSource → distrust        every command, before any network
        ▼
fetchAll                             a local folder, or one shallow git fetch per
        │                            repository and ref, read with no working tree
        ▼
compare with .looprig/commands/ and commands.lock.json
        │   edited or foreign, and no --force → E_SYNC_CONFLICT; nothing written
        ▼
write commands, remove undeclared ones looprig installed, write the lock last
```

From there a command is an ordinary file in `.looprig/commands/`, and
`syncHarnesses` writes it out. Nothing fetched is ever executed.

## Installing hooks

`installHooks` merges `hookConfig`'s entries into the harness's settings file:
it adds what is missing, keeps every other key in the order the user wrote
it, and changes nothing the second time. `uninstallHooks` removes entries
whose command ends in `hook <harness> <event>`, whatever looprig was invoked
as. Both refuse inside an agent process, and both leave a file they cannot
read as a JSON object exactly as it was.

**To support another harness:** add it to `HARNESS_IDS` in `@looprig/shared`.
The compiler then points at every `switch` that needs a case — the reply
shapes in `hooks.ts`, the settings in `config.ts` and the layout in
`sync.ts`.

Nothing here has been run inside a real harness yet; see
`docs/ARCHITECTURE.md` §8 for what is and is not established.
