# project

Turns a directory on disk into a running engine. This is the only folder that
knows where files live; everything below it is handed parsed values.

| Module             | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `locate.ts`        | `findProjectRoot`: walk up to the directory holding `.lilcaddie/`, never the home directory's                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `would_run.ts`     | `whatWouldRun`: the lines a person is shown before agreeing to run a repository's definitions: each command with the folder it runs in, each custom gate and case with all its options, each command of a route                                                                                                                                                                                                                                                                                                                                                     |
| `project.ts`       | `loadProject` (each definition read once, and validated), `openProject` (plus store and engine), `designSettingsOf`: where the theme's CSS goes, `guardModeOf`: the mode `config.json` gives the guard, also where the rest of the project cannot be loaded, and `enforce` where that file is missing, a link, unreadable or invalid                                                                                                                                                                                                                                |
| `custom_gates.ts`  | `loadCustomGates`: a gate for each `.mjs` directly in `.lilcaddie/gates/`, imported when it judges                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `gate_modules.ts`  | `importGate`: a gate, and all it imports, taken from what was read of the gates folder and never from the disk                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `record.ts`        | `openRecord`: the store alone, for reading history                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `trust.ts`         | Whether a person has agreed to what a repository defines, and to its own lint and typecheck commands. `takeDefinitions` reads the definitions once, with their digest; `loadedProblem` asks about what a project was made from, `trustProblem` about what is on disk, `definitionsUnlikeBase` about a branch, `isDefinitionPath` about a changed file; `commandRefusal` answers for a command a sandbox sends. `recordTrust` and `forgetTrust` keep the record, by path and digest, in the person's own folder. A worktree rests on the agreement to its repository |
| `log_activity.ts`  | `logActivity`: record one call, never throwing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `tune.ts`          | `measureCase`: a frozen case's work done again on a clone at its commit, under the definitions as they are now and a candidate's one file; `readCandidate`, `applyCandidate`: what a candidate may change                                                                                                                                                                                                                                                                                                                                                           |
| `ci.ts`            | `judgeChange`: a checkout judged by a loop's repository-only gates, for a CI job; `judgeFolder`: those gates run in any folder                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `github.ts`        | The shapes of what the `gh` program prints (`ghPullRequestSchema`, `ghCommentsPageSchema`, `ghCommentSchema`, `ghStatusSchema`, `ghUserSchema`), which the command line checks its answers against; it runs nothing                                                                                                                                                                                                                                                                                                                                                 |
| `landing.ts`       | `landBranches`: finished branches combined on a base in a scratch worktree, judged together in the project's folder of it, and left as one new branch; `finishedWorkBranches`                                                                                                                                                                                                                                                                                                                                                                                       |
| `landing_plan.ts`  | `holdingCandidates`: which candidates hold, by judging a list and then halves of one that fails                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `message_log.ts`   | `postMessage`, `readMessages`, `recentMessages`, `takeMessages`: agents' messages, the store alone                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `beside.ts`        | `startBeside`, `startRunBeside`: a run started in a new worktree of its own, with its own record                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `drive.ts`         | `driveRun`: the rounds of an unattended run, and what is done when one fails or has to wait                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `queue_drive.ts`   | `driveQueue`: accepted pieces of work driven one after another or several at once, each claim renewed                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `prepare.ts`       | `prepareCheckout`: the setup commands and copied files a repository names for a new worktree                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `work_checkout.ts` | `startWorkCheckout`: a ready piece claimed, and the checkout to do it in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `gate_test.ts`     | `testGate`, `listGateCases`: a custom gate tried on its case files, as they were read for the agreement; `gateTypeDeclarations`                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `rehearse.ts`      | `rehearsePhase`: one phase's gates judged in a store that is thrown away                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `replay.ts`        | `replayRun`, `replayCase`: past gate judgings, and a frozen case, done again                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `notify.ts`        | The setting in `notify.json`, and sending a notice or holding it for the quiet hours                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `watch.ts`         | `lookAt`, `watchNotices`: what a person should be told of between two looks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## What a project is

```
<repository>/
  .lilcaddie/
    config.json             optional: policy overrides, invariants and the other settings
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
  ├─ loadProject                 takeDefinitions: each file is read once, and from those bytes:
  │                              strip BOM → JSON.parse → zod schema
  │     config.json      → Policy          (defaults filled in), invariants
  │     approvers.json   → the approvers   (when there is one)
  │     gates/           → kept in memory and hashed, not imported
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
  wraps each `.lilcaddie/gates/*.mjs` in a function that imports the module
  only when the gate is judged, from the bytes that were loaded. A gate may
  import Node's own modules and the `.mjs`, `.js` and `.json` files under
  `gates/`; one that imports anything else is not judged. A caller may also pass gates as
  `openProject(cwd, {gates})`; one passed in code replaces a file of the same
  name.

- **What was agreed to is what is run.** Loops, settings, approvers,
  templates and gates come from the one reading that the digest is of, so ask
  with `loadedProblem(project)`, never with a second look at the disk. It also
  refuses where the disk no longer holds what was loaded. A definition or a
  template that is a link is refused by name, as is a folder on the way to a
  template that is one, and so is a project whose
  `loops`, `gates` or `artifacts` folder, or one of whose `TRUSTED_FILES`, is
  one (`linkRefused`). `loadApprovers` refuses a linked `approvers.json` the same
  way, for a key is enrolled without the project being loaded. The text of any file of the
  definitions is `definitions.text(file)`, as it was read for the digest:
  `gate test` takes its cases from it, and whoever writes out a skill or a
  command does too. No agreement holds while one of them is a link, or one of
  their folders is a link, holds a `.git` or is one `walkFiles` never enters.
  Where `loops`, `gates`, `artifacts`, `skills`, `commands`, `gate-tests` or
  one of `TRUSTED_FILES` is itself a link, it is named alone, and `trust.ts`
  neither walks nor reads what it leads to. The
  digest is of a text's lines, however they end, and of the bytes of a file that
  is no UTF-8.
- **What a base has is compared with what was loaded.** `ci --trust-base` and
  `land` ask `definitionsUnlikeBase`: each file as it was read against the
  content the base has under exactly that path, beside what git finds changed.
  What could not be compared is refused. `land` also refuses a base that holds
  a link, or anything else but a folder, where a folder of definitions belongs,
  and asks `isDefinitionPath` of every file a candidate changed: letter case
  does not count.
- **Advice on trust is `TRUST_HINT`.** Do not word it again.

## What an agreement does not hold back

- Code that a gate sets out to load past what `gate_modules.ts` refuses: with
  `createRequire` for a path outside `gates/`, with hooks of its own (`registerHooks`) or with
  `Module._compile`. Nothing stops it, so agreeing to a gate is trusting all
  that it does.
- What the agreed code runs or reads itself: the repository's own scripts
  (`pnpm run test`), a command given to `context.exec`, a file or a worker a
  gate opens by its path, the `tree` beside a case of `gate test`. That is the
  repository's code as it is then.
- A command that a gate asks for after its answer was taken is not started, but
  other code the gate left behind goes on.
- A file that a command names, changed between the last look at the disk and
  the command.
- A program of the same user, which can change the record of agreements.
- What a sandbox says it loaded: the digest is its own word.

## Adding a project file

Give it a strict zod schema in `project.ts`, take it in `loadProject` with
`settingsIn` (which strips a byte-order mark and names the file in errors),
add it to the `Project` interface, and to `TRUSTED_FILES` in `trust.ts`, which
is what has it read and agreed to. If an artifact could overwrite it, add its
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
