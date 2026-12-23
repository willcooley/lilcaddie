# loop

What a loop is, how its gates are judged, and what happens after they are.
Nothing here touches the database: these are parsers and pure functions, and
the engine supplies the data they need.

| Module            | Holds                                                                                                                                                                                                                                                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `definition.ts`   | The zod schema for a loop file; `parseLoop` normalizes it                                                                                                                                                                                                                                                             |
| `gates.ts`        | `evaluateGates`: one function per gate type, plus `execCommand`, and `gateExec`, through which gates run commands                                                                                                                                                                                                     |
| `kept_review.ts`  | `keptReviewSchema`: what a gate may keep of a review document it read, for the record of the judging                                                                                                                                                                                                                  |
| `policy.ts`       | `decideAfterGates`, `classifyDecision`: bounded autonomy                                                                                                                                                                                                                                                              |
| `policy_model.ts` | `modelDecision`: the loop policy restated as an ordered table of rules, written from `docs/GUIDE.md` and `docs/ARCHITECTURE.md` with each rule citing its section, and where the guide is silent following `policy.ts`, as its opening comment lists; a test compares `decideAfterGates` with it over generated cases |
| `remote_exec.ts`  | The asking side: `withCommandRunner`, `execOnRunner`, `gitOnRunner` send a command or a git question to a runner; `agreementOnRunner` and `definitionsAgreedOnRunner` ask it whether a person agreed                                                                                                                  |
| `explain.ts`      | `explainIssues`: a definition's schema errors in words, with the nearest key that exists                                                                                                                                                                                                                              |
| `quick_checks.ts` | `runQuickChecks`: the checks run after an edit, before the phase is judged                                                                                                                                                                                                                                            |
| `waivers.ts`      | `covers`, `setAside`, `isWaivable`: which findings a waiver covers, and which gates can have one                                                                                                                                                                                                                      |
| `runner.ts`       | The answering side: `startCommandRunner` runs them on the host, for lilcaddie in the sandbox, each only where a person has agreed to it                                                                                                                                                                               |

Where a runner is named (`LILCADDIE_RUNNER`, or `withCommandRunner`),
`execCommand` does not start the command itself: the runner does. Only
inside the sandbox image (`inSandbox`): anywhere else a named runner is
ignored and the command is run here, since a runner's answer is taken as
what the command did.

A runner started with `requireTrust` looks at its own record of agreements and
its own disk before each command. A loop's command, and a rule pack's
(`packCommand`), must name the digest of the definitions it was taken from,
and is run only where a person agreed to those and they are still there. The
project's own command (`projectCommand`) waits for the agreement to the
project's lint and typecheck commands instead. A refusal is thrown as `E_UNTRUSTED`; everything else that stops a
command comes back as `ran: false`. The engine also asks before it uses the
definitions at all, and no answer is a refusal. The digest is the sandbox's own
word, and what `../project/README.md` says an agreement does not hold back is
not held back here either.

## From a file to a decision

```
.lilcaddie/loops/bugfix.json
   │  parseLoop        unknown keys rejected, defaults filled in, definition hashed
   ▼
Loop { name, hash, phases: [ Phase { gates, outputs, protect, onFail } ] }
   │  evaluateGates(context, phase.gates)      every gate runs; none is skipped
   ▼
GateResult[] { gate, pass, evaluated, enforced, message }
   │  decideAfterGates({allPass, unjudged, repeats, attempt, ...})     pure
   ▼
GateDecision: advance | complete | retry | goto | escalate | abort
```

A loop is data only. It is hashed when parsed, and a run records that hash, so
the ledger shows which version of a loop ran, and a run refuses to continue if
its definition changed underneath it.

## Gate types

