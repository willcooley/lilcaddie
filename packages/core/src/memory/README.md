# memory

What earlier sessions learned, kept outside any harness so the next session,
in any tool, starts with it.

`memory.ts` holds everything: the input schema, `writeMemory` and
`recallMemories`.

## Shape

A memory is one self-contained sentence with:

- a **scope**: `repo`, `loop:<name>` or `path:<glob>`
- a **kind**: fact, correction, decision, learning, preference, warning
- optional **tags**, and an optional **key**

## Writing

```
writeMemory(tx, input)
  ├─ no key   → insert a new memory
  └─ key      → find the active memory with the same scope and key,
                insert the new one, and mark the old one superseded
  one memory.written event either way
```

Nothing is deleted. A superseded memory stays in the table and in the ledger;
it just stops being recalled.

**An agent replaces a keyed memory only by naming the one it read.** Where
an active memory already has the key, an agent's write must give its id as
`replaces`, and is refused (`E_CONCURRENT`) when that is no longer the
active one: someone else replaced it since the agent read it, and the agent
reads again rather than overwrite what it has not seen. It is the
conditional write of HTTP's `If-Match`. A person's write is not held to
this (`Engine.writeMemory` sets `mustNameReplaced` for agents only), and
`replaces` without a key is refused.

An agent's decision becomes a memory when it takes effect: at once if it was
applied autonomously, on approval if it was held, never if it was rejected.
That happens in `../engine/records.ts`.

## Fading

`decay.ts` holds the rule for which memories a status and a prompt's
briefing still show. `stillShown(memories, runs, runId, decisionRuns)` is
pure: it keeps every memory that is not a decision, every decision that did
not come from a run, and every decision of the run asking; another run's
decision is set aside (`faded`) once more than `decisionRuns` runs of the
loop in its scope started after it was written, or at once when the number
is 0. `"always"` keeps everything. `newestRuns(conn)` is the one query: the
loop and start time of the newest 200 runs. Nothing is written, so recall
and the list return a faded memory as they return any other.

## Notes that no longer match the code

`drift.ts` answers one read-only question for `lilcaddie doctor`: which
memories in force name something that is gone. `namedIn(scope, text)` is
pure: the one file a `path:` scope without a wildcard names, the paths and
bare file names in the text, and the names written as code between
backticks. `noteDrift(conn, root)` looks them up: a path on disk (and, when
missing, whether git would ignore it), a bare file name among the mapped
files, a symbol in `code_symbols` by exact name (the last part of a dotted
name only when some symbol has the first part as its container). It returns data with no
words in it (`DriftReport`); the words are in
`apps/cli/src/commands/note_drift.ts`. It writes nothing and does not
refresh the map. To make it see more or less, change one of the predicates
at the top of the file and add both sides to `drift.test.ts`.

## Recalling

```
recallMemories(conn, {query, scopes, kind, limit})
  ├─ query has words → FTS5 full-text search, ranked by BM25
  └─ otherwise       → newest first
```

Query text is treated as plain words: each is quoted before it reaches SQLite,
so `*`, `:`, `NEAR` and parentheses have no effect. An unknown scope is
refused rather than answered with "nothing", because an empty answer would
read as "nothing was learned".

`recallForPaths(conn, files)` recalls the memories attached to files by a
`path:<glob>` scope: the glob matches the file, or names a directory the file
is under. The code map shows them with a file's outline.

## Staleness

A memory about files can outlive what it describes. One written with a
`path:` scope records the files that scope covered and the hash the code map
held for each (`coveredFiles`), in its row and in its `memory.written`
event. A recall compares those with the map as it is now and returns the
files that changed or are gone as `stale`; `staleNote` turns that into the
caution shown beside the memory.

A stale memory is still recalled. Whether it still holds is for the reader
to check: the file changing does not make the lesson wrong. Staleness is
only as current as the code map, which is refreshed whenever a status is
read. A memory with another scope, or written when the map knew none of the
files, records nothing and is never stale.

`recallByKeyPrefix(conn, prefix)` recalls the repository's memories whose
key starts with a prefix, ordered by key. A family of facts kept under one
prefix can then be read back whole: the notes that describe the application
are `app-purpose`, `app-architecture` and so on (`../profile/README.md`),
and a custom gate reads them through `GateContext.memories`.

The status an agent sees includes the memories relevant to where it is
(`relevantMemories` in `../engine/describe.ts`): first those attached to the
files that differ from the last commit, then the repository's and its loop's.

## Chosen by record

The memories a status and a prompt briefing choose are ordered by text match
or by age first, and then each is moved a few places by how the phases it
was shown in came out (`../engine/track_record.ts`): up when they passed
first time more often than phases do, down when less often. The move is
small on purpose. Being shown where things went well is not the same as
having helped, so a memory moves at most three places, only once it has
been shown in three judged phases, and a `warning` or a `correction` never
moves down: it is shown where things go wrong, which is what it is for.
The run being worked on is left out of the record. `recallMemories`
itself, and so the `memory_recall` tool, ranks by text alone.

## Lessons lilcaddie drafts

When a check fails twice or more in a phase and then passes, the engine
drafts a `learning` memory from the check's own results
(`../engine/learning.ts`): which check, how many times, what it last said.
The draft is a decision waiting for a person and belongs to no run, so it
holds no run back and no session is shown it. `lilcaddie tune report` lists
the drafts; `lilcaddie approve <decision-id>` keeps one and `lilcaddie reject
<decision-id>` turns it down. What is kept is the text the ledger recorded
when the draft was made.

Each lesson has the key `learned-<hash of loop, phase and check>` and the
scope `loop:<name>`. That is how one memory is edited without touching the
rest: a keyed write to the same scope replaces that lesson and no other. A
check with a kept lesson, a waiting draft or a rejected one is not drafted
for again; retire the lesson and it may be.

## Retiring

A memory that no longer holds is retired, not deleted: `retireMemory` writes
one `memory.retired` event and sets `retired_at` and the person's reason on
the row. Like a superseded memory it stays in the table and the ledger and
is no longer recalled; `listMemories({state: 'all'})` shows all three states.
Only a person retires one (`Engine.retireMemory` calls `assertHuman`, and
the command is human-only): a memory may be a warning or a correction, and
an agent that could retire it could remove what was put there to stop it.
No MCP tool retires one. A retired memory's key is free to use again.

An agent that finds a memory no longer holds asks: `requestRetirement`
(`../engine/retirement.ts`, the `memory_retire_request` tool) files a
decision that waits for a person and belongs to no run. The memory is
recalled as before until a person approves it with `lilcaddie approve
<decision-id>`; `lilcaddie memory list` shows what is waiting. Which memory
is retired is read from the ledger as the request was recorded.

## Secrets

`writeMemory` passes the content through `withoutSecrets` before the event,
the row and the full-text entry are written, so all three hold the same
text and none holds a key someone pasted in.

## Changing it

The FTS5 index is in the hand-written migration
`../../drizzle/0001_ledger_guards_and_fts.sql`, not in the Drizzle schema,
and `writeMemory` fills it with its own `INSERT`: there is no trigger. A new
column that should be searchable needs both.
