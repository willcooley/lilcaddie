# agent

Messages between agents, as the ledger records them.

| Module        | Holds                                                                                                      |
| ------------- | ---------------------------------------------------------------------------------------------------------- |
| `delivery.ts` | `undelivered` and `takeUndelivered`: what a session has not been handed, and the record that it now has    |
| `identity.ts` | `sessionAgentName`: the one name a harness session sends and listens as; `defaultAgentName`, its harness's |
| `messages.ts` | The message schema, `recordMessage` (one ledger event), `messagesAfter` and `latestMessages`               |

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

It does not publish. The hub (`../hub`) records a message here and then
hands it at once to every subscriber of the `to` name; see that folder's
README.

A harness session is not a subscriber: it is reached only when one of its
hooks runs. `delivery.ts` is what those hooks ask. What a session was handed
is an `agent:delivery` activity record (agent, session, last message
number), so the next hook reads on from there. `takeMessages` in
`../project/message_log.ts` wraps it for a directory.

A message to a name goes to one session of that name: the first whose hook
asks. Every session of a name reads on from one position, the furthest any
of them was handed, so two sessions do not both act on one message, and a
session new to the name is not handed what another already took.

## A session's name

A session goes by the name the person gave it when they started it
(`LILCADDIE_AGENT`), or else by its harness's (`claude`, `codex`, …).
Reservations, messages, phase roles and work claims are held by that name,
so two sessions of one name share them. lilcaddie tells a person apart from
an agent by the variables a harness sets in the processes it starts
(`HARNESS_ENV_MARKERS` in `@lilcaddie/shared`); that is a heuristic, and a
harness that sets none of them is taken for a person. Two guards keep a
name what the person made it: the pre-tool hook refuses a shell command
that sets or clears the name or one of those variables, or that starts a
program with the environment cleared, and the session-start hook warns a
session when another of its name was heard from in the last half hour
(`sessionsSharingName` in `../activity/fleet.ts`, from the name each prompt
and token reading records).

A message is a claim by its sender, like any other text an agent writes. It
cannot pass a gate, approve a decision or complete a run.

## Adding a field

Add it to `messageInputSchema`. The recorded type, the hub's wire format and
the MCP tool's arguments are all derived from that schema. Keep it optional:
events already in a ledger do not have it.
