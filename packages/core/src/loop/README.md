# loop

What a loop is, how its gates are judged, and what happens after they are.
Nothing here touches the database: these are parsers and pure functions, and
the engine supplies the data they need.

| Module          | Holds                                                           |
| --------------- | --------------------------------------------------------------- |
| `definition.ts` | The zod schema for a loop file; `parseLoop` normalizes it       |
| `gates.ts`      | `evaluateGates`: one function per gate type, plus `execCommand` |
| `policy.ts`     | `decideAfterGates`, `classifyDecision`: bounded autonomy        |

## From a file to a decision

```
.looprig/loops/bugfix.json
   │  parseLoop        unknown keys rejected, defaults filled in, definition hashed
   ▼
Loop { name, hash, phases: [ Phase { gates, outputs, protect, onFail } ] }
   │  evaluateGates(phase.gates, context)      every gate runs; none is skipped
   ▼
GateResult[] { gate, pass, message }
   │  decideAfterGates({allPass, attempt, iteration, ...})     pure
   ▼
GateDecision: advance | complete | retry | goto | escalate | abort
```

A loop is data only. It is hashed when parsed, and a run records that hash, so
the ledger shows which version of a loop ran, and a run refuses to continue if
its definition changed underneath it.

## Gate types

| Type        | Passes when                                                        |
| ----------- | ------------------------------------------------------------------ |
| `command`   | The command exits with `expectExit` (default 0) before `timeoutMs` |
| `file`      | A path matches the glob (or, with `absent`, none does)             |
| `grep`      | The pattern is found in the files (or, with `absent`, is not)      |
| `evidence`  | At least `min` records of `kind` exist in this phase or run        |
| `output`    | A declared output is set and valid. Added for you per output       |
| `unchanged` | The paths match their hashes from phase entry. Added by `protect`  |
| `approval`  | A human approved this phase                                        |
| `artifact`  | The artifact was rendered and the file is unedited                 |
| `custom`    | A function registered under that name returns `{pass, message}`    |

## Rules for gates

- **A gate fails closed.** Throwing, timing out or returning something
  malformed is a failure. Nothing unevaluated ever counts as passed.
- **A failure message is a prompt.** It is shown to the agent verbatim, so it
  says what is wrong and what to do next.
- **Gates read through `GateContext`,** never the database. That is what
  keeps them testable with a plain object.

## Adding a gate type

1. Add its schema to the union in `definition.ts`. If it reads only the
   repository, add it to `statelessGateSchema` too, and the orchestrator may
   use it in a route condition.
2. Add its case to the evaluator in `gates.ts`. The `switch` is exhaustive, so
   the compiler points at it.
3. Describe it for the agent in `../engine/describe.ts` (`describeGate`).
4. Test both directions in `gates.test.ts`, including the failure message.

## Custom gates

A `custom` gate names a function in the `GateRegistry` handed to
`evaluateGates`. This folder does not know where the registry comes from;
`../project/custom_gates.ts` builds it from `.looprig/gates/*.mjs`. What a
gate returns is parsed against `gateOutcomeSchema`, never trusted, so a gate
that forgets to return a result fails instead of passing.

## The policy

`DEFAULT_POLICY` is retry 3, then escalate, at most 30 gate evaluations per
run; decisions below 0.5 confidence or marked one-way wait for a human. A
project overrides it in `.looprig/config.json`, and a phase overrides retry
and `then` with `onFail`.
