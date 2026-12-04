# Monitor mode for hooks — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1, AC-2, AC-16 and AC-17 in `handleHook`; AC-3, AC-4 and AC-18 to AC-20 in a new record beside the activity record; AC-5 to AC-7 in `configSchema`; AC-8 to AC-12 in a new read command; AC-13 and AC-14 in `doctor` and `brief`; AC-15 needs no code and gets a test. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below, except the one impact.md says cannot be caught here (the other three harnesses showing the advice), which T-28 writes down as untried. No conflicts.
- research.md against investigation.md: the recommended option (OPT-1: one switch, record and tell) fits: one setting beside `checkout.oneWriter`, and `adviseTool` already builds the reply that tells. No conflicts.
- Names: the spec says "would-be refusal" and "guard mode"; the investigation says "refusal" for what `denyTool` returns. This plan uses "would-be refusal" for the record and `guard.mode` for the setting throughout.
- Unknowns carried forward: (1) the idea's "false-block corpus" holds cases of gates, and this records refusals by the pre-tool hook; nothing here writes to that corpus (a non-goal), and T-28 says so in the roadmap. (2) AC-17: the architecture phase decides whether the hook refuses a write to the settings file or leaves it to the trust check; T-14 is written for the first and is the task to change if it decides otherwise. (3) `catch_up.ts` was read only through `brief.ts`; T-21 uses the `since` instant `catchUp` already returns.
- Review findings R-5 and R-6 (behaviour no test held: the cut of a tool name and a session id, `more` past 500 rows, the "[cut]" mark and the sentence that there are more): answered with tests on the return to the tests phase, four in `packages/core/src/guard/would_refuse.test.ts` and two in `apps/cli/src/cli_guard.test.ts`; no code changes.
- Review findings R-12 and R-13 (the `NaN` in a refused `--hours`, and the `guard` folder importing from `engine`), raised on the second review: Minor, left as the review recommends.
- Review finding R-7 (the guide says "below" for a section that is above): corrected with the documents, under T-45.
- Review finding R-8 (the `summary` output is out of date): set again in the build phase; no file changes.
- Review findings R-9, R-10 and R-11 (a reading tool the hook does not know, would-be refusals unbounded per session, the untested failure of the record): left as the review recommends; R-10 is added to the guide's limits under T-45.

## Approach

The setting (U-1) and the record (U-2) depend on nothing and can be built at
the same time. The hook (U-3) and the command line (U-4) each need both, and
can be built at the same time as each other. The documents (U-5) come last,
when the names of the command and the setting are fixed. The record comes
before the hook because the hook must have somewhere to keep a would-be
refusal before it is allowed to let one through.

## Work units

### U-1 The guard mode setting

Files: `packages/core/src/project/project.ts`, `packages/core/src/project/project.test.ts`
Depends on: none

- [x] T-1 [AC-5] [AC-6] Add `guard: {mode}` to `configSchema`, one of `enforce` or `monitor` from an `as const` tuple, defaulting to `enforce` (`packages/core/src/project/project.ts`)
- [x] T-2 [AC-1] Carry the mode on `Project` as `guardMode`, set in `loadProject` (`packages/core/src/project/project.ts`)
- [x] T-3 [AC-7] Name the two accepted values in the error for a `guard.mode` that is neither (`packages/core/src/project/project.ts`)
- [x] T-4 [AC-5] [AC-6] [AC-7] Test the default, both values, and a rejected value (`packages/core/src/project/project.test.ts`)

### U-2 The record of would-be refusals

Files: `packages/core/src/store/ledger.ts`, `packages/core/src/store/schema.ts`, `packages/core/drizzle/0010_would_be_refusals.sql`, `packages/core/drizzle/meta/0010_snapshot.json`, `packages/core/drizzle/meta/_journal.json`, `packages/core/src/guard/would_refuse.ts`, `packages/core/src/guard/would_refuse.test.ts`, `packages/core/src/guard/README.md`, `packages/core/src/engine/engine.ts`, `packages/core/src/index.ts`, `packages/core/src/engine/report.ts`, `packages/core/src/activity/activity.ts`, `packages/core/src/activity/usage.ts`, `packages/shared/src/env.ts`
Depends on: none

