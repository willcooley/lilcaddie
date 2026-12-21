# hub

One process per project that agents' messages go through: it records each
message in the ledger, then hands it at once to everyone subscribed to the
name it is for. It is publish and subscribe, not a queue: nothing waits in
the hub to be collected.

| Module        | Holds                                                                             |
| ------------- | --------------------------------------------------------------------------------- |
| `bus.ts`      | `Bus`: topics and listeners, in memory                                            |
| `endpoint.ts` | Where a project's hub listens, its token, and the note other processes find it by |
| `wire.ts`     | The paths it answers and the shapes it sends, as zod schemas                      |
| `server.ts`   | `startHub`: the process itself                                                    |
| `refusals.ts` | `refusalRecorder`: refused connections recorded, 20 at most                       |
| `client.ts`   | `hubHealth`, `sendMessage`, `subscribeMessages`: talking to it from elsewhere     |

It is started with `lilcaddie hub` and is the one part of lilcaddie that keeps
running. It still opens the store for one thing at a time and closes it
again, so it never holds the store between requests.

## How a message travels

```
agent_send (MCP)  ─┐
lilcaddie hub send  ─┤  sendMessage(cwd, {from, to, body, …})
                   ▼
              POST /messages ──► hub
                                  │  postMessage      one agent.message ledger event
                                  │  bus.publish      every stream subscribed to `to`,
                                  │                   and every stream subscribed to `*`
                                  ▼
              201 {message, delivered}        ◄── answered after both

subscribeMessages(cwd, {to, after?, onMessage})
              GET /stream?to=codex&after=41 ──► hub
                                  │  what was recorded after #41, oldest first
                                  │  then the subscription: each message as it is sent
              ◄── id: 42 / event: message / data: {…}
```

A message's number in the ledger is its id. A listener that was away passes
the last number it saw as `after` and receives what it missed before
anything new; because the hub reads the ledger and subscribes in one turn of
the event loop, nothing is skipped and nothing arrives twice.

With no hub running, `sendMessage` still records the message and returns
`delivered: null`: it is in the ledger, and nobody has been told.

## What keeps it local and narrow

- **No TCP port.** It listens on a named pipe (Windows) or a Unix socket,
  which a web page cannot open. That removes the attacks a loopback HTTP
  server has to defend against.
- **A token on every request.** Made when the hub starts, kept in
  `.lilcaddie/state/hub.json` (not committed), compared in constant time.
- **Two operations.** Record-and-publish a message, and stream messages. The
  hub cannot approve, advance or change a run.
- **A message is only text.** It is a claim by its sender: it cannot pass a
  gate. An agent that receives one decides what to do with it.
- **Bounds.** A request body, the number of streams, and how far behind a
  stream may fall are all limited; a stream past its limit is closed and
  resumes from its last number.

A harness session does not subscribe: its hooks read the ledger for what is
new (`../agent/delivery.ts`), so it is handed messages whether or not a hub
is running. The hub is for things that can hold a stream open.

## Who a message is from

Two things are recorded, and they are different:

- **`from`** is what the message says: an agent name.
- **`sentBy`** is what lilcaddie saw: the interface that recorded it and the
  caller that interface knew (`mcp:claude-code`, `cli:alice`,
  `cli:agent:claude`). It is the ledger event's actor, so it is under the
  hash chain with the rest. A client names itself to the hub in the
  `x-lilcaddie-actor` header; one that does not is recorded as `hub:unnamed`.

`from` is set by the interface, not by whoever is sending:

| Sent with                      | `from` is                                                             |
| ------------------------------ | --------------------------------------------------------------------- |
| The `agent_send` MCP tool      | The session's own name (`sessionAgentName`). The tool takes no `from` |
| `lilcaddie hub send`, a person | `--from`, or `human`                                                  |
| `lilcaddie hub send`, an agent | The session's own name; `--from` naming another is refused            |

The session's name is its harness's, or `LILCADDIE_AGENT`, which the person
sets when they start the harness.

This is a guardrail, not a security boundary, like the refusal to approve
from inside an agent process. It stops an agent sending as another through
the ways it is meant to send, including one talked into it by something it
read. It does not stop a process that can write the project's files: every
agent here runs as the same user, can read the hub's token, can unset the
variable that marks it as an agent, and can write the store itself. Telling
agents apart for certain needs each one kept where it cannot reach the
others' secrets, which is what the sandbox is for; nothing here does that.

## Which way it fails

A request never brings the hub down. A message that cannot be recorded is
refused and delivered to nobody, so nothing is ever delivered that the
ledger does not hold. A hub that was killed leaves its note behind; the next
`lilcaddie hub` finds nothing listening and starts, and clients treat the note
as "no hub".

## Adding to it

- **A field on a message:** add it to `messageInputSchema` in `../agent`.
  The wire format follows.
- **Another way to receive:** subscribe with `subscribeMessages` and turn
  each message into whatever the receiver takes. Keep the last `seq` and pass
  it as `after` when reconnecting.
- **Another operation on the hub:** think twice. Everything it can do is
  something any holder of the token can do.
