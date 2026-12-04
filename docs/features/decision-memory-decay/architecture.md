# A run's decisions stop crowding later runs — architecture

## Approach

One rule, in one new file beside the memory code, applied in the two places
that choose memories to show. The rule looks only at memories of kind
`decision` that came from a run other than the one being served: it counts
the runs of that loop started after the memory was written, and when the
count is more than the repository's number it sets the memory aside. Both
places pass their candidate lists through the rule before the existing
ranking and the existing cap, so whatever would have been chosen next takes
the place. Nothing is written, and searching and listing never pass through
it.

## Components

- `packages/core/src/project/project.ts` — `memory.decisionRuns` in `configSchema`; on `Project`; passed to the engine. Changed.
- `packages/core/src/engine/context.ts` — the number in `EngineOptions` and `EngineContext`. Changed.
- `packages/core/src/memory/decay.ts` — `stillShown`: the rule and its one query. New.
- `packages/core/src/memory/decay.test.ts` — its tests. New.
- `packages/core/src/engine/engine.ts` — `Engine.stillShown`. Changed.
- `packages/core/src/engine/describe.ts` — `shownMemories` applies it and returns the memories chosen with the number of decisions set aside; `relevantMemories` returns its memories; `describeStatus` takes that number as a last argument, 0 by default. Changed. `relevantMemories` accepts what it accepts today and returns the same kind of list; with the setting at `"always"` its result is what it is today. `describeStatus` called as it is today prints what it prints today.
- `apps/cli/src/command.ts`, `apps/mcp/src/server.ts`, `packages/harness/src/hooks.ts` — each place that prints a status calls `shownMemories` and hands its number to `describeStatus`. Changed.
- `apps/cli/src/json.ts` — the status document gains `decisionsNotShown`. Changed.
- `packages/core/src/engine/describe.test.ts` — tests of what a status shows. New: there is no test file for `describe.ts` today; its behaviour is tested through other files.
- `packages/core/src/engine/briefing.ts` — `promptBriefing` applies it. Changed.
- `packages/core/src/engine/briefing.test.ts`, `packages/core/src/project/project.test.ts` — added tests. Changed.

## File placement

- `packages/core/src/memory/decay.ts` — used by: the engine only, within `core`. Kind: source. Role: a read over memories. Copies: `packages/core/src/memory/memory.ts`, beside it.
- `packages/core/src/memory/decay.test.ts` — used by: the test run. Kind: test. Copies: `packages/core/src/memory/memory.test.ts`.
- `packages/core/src/engine/describe.test.ts` — used by: the test run. Kind: test. Role: tests of the file beside it. Copies: `packages/core/src/engine/briefing.test.ts`.

## Data flow

1. A project is opened. `.lilcaddie/config.json` is outside data: `configSchema` is the one place that checks `memory.decisionRuns`, a whole number from 0 to 50 or the word `always`, and rejects anything else. Whether these definitions may be used is decided where it is today, by the trust check.
2. A status is asked for. `relevantMemories` builds its three candidate lists as today. Each list holds at most a few dozen memories (`MAX_CONTEXT_CANDIDATES`).
3. Each list goes through `engine.stillShown(memories, run)`. With the setting at `always` it returns the list untouched and reads nothing. Otherwise, for the decision memories from another run, it makes one query: the start time and the loop of the newest 200 runs of every loop, read once for the call; for each such memory it counts the rows of the loop its scope names that started after the memory was written. The 200 of AC-16 is the limit of that one query, so in a repository with several loops a count sees only the part of the last 200 runs that are its loop's. One query of at most 200 rows per status, whatever the number of memories.
4. A memory with more later runs than the number is set aside; the rest keep their order. The live run counts as a later run for a memory written before it started, and a memory from the live run itself is always kept.
5. The lists are ranked and capped as today. `shownMemories` returns the count of distinct decisions set aside with the memories; each caller that prints a status passes it to `describeStatus`, which adds one line under the memories with how to search for them, and the status document carries it as `decisionsNotShown`.
6. A prompt's briefing does the same with its own list.
7. A search or a listing reads memories directly and is unchanged.
8. Nothing is written, so there is nothing two callers could do to the same record at once.

## Decisions

- **D-1** Use OPT-1: decay by later runs of the loop, the number a setting, `memory.decisionRuns`. Why: it removes the crowding that was measured and writes nothing; a memory already carries its run and its time. Reversible: yes, a setting.
- **D-2** On by default, at three later runs. Why: the default is what most repositories will have, and the measurement says the present default crowds a status by the fourth run. This changes what agents are shown in every repository without anyone asking, and the roadmap says whether decisions stay shown is the owner's to decide: recorded with low confidence so that it waits for them. Reversible: yes, `"always"` restores today's behaviour.
- **D-3** Count runs, not days. Why: the crowding was observed per run, and a repository that is quiet for a month should not lose its decisions for that. Reversible: yes.
- **D-4** No command to keep a decision for good. Why: a person already writes a lasting fact or lesson with `lilcaddie memory add`, and `lilcaddie tune report` already lists memories shown often as candidates; a new mark on a memory would need a column or an event. Reversible: yes; it can be added.
- **D-5** Apply the rule where memories are chosen to be shown, and nowhere in the reads. Why: a search must still find everything; the rule is about what is volunteered. Reversible: yes.
- **D-6** The number left out is returned beside the memories by one new function and passed on by the callers; `relevantMemories` keeps its signature. Why: the exposure record and a dozen tests call `relevantMemories` for the list alone, and a second count made separately would run the query twice. Reversible: yes.

## Alternatives rejected

- OPT-2, summaries of old decisions: rejected because lilcaddie rewrites no memory and asks no model itself, and the project's earlier research found that rewritten context drifts toward short, generic text.
- OPT-3, never shown to another run: rejected as the default because the one useful decision in the project's trial was one carried to the next run; it is available as `decisionRuns: 0`.
- A cap on how many decisions a status shows: rejected because it keeps old decisions competing with new ones for the same places.
- Decay by days: rejected under D-3.