- [x] T-5 [AC-4] Add the kind `guard.would-refuse` to `EVENT_KINDS` (`packages/core/src/store/ledger.ts`)
- [x] T-6 [AC-3] Add the table `would_be_refusals`: reason, whether it was cut, tool, session, harness, run, phase, time, event sequence (`packages/core/src/store/schema.ts`)
- [x] T-7 [AC-3] Generate the migration with `pnpm --filter @lilcaddie/core db:generate --name would_be_refusals` (`packages/core/drizzle/0010_would_be_refusals.sql`, `packages/core/drizzle/meta/0010_snapshot.json`, `packages/core/drizzle/meta/_journal.json`)
- [x] T-8 [AC-3] [AC-4] Add `recordWouldRefuse`, appending the event with `appendEvent` and inserting the row in the same transaction (`packages/core/src/guard/would_refuse.ts`)
- [x] T-9 [AC-18] [AC-19] Cut a reason to 2,000 characters in `recordWouldRefuse`, storing that it was cut (`packages/core/src/guard/would_refuse.ts`)
- [x] T-10 [AC-20] Pass the reason through `withoutSecrets` before it is cut (`packages/core/src/guard/would_refuse.ts`)
- [x] T-11 [AC-8] [AC-9] [AC-10] [AC-11] Add `listWouldRefusals`, newest first, over the last N hours, refusing N outside 1 to `MAX_REPORT_HOURS` with `E_INVALID_INPUT` (`packages/core/src/guard/would_refuse.ts`)
- [x] T-12 [AC-14] Add `countWouldRefusalsSince`, the number kept after an instant (`packages/core/src/guard/would_refuse.ts`)
- [x] T-13 [AC-3] [AC-8] [AC-14] Add `recordWouldRefuse`, `wouldRefusals` and `wouldRefusalsSince` to `Engine`, calling the three functions (`packages/core/src/engine/engine.ts`)
- [x] T-14 [AC-3] Export the module's functions and types (`packages/core/src/index.ts`)
- [x] T-15 [AC-3] [AC-4] [AC-8] [AC-9] [AC-10] [AC-11] [AC-18] [AC-19] [AC-20] Test the record: one event and one row a call, the cut, the secret removed, the order, the hours, the refused range, the empty list (`packages/core/src/guard/would_refuse.test.ts`)
- [x] T-16 [AC-3] Write the folder's README: what the folder is for and how to add to it (`packages/core/src/guard/README.md`)
- [x] T-40 [R-1] Export `checkedHours` beside `MAX_REPORT_HOURS`, used by `insightsReport` and by `listWouldRefusals` (`packages/core/src/engine/report.ts`, `packages/core/src/guard/would_refuse.ts`)
- [x] T-41 [R-2] Export `HOUR_MS` once beside `nowIso` and import it in the three files that each defined it (`packages/shared/src/env.ts`, `packages/core/src/engine/report.ts`, `packages/core/src/activity/usage.ts`, `packages/core/src/guard/would_refuse.ts`)
- [x] T-42 [R-3] Add `liveRun` to the ledger module and call it from `recordActivity` and from `recordWouldRefuse` in place of the copied lookup (`packages/core/src/store/ledger.ts`, `packages/core/src/activity/activity.ts`, `packages/core/src/guard/would_refuse.ts`)
- [x] T-43 [R-4] Stop exporting `MAX_WOULD_REFUSE_REASON_CHARS` (`packages/core/src/guard/would_refuse.ts`)
- [x] T-46 [SEC-4] Write the made-up token of the secret test so that no whole token appears in the source, the test proving the same thing (`packages/core/src/guard/would_refuse.test.ts`)

### U-3 The hook

Files: `packages/harness/src/hooks.ts`, `packages/harness/src/hooks_monitor.test.ts`
Depends on: U-1, U-2

- [x] T-17 [AC-5] [AC-6] Make `secondWriter`, `reservedFile`, `routeToObserve` and `preTool` return the reason a refusal gives, with `handleHook` their one caller wrapping it in `denyTool` (`packages/harness/src/hooks.ts`)
- [x] T-18 [AC-1] [AC-3] In `handleHook`, where `session.project.guardMode` is `monitor`, call `engine.recordWouldRefuse` with the reason, tool, session, harness and phase (`packages/harness/src/hooks.ts`)
- [x] T-19 [AC-2] In monitor mode, reply with `adviseTool`, saying the call would have been refused and giving the reason (`packages/harness/src/hooks.ts`)
- [x] T-20 [AC-17] Refuse a file-tool write to `.lilcaddie/config.json` with `denyTool` in both modes, before the mode is read (`packages/harness/src/hooks.ts`)
- [x] T-21 [AC-1] [AC-2] [AC-3] [AC-4] [AC-5] [AC-6] [AC-16] [AC-17] Test each of the three refusals in both modes, the switch back to `enforce`, and the write to the settings file (`packages/harness/src/hooks_monitor.test.ts`)
- [x] T-22 [AC-15] Test that a failing gate still fails an advance in monitor mode (`packages/harness/src/hooks_monitor.test.ts`)

### U-4 The command line

Files: `apps/cli/src/commands/guard.ts`, `apps/cli/src/cli.ts`, `apps/cli/src/json.ts`, `apps/cli/src/commands/brief.ts`, `apps/cli/src/commands/doctor.ts`, `apps/cli/src/cli_guard.test.ts`, `apps/cli/src/cli_brief.test.ts`, `apps/cli/src/cli_doctor.test.ts`, `apps/cli/src/commands/README.md`
Depends on: U-1, U-2

