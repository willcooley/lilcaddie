# project

Turns a directory on disk into a running engine. This is the only folder that
knows where files live; everything below it is handed parsed values.

| Module             | Holds                                                                                                                                                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `locate.ts`        | `findProjectRoot`: walk up to the directory holding `.lilcaddie/`, never the home directory's                                                                                                                                                                                            |
| `would_run.ts`     | `whatWouldRun`: the lines a person is shown before agreeing to run a repository's definitions                                                                                                                                                                                            |
| `project.ts`       | `loadProject` (read and validate), `openProject` (plus store and engine)                                                                                                                                                                                                                 |
| `custom_gates.ts`  | `loadCustomGates`: gates from `.lilcaddie/gates/`, imported lazily                                                                                                                                                                                                                       |
| `record.ts`        | `openRecord`: the store alone, for reading history                                                                                                                                                                                                                                       |
| `trust.ts`         | `trustProblem`, `recordTrust`, `forgetTrust`: whether a person has agreed to what this repository's definitions would run, kept by path and digest in the person's own folder. `forgetTrust` takes one repository's entry out; a trial of a harness uses it for its throwaway repository |
| `log_activity.ts`  | `logActivity`: record one call, never throwing                                                                                                                                                                                                                                           |
| `tune.ts`          | `measureCase`: a frozen case's work done again on a clone at its commit, under the definitions as they are now and a candidate's one file; `readCandidate`, `applyCandidate`: what a candidate may change                                                                                |
| `ci.ts`            | `judgeChange`: a checkout judged by a loop's repository-only gates, for a CI job; `judgeFolder`: those gates run in any folder                                                                                                                                                           |
| `github.ts`        | The shapes of what the `gh` program prints (`ghPullRequestSchema`, `ghCommentsPageSchema`, `ghCommentSchema`, `ghStatusSchema`, `ghUserSchema`), which the command line checks its answers against; it runs nothing                                                                      |
| `landing.ts`       | `landBranches`: finished branches combined on a base in a scratch worktree, judged together, and left as one new branch; `finishedWorkBranches`                                                                                                                                          |
| `landing_plan.ts`  | `holdingCandidates`: which candidates hold, by judging a list and then halves of one that fails                                                                                                                                                                                          |
| `message_log.ts`   | `postMessage`, `readMessages`, `recentMessages`, `takeMessages`: agents' messages, the store alone                                                                                                                                                                                       |
| `beside.ts`        | `startBeside`, `startRunBeside`: a run started in a new worktree of its own, with its own record                                                                                                                                                                                         |
| `drive.ts`         | `driveRun`: the rounds of an unattended run, and what is done when one fails or has to wait                                                                                                                                                                                              |
| `queue_drive.ts`   | `driveQueue`: accepted pieces of work driven one after another or several at once, each claim renewed                                                                                                                                                                                    |
| `prepare.ts`       | `prepareCheckout`: the setup commands and copied files a repository names for a new worktree                                                                                                                                                                                             |
| `work_checkout.ts` | `startWorkCheckout`: a ready piece claimed, and the checkout to do it in                                                                                                                                                                                                                 |
| `gate_test.ts`     | `testGate`, `listGateCases`: a custom gate tried on its case files; `gateTypeDeclarations`                                                                                                                                                                                               |
| `rehearse.ts`      | `rehearsePhase`: one phase's gates judged in a store that is thrown away                                                                                                                                                                                                                 |
| `replay.ts`        | `replayRun`, `replayCase`: past gate judgings, and a frozen case, done again                                                                                                                                                                                                             |
| `notify.ts`        | The setting in `notify.json`, and sending a notice or holding it for the quiet hours                                                                                                                                                                                                     |
| `watch.ts`         | `lookAt`, `watchNotices`: what a person should be told of between two looks                                                                                                                                                                                                              |

## What a project is

