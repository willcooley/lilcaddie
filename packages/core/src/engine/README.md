# engine

Runs loops against the store. This is where the pure parts (`../loop`,
`../orchestrator`, `../artifact`) meet the database, and the only place that
moves a run.

`Engine` in `engine.ts` is the public face: one method per operation, each
delegating to a function in a module beside it, after a check of its own
where it needs one, as approving a run first refuses a call from inside an
agent's process and a run whose residue cannot be read. Those functions
all take an `EngineContext` (the store, the loops, the policy, the actor).

| Module               | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `engine.ts`          | The `Engine` class                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `context.ts`         | `EngineContext`, input schemas, lookups. The bottom layer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `cursor.ts`          | The compare-and-swap pointer to "where are we"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `runs.ts`            | Start, pause, resume, abort, end; entering a phase                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `records.ts`         | Evidence, outputs, decisions, human approval                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `observe.ts`         | Evidence from a command lilcaddie runs itself; freshness                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `invariants.ts`      | Project-wide protected files, and the human break-glass                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `advance.ts`         | Evaluate the gates and invariants, apply the policy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `conformance.ts`     | Numbered checks that the record backs what it claims                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `rebuild.ts`         | What the rows of six tables (evidence, outputs, approvals, waivers, gate results, break-glasses) should hold, worked out from the events alone, and `rowDifferences`: each stored row that differs, and each row the events state that is not stored. `C11` in `conformance.ts` reads it                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `signing.ts`         | Signatures on human-only actions; keys and approvers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `run_artifacts.ts`   | Render and verify a run's artifacts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `instructions.ts`    | A reviewer's instructions, written from the specification and the change alone and recorded as an artifact; what the `instructed` gate is told                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `routing.ts`         | The orchestrator's move between runs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `status.ts`          | The read-only view of the current run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `history.ts`         | Read-only, across runs: the runs there are, how each phase's gates last came out, decisions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `describe.ts`        | That view as the text an agent or a person reads                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `exposure.ts`        | Records what a status showed an agent: the instructions by hash, the memories by id                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `briefing.ts`        | What is looked up for a prompt: where the names in it are defined, what was learned of them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `tuning.ts`          | Read-only: how phases came out, beside each version of the instructions and each memory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `track_record.ts`    | Moves the memories a status chose a few places, by how the phases shown them came out                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `residue.ts`         | A run's residue (`runResidue`): every waiver in force for it or used by its judgings, read as they stand now, its break-glasses, repins and accepted changes, and each gate that last passed on a basis other than `files`, `observed` or `approval`, or was not enforced; the lines `approve` and `residue` print, the residue as a page where a person approves is sent it, marked not readable where it could not be read (`residueSent`), the report's exceptions, where a record that cannot be read is listed as a line saying so, how a basis is worded (`basisShown`); and what a run's checks let through, given in answer to a review that states its method, with the caveat an `author` record carries |
| `review_findings.ts` | What the reviews of a run found, read back from its `gates.evaluated` events by visit to a phase: the earlier findings a later review must answer, and how each finding that sent the work back ended                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `waivers.ts`         | Waivers: an agent's narrow one for its run, a person's of any scope, settling one, the list with the unused marked                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `learning.ts`        | Drafts a lesson when a check fails repeatedly and then passes; a person keeps or rejects it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `roles.ts`           | Whose turn a phase is, where a loop says (`by`, `apartFrom`): who the caller is, and the refusal of an agent the phase is not for                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `run_sessions.ts`    | Which harness sessions have worked on a run (`run.session-joined`, `run_sessions`), and which holds its phase (`keepRunLease`, `lease.*`): a session’s stop judges only a run it holds, or one it is one of where nobody holds it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `passkey.ts`         | Checking a device's signature: a passkey's WebAuthn assertion, with Node's own `crypto`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `report.ts`          | Read-only: what happened over a stretch of time, counted from the record, and that as a page of Markdown for a person                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `attach.ts`          | `attachRun`: a completed run's record kept in the repository's history, naming the commits made since the run started (`run.attached`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `claims.ts`          | Read-only: for a range of commits, whether each run a commit claims has a record there that holds, is completed and signed, and names the commit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Modules import downwards only; `context.ts` imports only types, from
`signing.ts`.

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
  └─ complete  → status: completed; artifacts rendered once more (as on abort)
```

## `advance`, step by step

```
1. read the run; if it is not active, return `not-active` and change nothing
2. render the phase's declared artifacts          (so a gate reads fresh files)
   and note each changed file of the working tree