- [x] T-23 [AC-12] Add `guard` to `JSON_KINDS` (`apps/cli/src/json.ts`)
- [x] T-24 [AC-8] [AC-9] [AC-10] [AC-11] Add the command `lilcaddie guard [--hours <n>]`, printing the mode and `engine.wouldRefusals` with each reason through `oneLine` (`apps/cli/src/commands/guard.ts`)
- [x] T-25 [AC-12] Give `lilcaddie guard` a `--json` form through `printJson`, each reason through `agentText` (`apps/cli/src/commands/guard.ts`)
- [x] T-26 [AC-8] Register `GUARD_COMMANDS` beside `CHECKOUT_COMMANDS` (`apps/cli/src/cli.ts`)
- [x] T-27 [AC-14] In monitor mode, add a line and a JSON field to `brief` with `engine.wouldRefusalsSince(brief.since)` (`apps/cli/src/commands/brief.ts`)
- [x] T-28 [AC-13] In monitor mode, add a finding to `examine` saying the guard refuses nothing (`apps/cli/src/commands/doctor.ts`)
- [x] T-29 [AC-8] [AC-9] [AC-10] [AC-11] [AC-12] Test the list, the hours, the refused range, the empty list and the JSON form (`apps/cli/src/cli_guard.test.ts`)
- [x] T-30 [AC-14] Test the brief's line in monitor mode and its absence in enforce mode (`apps/cli/src/cli_brief.test.ts`)
- [x] T-31 [AC-13] Test the doctor's finding in monitor mode and its absence in enforce mode (`apps/cli/src/cli_doctor.test.ts`)
- [x] T-32 [AC-8] Add the command to the folder's README (`apps/cli/src/commands/README.md`)
- [x] T-44 [R-1] Have `hoursAsked` pass what it parsed, or `NaN`, to `engine.wouldRefusals` and keep no message of its own (`apps/cli/src/commands/guard.ts`)

### U-5 The documents

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/README.md`
Depends on: U-3, U-4

- [x] T-33 [AC-1] [AC-8] Describe `guard.mode` and `lilcaddie guard` in the guide, with what monitor mode does not cover: shell writes, the other three harnesses (`docs/GUIDE.md`)
- [x] T-34 [AC-8] Add the command to the viewer's guide (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-35 [AC-1] Add "try lilcaddie without being stopped" to the viewer's how-to (`packages/viewer/src/docs/sections/howto.ts`)
- [x] T-36 [AC-8] Regenerate the web guide from the sections; never by hand (`site/docs.html`)
- [x] T-37 [AC-1] Record what is built, what is untried, and that would-be refusals are not cases of the false-block corpus (`docs/ROADMAP.md`)
- [x] T-38 [AC-3] Describe the record and the mode in the design (`docs/ARCHITECTURE.md`)
- [x] T-39 [AC-3] List the new folder's README (`docs/README.md`)
- [x] T-45 [R-7] Say "(above)" for the gate's observe mode, and add to the limits that a session held back by `checkout.oneWriter` keeps one would-be refusal a write (`docs/GUIDE.md`)

### U-6 Scanner findings outside the feature

Files: `apps/cli/src/commands/sandbox.ts`, `packages/core/src/loop/explain.ts`, `packages/core/src/orchestrator/git_copy.ts`, `packages/core/src/orchestrator/worktree.ts`, `packages/harness/src/commands.ts`, `packages/viewer/src/worktrunk.ts`, `packages/viewer/src/docs/site.ts`, `packages/viewer/src/web/index.html`, `site/index.html`, `packages/shared/src/theme.test.ts`
Depends on: none

- [x] T-47 [SEC-6] Suppress `detect-child-process` on the six lines that start a program found by a fixed name with a list of arguments, each with its reason (`apps/cli/src/commands/sandbox.ts`, `packages/core/src/orchestrator/git_copy.ts`, `packages/core/src/orchestrator/worktree.ts`, `packages/harness/src/commands.ts`, `packages/viewer/src/worktrunk.ts`)
- [x] T-48 [SEC-7] Suppress `prototype-pollution-loop` on the line that only reads, with its reason (`packages/core/src/loop/explain.ts`)
- [x] T-49 [SEC-8] Suppress `missing-integrity` on the three icon links that hold their picture in the page, with the reason (`packages/viewer/src/docs/site.ts`, `packages/viewer/src/web/index.html`, `site/index.html`)
- [x] T-50 [SEC-5] Suppress `detect-non-literal-regexp` on the line that builds a pattern from another pattern's source, with its reason (`packages/shared/src/theme.test.ts`)