| Type         | Passes when                                                                                                                                                                               |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command`    | The command exits with `expectExit` (default 0) before `timeoutMs`                                                                                                                        |
| `file`       | A path matches the glob (or, with `absent`, none does)                                                                                                                                    |
| `grep`       | The pattern is found in the files (or, with `absent`, is not; not judged where a file over 2 MB was left unread)                                                                          |
| `evidence`   | At least `min` records of `kind` exist in this phase or run                                                                                                                               |
|              | With `observed`: runs lilcaddie saw exit as expected, still fresh                                                                                                                         |
|              | With `commands` too: only a run of exactly one of those commands                                                                                                                          |
| `output`     | A declared output is set and valid. Added for you per output                                                                                                                              |
| `unchanged`  | The paths match their hashes from phase entry. Added by `protect`                                                                                                                         |
| `scope`      | Nothing outside the paths changed in the phase. Added by `allow`                                                                                                                          |
| `approval`   | A human approved this phase                                                                                                                                                               |
| `artifact`   | The artifact was rendered and the file is unedited                                                                                                                                        |
| `custom`     | A function registered under that name returns `{pass, message}`                                                                                                                           |
| `instructed` | Instructions were issued for the phase's reviewer in this visit, their file is unedited, the specification and change still match their fingerprint, and the reviewer's document names it |
| `standards`  | What its `stage` asks holds: `resolve`, `enforce`, `bindings` or `approved`. See [`../standards`](../standards/README.md)                                                                 |

An `evidence` gate with `observed` may name in `writes` the files its command
writes, so that a change to them while it runs does not refuse the record.

**Basis.** Each result says under `basis` what it rested on: `observed`,
`reported`, `exit-code`, `files` or `approval`, or `not-judged`.
`builtInBasis` in `gates.ts` gives it for a built-in gate, so a new gate type
needs a case there; a custom gate states its own.

**Meaning.** A loop may name in `meaning` the project files that decide what
its gates' commands do. A run is held to them as it is to its custom gates.

A phase's `reviewer` (`template`, `spec`, `document`, `exclude`) says what
lilcaddie writes a reviewer's instructions from: the artifact template, the
specification's path, the document the reviewer writes, and paths left out of
the change. The paths may use `{{outputs.<key>}}`. The document and the
specification are always left out of the change, so writing the review does not
change what was reviewed. `parseLoop` refuses an `instructed` gate on a phase
with no `reviewer`, and the `Engine` refuses a reviewer whose template is not
defined. The instructions themselves are
built in `../engine/instructions.ts`; the gate reads what was issued through
`GateContext.instructions()`.

A phase's `by` and `apartFrom` say whose the phase is. They add no gate:
an agent the phase is not for is refused before anything is judged, in
`../engine/roles.ts`. `parseLoop` checks only that `apartFrom` names other
phases of the loop.

## Rules for gates

- **A gate fails closed.** Throwing, timing out or returning something
  malformed is a failure. Nothing unevaluated ever counts as passed.
- **A gate has three outcomes.** Passed, failed, or could not be judged
  (`evaluated: false`): a missing tool, no baseline, no git repository. The
  third still fails closed. It exists so the policy can tell "do the work
  again" from "nothing you do will change this": the first spends an
  attempt, the second escalates at once. A command that did not run
  (`ran: false`) says nothing, whatever exit code the gate expects.
- **A refused command ends the judging.** Where a command may not run for want
  of a person's agreement, `evaluateGates` throws that refusal, also where the
  gate caught it or answered without waiting for the command: a gate's answer
  is taken once every command it started has ended. One that it asks for after
  that, having waited for a file or a timer, is not started, and its promise
  never settles, so a refusal of it is not known either. No judging is recorded, and
  no attempt is spent. What was written before the gates ran stays: the
  phase's documents are rendered first.
- **Cut output is not all of it.** `ExecResult.cut` says that the start was
  dropped: a gate that looks for something in `output` cannot then say that it
  is absent.
- **A gate may be observed before it is enforced.** `"mode": "observe"`
  evaluates and records a gate and marks its result `enforced: false`, which
  never blocks. `gatesPass` and `blocks` are the one definition of "blocks".
- **A new gate field is optional and has no default.** A default would be
  written into every normalized gate, change every loop's hash, and strand
  every run in progress. `definition.test.ts` pins a hash to catch it.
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
`../project/custom_gates.ts` builds it from `.lilcaddie/gates/*.mjs`. What a
gate returns is parsed against `gateOutcomeSchema`, never trusted, so a gate
that forgets to return a result fails instead of passing.

A gate that reads a review document may also return `review`: the verdict,
whether it approves, the findings (id, severity, the first 300 characters of
the problem) and the answers it gives to earlier findings. It is parsed
against `keptReviewSchema`; one that does not fit is left out and the gate's
own verdict stands. The engine writes it into the event of the judging, and
on a later visit to the phase gives the gate the findings kept before, through
`earlierFindings()` on its context. That member is absent where no run is
behind the judging (`gate test`, a rehearsal, CI), and a gate reads its
absence as none.

## The policy

`DEFAULT_POLICY` is retry 3, then escalate, at most 30 gate evaluations per
run, counted from its last approval; decisions below 0.5 confidence or marked one-way wait for a human. Its
breaker, `stallAfter`, is off: set, it escalates a phase that has failed that
many times running with the same gates and the same messages. Its token
budget, `maxTokens`, is off too: set, a failing phase escalates once the run
has used that many tokens as the hooks recorded them, counted since the run
started or a person last approved it. The engine reads the count only where
a budget is set, and a budget that is off is left out of what a run pins. A
project overrides it in `.lilcaddie/config.json`, and a phase overrides retry
and `then` with `onFail`.