3. evaluate every gate, then the invariants       OUTSIDE any transaction:
                                                  commands take seconds or minutes
   if all passed and a file changed meanwhile that neither lilcaddie nor a
   gate (`context.wrote`) wrote, return `concurrent` naming it, and write
   nothing: the pass was judged on files that are no longer there
4. decideAfterGates(...)                          pure; no I/O
5. one transaction, guarded by a compare-and-swap on the run's iteration:
     gates.evaluated  + gate_results rows
     decision.made    + decisions row
     the move itself  (phase.entered / run.escalated / run.completed ...)
     cursor.moved
   if another process got there first, nothing is written: `concurrent`
```

Step 5 is why two agents advancing the same run cannot both win, and why a
crash between steps 3 and 5 leaves the run exactly where it was. The check
at the end of step 3 is why a pass cannot stand for files another session
changed while the gates ran. A gate that writes a file of its own says so
with `context.wrote`, and the shared gates do; a gate whose command writes
files git does not ignore is caught by the check, and such files belong in
`.gitignore`. Both kinds of `concurrent` carry a `reason` saying which it
was. Outside git there is nothing to compare, and git is not asked.

The rest of what is written for a run is guarded the same way, against a run
read before the transaction opened. Evidence, outputs, decisions and a
person's approval check inside their transaction that the run is still in the
phase and status it was read in (`assertRunAsRead` in `runs.ts`), and observed
evidence that its command did not finish in a later phase than it started; a
status change (`setRunStatus`, `endRun`) only moves the run from the status
it was read with. Either way, if the run moved, nothing is written and the
caller gets `E_CONCURRENT`. A retry of the same phase is not a move, so a
record made while another process retried still lands.

The rest of what is written for a run is guarded the same way, against a run
read before the transaction opened. Evidence, outputs, decisions and a
person's approval check inside their transaction that the run is still in the
phase and status it was read in (`assertRunAsRead` in `runs.ts`), and observed
evidence that its command did not finish in a later phase than it started; a
status change (`setRunStatus`, `endRun`, `repin`) only moves the run from the
status it was read with. Either way, if the run moved, nothing is written and
the caller gets `E_CONCURRENT`. A run that left the phase and came back to it
has moved too: the check compares where the run last entered a phase
(`phaseEnteredSeq`), not only which phase it is in. A retry of the same phase
is not a move, so a record made while another process retried still lands.

`checkGates` is steps 2 and 3, then records the gate results
(`gates.evaluated`); it decides nothing and never moves the run. If the run
was judged again or moved while it judged, it still answers but records
nothing, so its older results never stand in front of newer ones.

## Rules

- **One transaction per state change: the event and its projection.** Use
  `emit(ctx, tx, kind, payload, runId)`; never write a projection alone. (D8)
- **Validate before the transaction.** Inputs from agents are parsed with the
  schemas in `context.ts` (`parseInput`), never cast.
- **Human-only operations call `assertHuman`.** Approving, rejecting,
  break-glass, re-pinning, and creating, protecting or enrolling a signing
  key refuse to run inside an agent process.
- **Errors are prompts.** Throw `LilCaddieError` with a `code` and a `hint` that
  says what to do next; the agent reads it.

## Adding an operation

1. Write a function taking `EngineContext` in the module it belongs to.
2. Expose it on `Engine` with one line. The method's type is derived from the
   function, so the signature is stated once.
3. If it changes state, add its event kind to `EVENT_KINDS` in
   `../store/ledger.ts` and write the event with its projection.
4. Surface it where it should be reachable: a tool in `apps/mcp`, a command in
   `apps/cli`, or both.

## What waits for a person

`catch_up.ts` builds one item for each thing that waits (`NeedsYou`). A held
decision's item carries its reason, the agent's recommendation, up to six of
its options (`decisionOptions` reads them back from the row) and its
choices, each a label and a command. A stopped run's item carries up to
three of the checks that last failed. **A command in an item holds ids and
an option's number, never text an agent wrote**: a brief's commands are
copied into a shell.

A person may approve one held decision with a choice (`HumanAction.chosen`).
`resolveDecision` in `records.ts` checks it (1 to 2,000 characters, only
with an approval, only for a decision an agent recorded) and
`settleDecision` puts `chosen` and `recommended` into the payload that is
signed, sets the row's `chosen`, and has the memory say a person chose it.
An approval without a choice writes exactly what it always did.
