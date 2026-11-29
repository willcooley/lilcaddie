# agent

Messages between agents, as the ledger records them.

| Module        | Holds                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------- |
| `messages.ts` | The message schema, `recordMessage` (one ledger event), `messagesAfter` and `latestMessages` |

`../project/message_log.ts` wraps both for a directory: `postMessage` and
`readMessages` find the project, open its store, do one thing and close it.

## What a message is

One `agent.message` ledger event. Its payload is the message — `from`, `to`,
`body`, and optionally `contextId`, `taskId` and `replyTo` — and its number
in the ledger (`seq`) is the message's id.

There is no table beside the ledger for messages, and no "read" flag. A
message is not taken off anything when it is delivered: the ledger is the
log, and a reader that was away asks for everything after the last number it
saw. That is what lets delivery be a publish to whoever is listening instead
of a queue someone has to drain.

## What this folder does not do

It does not deliver. The hub (`../hub`) records a message here and then hands it
at once to every subscriber of the `to` name; see that folder's README.

A message is a claim by its sender, like any other text an agent writes. It
cannot pass a gate, approve a decision or complete a run.

## Adding a field

Add it to `messageInputSchema`. The recorded type, the hub's wire format and
the MCP tool's arguments are all derived from that schema. Keep it optional:
events already in a ledger do not have it.
