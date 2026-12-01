# a2a

The project's agents, reachable over the
[Agent2Agent protocol](https://a2a-protocol.org) (v1.0, JSON-RPC) by an agent
that is not lilcaddie's. Started with `lilcaddie a2a`.

| Module      | Holds                                                         |
| ----------- | ------------------------------------------------------------- |
| `server.ts` | `startA2a`: the agent behind the protocol and the HTTP before |

The protocol itself is the official SDK's, `@a2a-js/sdk`: its request
handler, task store, JSON-RPC handler and types. This folder supplies the
two things it leaves open: what the agent does with a message, and the HTTP
server (the SDK's own is built on Express, which lilcaddie does not use).

It is not part of the engine's main entry. It is the package's `./a2a`
entry, and the command loads it only when it runs, so that every other
command and every hook starts without the protocol library.

## What it is a door to

```
an outside agent                          lilcaddie
────────────────                          ───────
GET  /agents/codex/.well-known/agent-card.json   → the card: who, where, token needed
POST /agents/codex   SendMessage "Check line 88" → an agent message  a2a → codex
                                                   recorded in the ledger, published
                                                   by the hub, handed to codex's
                                                   session by its hooks
                       task: SUBMITTED → WORKING     …the task waits…
                                                   codex answers with agent_send
                                                   to "a2a", giving reply_to
                       task: COMPLETED, its message the answer
```

- **Every agent name has an address**, `/agents/<name>/`, and a card there.
  There is no list of agents to keep: a name is an agent because someone is
  told to listen as it.
- **What arrives is sent as `a2a`**, and recorded as sent through
  `a2a:caller:<name>`. An agent reaches the caller by answering to `a2a` with
  `reply_to` (or the task's id): that is what completes the task.
- **A task is the wait for an answer.** `COMPLETED` carries the answer as its
  message. `FAILED` means none came in fifteen minutes, or the server
  stopped; `REJECTED`, that the message had no text or too much;
  `CANCELED`, that the caller gave up, and the agent is told so.
- **It needs the hub**, because an answer reaches a waiting task through the
  hub's stream. `lilcaddie a2a` starts one if none is running and stops it
  again; it uses one that is already running and leaves it.

## What keeps it local and narrow

- It listens on `127.0.0.1` only, refuses a request whose `Host` is not that
  address, and refuses any request with an `Origin`: no web page is a caller.
- Every call but reading a card needs a token, kept in
  `.lilcaddie/state/a2a.json` (not committed) and never printed. Every token
  is one named caller's (`lilcaddie a2a --caller <name>`, at least one):
  there is no token that is everyone's, and the server does not start
  without a caller.
- A task is kept for the caller whose token sent it: no other caller can
  read, list or cancel it, and the ledger says which caller passed a
  message on (`a2a:caller:<name>`). What this cannot do is tell apart two
  agents that were handed the same caller's token; give each its own.
- A caller can have text passed to an agent and read what comes back. It
  cannot approve, advance or change a run. What comes back is that agent's
  claim, as the card says: it is not proof that anything was done.
- Two names have no address: `human`, which approvals are recorded as by
  default, and `a2a` itself. Nothing from outside is passed to either.
- There is an end to what it holds. At most 64 tasks wait for an answer at
  once, and one run of the server takes 2,000 tasks; past either, a message
  is answered with a plain message saying so, no task is made and nothing
  is passed on. Tasks are kept in memory until the server stops.

A caller's token is for the whole project: whoever holds it can address any
agent.

## What it does not do

- **Speak v0.3.** A caller that sends no `A2A-Version: 1.0` header is
  answered that the version is not supported. The SDK has a compatibility
  layer that this does not switch on.
- **Keep tasks.** They are held in memory: one that was waiting when the
  server stopped is gone. Every message it carried is still in the ledger.
- **Reach an idle agent.** A task waits for the agent's session to be handed
  the message by a hook; a session nobody is using is handed nothing.
- **Call out.** lilcaddie's agents cannot yet send to an outside A2A agent.
- **Offer REST or gRPC**, push notifications, or a signed card.

## Adding to it

- **What a task carries:** `executorFor` in `server.ts` is the whole of what
  the agent does. Publish through the SDK's `AgentEvent` helpers, the task
  itself first on every turn.
- **Another way in** (REST, v0.3): the SDK has the handlers; give them the
  same `DefaultRequestHandler` and write the HTTP for them here.
