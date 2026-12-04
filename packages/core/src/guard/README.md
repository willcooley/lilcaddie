# guard

What the guard on an agent's actions keeps when it does not refuse. The
guard itself is the pre-tool hook (`packages/harness/src/hooks.ts`); it
decides, and this folder only records.

A project's `guard.mode` (`../project/project.ts`, `GUARD_MODES`) is
`enforce` unless `.lilcaddie/config.json` says `monitor`. In monitor mode a
call the guard would have refused goes through, the agent is told, and one
**would-be refusal** is kept here. A refusal that is enforced is not
recorded, here or anywhere.

`would_refuse.ts` holds everything:

| Function                  | Does                                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `recordWouldRefuse`       | One `guard.would-refuse` event and one row in `would_be_refusals`, in the caller's transaction. Takes the run and phase from the live run |
| `listWouldRefusals`       | Newest first, over the last N hours (24 unless told, 1 to 672), 500 at most, and whether there were more                                  |
| `countWouldRefusalsSince` | How many were kept after an instant, or ever. `lilcaddie brief` asks with the time of the brief before                                    |

A reason has its secrets removed, then is cut to 2,000 characters, with
`cut` saying so. The tool name and the session id come from a harness's
payload and are cut too.

## Adding to it

- Another thing the guard keeps gets its own event kind in `EVENT_KINDS`
  and its own function here; the event and the row are written together
  (rule D8).
- To record enforced refusals as well, add a column saying which a row is
  rather than a second table, and say in `docs/ARCHITECTURE.md` that enforce
  mode then writes to the store on every refusal.
- A reason is text a session's call produced. Anything that prints it marks
  it as untrusted (`agentText` in `apps/cli/src/json.ts`) or puts it on one
  line (`oneLine`).
