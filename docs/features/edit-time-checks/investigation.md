# Edit-time checks — investigation

## How it works today

**After a tool call.** `handleHook` in `packages/harness/src/hooks.ts`
returns `postTool(...)` for the `post-tool` and `post-tool-failure` events
before it opens the project, so the post-tool path has no `Engine`. `postTool`
(same file) does three things: it records the call with `logActivity`
(`packages/core/src/project/log_activity.ts`, which opens the store by
itself, writes one activity row and keeps the session's lease), it asks
`touchedByShell` whether a shell command changed another agent's reserved
files, and it collects messages from other agents with `newMessages`. What
it has to say is joined and returned through `addContext(harness,
'post-tool', text)`, which wraps it as `additionalContext` in the shape each
harness takes and truncates it to `MAX_REASON_CHARS` (6,000). It judges no
gate.

**Which files a tool call changed.** `targetPaths(toolInput, root, cwd)` in
`hooks.ts` reads the paths from a file tool's input (`file_path`, `path`,
`edits[].file_path`, the `*** Update File:` lines of a patch) and returns
them relative to the repository, leaving out any outside it. `READ_TOOLS`
names the tools that only read. The pre-tool guard uses both. A shell
command's writes are not seen by either.

**Judging gates.** `evaluateGates(ctx, gates, registry)` in
`packages/core/src/loop/gates.ts` runs each gate through `runGate` and
returns `GateResult[]`; it writes nothing. It is called for a phase from
`judge` in `packages/core/src/engine/advance.ts`, which `checkGates` (the
`gate_check` tool and the stop hook's path) and the advance path both use,
and both record the results with `recordGateResults`: that is what counts a
gate evaluation, and the advance path is what uses an attempt. `grepGate`
(`gates.ts`) reads every file matching the gate's `path` globs under the
root with `matchFiles`, and with `absent: true` fails when any line matches
the pattern, naming up to `MAX_REPORTED` hits as `file:line: text`. It is
synchronous and takes no list of files.

**Gate definitions.** `packages/core/src/loop/definition.ts` holds one zod
schema per gate type, all sharing `gateBase` (`id`, `message`, `mode`).
Schemas are `strictObject`, so an unknown key such as a quick marker is
refused when the loop is loaded. No shipped loop under
`packages/harness/flows` has a `grep` gate; their gates are `custom`,
`output`, `evidence`, `unchanged`, `approval` and `artifact`.

**Guard mode.** `handleHook`'s pre-tool branch reads `project.guardMode`
(`enforce` or `monitor`) to decide between refusing and recording. The
post-tool branch does not read it.

## Relevant code

- `packages/harness/src/hooks.ts` — `postTool`, `handleHook`: where quick checks would be run and their text added. `targetPaths`, `READ_TOOLS`, `addContext`, `truncate` use: reusable as they are.
- `packages/core/src/loop/definition.ts` — `gateBase`, `grepGateSchema`, `gateSchema`: where a gate would be marked quick, and where a mark on the wrong kind of gate would be refused.
- `packages/core/src/loop/gates.ts` — `grepGate`, `evaluateGates`, `GateResult`, `MAX_REPORTED`, `MAX_FILE_READ_BYTES`: the existing check a quick tier would reuse on a list of files.
- `packages/core/src/project/log_activity.ts` — `logActivity`: how a hook writes to the record without an engine (used for `guard:shell-touched-reserved`).
- `packages/core/src/engine/status.ts` — the status view: `run`, `phase` (with its `gates`), used by `preTool` through `engine.status()`.
- `packages/core/src/project/project.ts` — `openProject`, `loadProject`: how a hook opens the project and its loops.
- `packages/core/src/index.ts` — the package's exports; anything new the hook calls is exported here.
- `packages/harness/src/hooks.test.ts` — `describe('post-tool')`: how this area is tested (a temporary project, `hook(harness, event, payload)`).
- `packages/core/src/loop/gates.test.ts`, `packages/core/src/loop/definition.test.ts` — tests for gates and for refusing a bad definition.
- `docs/GUIDE.md` — the gates section; `site/docs.html` is generated from the viewer's docs and is not edited by hand.

## Constraints

- (a) Source is grouped by role inside each package: `packages/core/src/loop/gates.ts`, `packages/core/src/engine/advance.ts`.
- (b) A test sits beside its code: `packages/harness/src/hooks.test.ts`, `packages/core/src/loop/gates.test.ts`.
- (c) Files are lower case with underscores, tests end `.test.ts`: `log_activity.ts`, `hooks_monitor.test.ts`.
- (d) Code used by more than one package lives in `packages/shared/src` (`truncate`, `compileGlob`); code used across the engine is exported from `packages/core/src/index.ts`.
- (e) `harness` imports `core` and `shared`; `core` imports `shared`; never the reverse (`AGENTS.md`).
- `docs/ENGINEERING.md` rules: parse outside data (D1), every state change is a ledger event plus projection in one transaction (D8), one clock and id source (D9), named exports, `readonly`, no `any`.
- The hook must never fail a tool call: `handleHook` catches and returns a note.
- The post-tool hook runs after every tool call, so anything added there is paid on every call.
- Gate schemas are strict; the generated loop JSON schema (`loopJsonSchema`) follows them.

## Unknowns

- How long opening the project (`openProject`, with its trust check) takes on each post-tool call was not measured. Timing one call would say.
- Whether an activity row counts as "the run's history" for the viewer's run page was not checked; `packages/viewer/src/api.ts` would say.
- Custom gates run arbitrary code in process and cannot be stopped after 5 seconds; whether any should be allowed as quick was not settled here.
- Codex, Gemini, OpenCode and Copilot post-tool context has not been tried in those harnesses (the status table in `docs/GUIDE.md` says only Claude Code's hooks have run).
