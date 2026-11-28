# @looprig/harness

Translates one hook lifecycle for each agent harness. Depends on
`@looprig/core` and `@looprig/shared`.

| Module      | Holds                                                             |
| ----------- | ----------------------------------------------------------------- |
| `hooks.ts`  | `handleHook`: session-start, stop, pre-tool, post-tool            |
| `config.ts` | `hookConfig`: the settings each harness needs to call those hooks |

A harness runs `looprig hook <harness> <event>` (in `apps/cli`) with its hook
payload on stdin; that command calls `handleHook` and prints the reply.

**Hooks fail open.** A hook must never trap or break the agent, so any failure
yields an empty reply. Gates still fail closed: the stop hook only sends the
agent back when a gate has positively failed.

**To support another harness:** add it to `HARNESS_IDS` in `@looprig/shared`.
The compiler then points at every `switch` that needs a case — the reply
shapes in `hooks.ts` and the settings in `config.ts`.

Nothing here has been run inside a real harness yet; see
`docs/ARCHITECTURE.md` §8 for what is and is not established.
