# Edit-time checks — architecture

## Approach

A `grep` gate with `absent: true` may carry `quick: true` in its loop definition. One new function in the engine, `runQuickChecks`, takes a phase's gates and a list of changed files, runs only the marked gates over only those files with the line matching the full `grep` gate already uses, and returns findings; it reads files and writes nothing. The post-tool hook calls it after a file-changing tool call in an active run, adds what it found to the tool call's reply through the existing `addContext`, and records a finding as an activity row with the existing `logActivity`. Nothing on this path touches `judge`, `checkGates` or `recordGateResults`, so attempts, gate evaluations and the run's position are left alone by construction, and the full gates are judged at stop and advance exactly as before.

## Components

- `packages/core/src/loop/definition.ts` — the `quick` key on the `grep` gate, and the refusal of a mark that cannot be honoured. Changed.
- `packages/core/src/loop/gates.ts` — `grepLines`, the line matching taken out of `grepGate` so both callers share it; `grepGate` calls it with the files `matchFiles` finds, and reports what it reported before. Changed.
- `packages/core/src/loop/quick_checks.ts` — `runQuickChecks`: runs a phase's quick checks over a list of files within a deadline. New.
- `packages/core/src/loop/quick_checks.test.ts` — its tests. New.
- `packages/core/src/index.ts` — exports the new module. Changed.
- `packages/harness/src/hooks.ts` — `postTool` runs quick checks and adds their text. Changed.
- `packages/harness/src/hooks_quick.test.ts` — tests of the hook's part. New.
- `docs/GUIDE.md` — the passage on quick checks. Changed.

## File placement

- `packages/core/src/loop/quick_checks.ts` — used by: the harness package, through `packages/core/src/index.ts`. Kind: source. Role: a part of how gates are judged. Copies: `packages/core/src/loop/remote_exec.ts`, beside `gates.ts`.
- `packages/core/src/loop/quick_checks.test.ts` — used by: nothing. Kind: test. Role: tests the file beside it. Copies: `packages/core/src/loop/gates.test.ts`.
- `packages/harness/src/hooks_quick.test.ts` — used by: nothing. Kind: test. Role: tests one behaviour of `hooks.ts`. Copies: `packages/harness/src/hooks_monitor.test.ts`.

## Data flow

1. The harness runs the post-tool hook with a JSON payload. `parsePayload` in `hooks.ts` is the one place that checks it (zod, `payloadSchema`); a payload that does not parse is treated as empty.
2. `postTool` records the call as it does now. If the call failed, the tool is in `READ_TOOLS`, or `targetPaths` names no file inside the repository, it goes no further. `targetPaths` is the one place that decides a path is inside the repository.
3. It opens the project with `openProject` and reads `engine.status()`. No active run, or no phase gate marked `quick`: it goes no further. Whether this caller may act is not in question: the path only reads files of the repository the hook was called in and writes one activity row, as the hook already does for every call.
4. `runQuickChecks(root, gates, files, deadline)` sorts the files and keeps the first 50 (the largest input it handles; the count left out is returned). For each marked gate it keeps the files matching the gate's `path` globs and calls `grepLines`, which skips a file over `MAX_FILE_READ_BYTES`, stops at `MAX_REPORTED` hits, and checks the clock between files; past 5 seconds it stops and the gate's finding says only that it did not finish.
5. Each failing gate gives one finding: its id and the message the full gate would give. `postTool` joins them, says how many files were left out if any, shortens the text to 4,000 characters, and adds it to the reply with the other context.
6. For each finding `postTool` calls `logActivity` under the name `gate:quick-check`, with the gate, the files and the message. The activity write is one transaction of its own, as for every hook activity; nothing else is stored, so no read is followed by a dependent write.
7. Any error in steps 3 to 6 is caught in `postTool`: the reply goes out without a finding.

## Decisions

- **D-1** Use OPT-1: run the check inside the post-tool hook with the engine's own gate code. Why: the phase's checks are already gates, the hook already has the changed files, and no process is started, which keeps it inside 5 seconds. Reversible: yes, one call in `postTool`.
- **D-2** Only a `grep` gate with `absent: true` may be marked quick. Why: it is the one existing gate whose verdict on a subset of files is true of the whole (a forbidden pattern found in one file fails the gate; a required pattern missing from one file proves nothing), and it runs no outside code, so it can be bounded. Reversible: yes; other kinds can be allowed later without changing a loop file that uses this one.
- **D-3** A finding is recorded as an activity row, not a ledger event. Why: it changes no state of the run, and the hook already records what it sees this way (`guard:shell-touched-reserved`); a ledger event would need a new event kind in the table that is most expensive to change. Reversible: yes.
- **D-4** No shipped loop is given a quick check in this change. Why: none has a `grep` gate, and adding a check to a shipped flow changes what its runs must pass, which is a separate decision. Reversible: yes.

## Alternatives rejected

- OPT-2, `lint-staged`: rejected because it works from files staged in git, which an agent's edit is not, and it starts a process and the configured commands on every edit; it is also a new dependency for something the gate code already does.
- OPT-3, `lefthook`: rejected because it is a separate binary a user would have to install, is built around git hooks, and returns a command's output instead of a gate's message.
- Marking custom gates quick: rejected for now because a custom gate runs a project's own code in process and cannot be stopped at 5 seconds.
