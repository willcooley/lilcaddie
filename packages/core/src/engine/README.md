# engine

Runs loops against the store. This is where the pure parts (`../loop`,
`../orchestrator`, `../artifact`) meet the database, and the only place that
moves a run.

`Engine` in `engine.ts` is the public face: one method per operation, each a
single line delegating to a function in a module beside it. Those functions
all take an `EngineContext` (the store, the loops, the policy, the actor).

| Module             | Holds                                                     |
| ------------------ | --------------------------------------------------------- |
| `engine.ts`        | The `Engine` class                                        |
| `context.ts`       | `EngineContext`, input schemas, lookups. The bottom layer |
| `cursor.ts`        | The compare-and-swap pointer to "where are we"            |
| `runs.ts`          | Start, pause, resume, abort, end; entering a phase        |
| `records.ts`       | Evidence, outputs, decisions, human approval              |
| `observe.ts`       | Evidence from a command looprig runs itself; freshness    |
| `invariants.ts`    | Project-wide protected files, and the human break-glass   |
| `advance.ts`       | Evaluate the gates and invariants, apply the policy       |
| `conformance.ts`   | Numbered checks that the record backs what it claims      |
| `signing.ts`       | Signatures on human-only actions; keys and approvers      |
| `run_artifacts.ts` | Render and verify a run's artifacts                       |
| `routing.ts`       | The orchestrator's move between runs                      |
| `status.ts`        | The read-only view of the current run                     |
| `describe.ts`      | That view as the text an agent or a person reads          |

Modules import downwards only; `context.ts` imports no sibling.

## The life of a run

```
startRun(loop)
  └─ tx: run.started + phase.entered + cursor.moved          status: active
        (hashes of protected paths are snapshotted at phase entry)

  agent works, recording as it goes
  ├─ addEvidence      tx: evidence.added   + evidence row
  ├─ setOutput        tx: output.set       + outputs row     (checked against the phase)
  └─ recordDecision   tx: decision.recorded + decisions row  (applied, or pending a human)

advance()                                                    see below
  ├─ advance   → next phase, attempt reset
  ├─ retry     → same phase, attempt + 1, failures become the next prompt
  ├─ goto      → the named earlier phase
  ├─ escalate  → status: escalated; only `approveRun` (a human) reactivates it
  ├─ abort     → status: failed
  └─ complete  → status: completed; artifacts rendered once more
```

## `advance`, step by step

```
1. read the run; if it is not active, return `not-active` and change nothing
2. render the phase's declared artifacts          (so a gate reads fresh files)
3. evaluate every gate                            OUTSIDE any transaction:
                                                  commands take seconds or minutes
4. decideAfterGates(...)                          pure; no I/O
5. one transaction, guarded by a compare-and-swap on the run's iteration:
     gates.evaluated  + gate_results rows
     decision.made    + decisions row
     the move itself  (phase.entered / run.escalated / run.completed ...)
     cursor.moved
   if another process got there first, nothing is written: `concurrent`
```

Step 5 is why two agents advancing the same run cannot both win, and why a
crash between steps 3 and 5 leaves the run exactly where it was.

`checkGates` is steps 2 to 3 only: it reports and records nothing.

## Rules

- **One transaction per state change: the event and its projection.** Use
  `emit(ctx, tx, kind, payload, runId)`; never write a projection alone. (D8)
- **Validate before the transaction.** Inputs from agents are parsed with the
  schemas in `context.ts` (`parseInput`), never cast.
- **Human-only operations call `assertHuman`.** Approving, rejecting and
  resetting refuse to run inside an agent process.
- **Errors are prompts.** Throw `LooprigError` with a `code` and a `hint` that
  says what to do next; the agent reads it.

## Adding an operation

1. Write a function taking `EngineContext` in the module it belongs to.
2. Expose it on `Engine` with one line. The method's type is derived from the
   function, so the signature is stated once.
3. If it changes state, add its event kind to `EVENT_KINDS` in
   `../store/ledger.ts` and write the event with its projection.
4. Surface it where it should be reachable: a tool in `apps/mcp`, a command in
   `apps/cli`, or both.