```
<repository>/
  .lilcaddie/
    config.json             optional: policy overrides and invariants
    approvers.json          optional: the public keys whose approvals count
    origins.json            optional: the public keys of the checkouts whose seals are known
    clubhouse.json          optional: the Clubhouse server records go to, and how much of each
    loops/<name>.json       loop definitions
    orchestrator.json       optional: routes between loops
    artifacts/<name>.json   { "output": "...", "template": "<file>" }
    artifacts/<file>        the template body that JSON names
    gates/<name>.mjs        custom gates: listed at load, imported when judged
        standards/              optional: the risk profile, bindings, packs and catalogues
    gate-tests/             optional: case files for `lilcaddie gate test`
    sandbox.json            optional: the record is kept in the sandbox
    skills/, commands/      sources for `lilcaddie sync` (read by @lilcaddie/harness)
    schema/                 JSON Schemas for editors (generated)
    sync.lock.json, commands.lock.json   what sync and commands install wrote
    state/lilcaddie.db        the store, created on first use (not committed)
    state/checkout.key      this checkout's own private key, made on first use (not committed)
```

`~/.lilcaddie` is not a project. It holds what belongs to a person and not to
a repository: their signing key, their list of applications, and the
commands, skill and launchers `lilcaddie install` puts there. `findProjectRoot`
passes over the home directory for that reason; only `LILCADDIE_ROOT` can name
it.

Definitions are JSON: data, never code. Loading a project executes nothing
from the repository, including its custom gates, which are only listed.

## Opening one

```
openProject(cwd, {actor, gates, signer})
  │
  ├─ findProjectRoot(cwd)        LILCADDIE_ROOT, or the nearest parent with .lilcaddie/
  │
  ├─ loadProject                 read → strip BOM → JSON.parse → zod schema
  │     config.json      → Policy          (defaults filled in), invariants
  │     approvers.json   → the approvers   (when there is one)
  │     gates/*.mjs      → listed and hashed, not imported
  │     loops/*.json     → Map<name, Loop> (each hashed)
  │     artifacts/*.json → Map<name, ArtifactTemplate> (compiled)
  │     orchestrator.json → Orchestrator   (routes checked against the loops)
  │
  │   everything above is validated BEFORE the store is opened
  │
  ├─ openStore(file)             LILCADDIE_DB, or .lilcaddie/state/lilcaddie.db; migrates
  │
  └─ new Engine({...})           if this throws, the store is closed again
        → { project, engine, close }
```

The CLI and the MCP server call this once per command or tool call and close
it afterwards. Nothing is held open, so editing a definition takes effect on
the next call, and a broken one is reported on the next call rather than
crashing a server.

## Three ways in, on purpose

| Function      | Loads definitions | Used for                                                   |
| ------------- | ----------------- | ---------------------------------------------------------- |
| `openProject` | Yes               | Anything that runs or moves a loop                         |
| `openRecord`  | No                | `ledger`, `activity`: readable while a loop file is broken |
| `logActivity` | No                | Recording a call, whatever state the project is in         |

## Rules

- **Parse, never cast.** Every file goes through its zod schema; unknown keys
  are errors, so a typo is reported instead of ignored. (D1)
- **An error names the file** and says how to fix it.
- **Validate before acquiring; release on every path.** (D2)
- **Custom gates are code, and loading must not run code.** `custom_gates.ts`
  lists `.lilcaddie/gates/*.mjs` and wraps each in a function that imports the
  module only when the gate is judged. A caller may also pass gates as
  `openProject(cwd, {gates})`; one passed in code replaces a file of the same
  name.

## Adding a project file

Give it a strict zod schema in `project.ts`, read it in `loadProject` with
`readJson` (which strips a byte-order mark and names the file in errors), and
add it to the `Project` interface. If an artifact could overwrite it, add its
location to the reserved paths in `../artifact/artifact.ts`.

## A round that does not work

`drive.ts` gives every round one ending from `DRIVE_ROUND_ENDINGS`
(`roundEnding`): `worked`, `not-started`, `error`, `timed-out`, `stalled`.
Only `worked` is judged. With `retries` set, an agent whose round ended
`error`, `timed-out` or `stalled` is started again after
`retryWaitSeconds` (10 seconds doubling to 300), until it has failed more
times in a row than the retries; then it is put aside, as every failed
agent is where no retries are set. `not-started` is never retried. With
`stallMinutes` set, `watchForQuiet` reads the newest entry of the activity
record at an interval and fires the round's `AbortSignal` once nothing has
been recorded for that long; an agent stops its command when the signal
fires (`execCommandHere` for a shell agent, `acpRound` for one over the
Agent Client Protocol). Both options are checked by `driveRecovery` before
a run is started. A new ending goes in the tuple first; the compiler then
points at what must handle it.
