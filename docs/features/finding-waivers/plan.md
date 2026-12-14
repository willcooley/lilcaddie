# Finding waivers — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. Setting findings aside sits between a gate's outcome and its recorded result (`evaluateGates`); the records follow would-be refusals; the person's commands use `humanOnly`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below (the collection limit by T-9 and T-10, the older build reading new event kinds by T-27, the generated documents by T-41). No conflicts.
- research.md against investigation.md: OPT-1 keeps waivers in the store the way the conventions found already keep records. No conflicts.
- Unknowns carried forward: the dashboard and `report.md` show a gate's message, so they show what was set aside without change; they are not changed here. `lilcaddie ci` judges gates without waivers and still reports a waived finding: left as it is and said in the guide (T-49). Quick checks after an edit were to be left the same way; the build showed that an agent would then be told about a finding it had waived after every edit, so U-7 gives them the waivers.

## Approach

The matching comes first because it is pure and everything else calls it: what a finding is, what a waiver covers, which of several waivers counts. Then the gates learn to report findings and to set covered ones aside, with no store involved. Then the store keeps waivers and the engine hands the ones in force to the gates and holds a run that ends with unconfirmed ones. The MCP tools and the CLI commands sit on the engine and can be built at the same time as each other (U-4 and U-5); the documents come last.

## Work units

### U-1 Matching a waiver to a finding

Files: `packages/core/src/loop/waivers.ts`, `packages/core/src/loop/waivers.test.ts`
Depends on: none

- [x] T-1 [AC-1] Add the `Finding` shape (rule, file, line number, trimmed line text) with its zod schema `findingSchema` (`packages/core/src/loop/waivers.ts`)
- [x] T-2 [AC-11] Add `WAIVER_SCOPES` as an `as const` tuple: `finding`, `file`, `path`, `everywhere`, narrowest first (`packages/core/src/loop/waivers.ts`)
- [x] T-3 [AC-1] [AC-22] Add `covers(waiver, gate, finding)`: a `finding` waiver matches gate, rule, file and trimmed line text, never the line number (`packages/core/src/loop/waivers.ts`)
- [x] T-4 [AC-5] [AC-11] Make `covers` match a `file` waiver by gate and file, a `path` waiver by gate and glob with `globMatch`, an `everywhere` waiver by gate (`packages/core/src/loop/waivers.ts`)
- [x] T-5 [AC-1] [AC-3] [AC-19] Add `setAside(findings, gate, waivers)`, returning the findings left and, for each one covered, the narrowest waiver that covers it (`packages/core/src/loop/waivers.ts`)
- [x] T-6 [AC-17] Add `isWaivable(gate)`: true only for a `grep` gate with `absent: true` (`packages/core/src/loop/waivers.ts`)
- [x] T-7 [AC-1] [AC-3] [AC-5] [AC-11] [AC-17] [AC-19] [AC-22] Test each scope, the moved line, the narrowest waiver, an uncovered finding and which gates are waivable (`packages/core/src/loop/waivers.test.ts`)

### U-2 Gates that set findings aside

Files: `packages/core/src/loop/gates.ts`, `packages/core/src/loop/gates_waivers.test.ts`
Depends on: U-1

- [x] T-8 [AC-1] Add optional `findings` and `findingsCut` to `GateOutcome`, and optional `waivers` to `GateContext`; its three builders (`gateContext` in `advance.ts`, `routing.ts`, `project/ci.ts`) need no change while it is optional (`packages/core/src/loop/gates.ts`)
- [x] T-9 [AC-1] Have `grepLines` take the most matches to collect, `grepGate` asking for `MAX_WAIVABLE_FINDINGS` (2,000) and showing `MAX_REPORTED` in its message; `runQuickChecks`, its other caller, keeps `MAX_REPORTED` (`packages/core/src/loop/gates.ts`)
- [x] T-10 [AC-3] Have `grepGate` return its matches as findings, with `findingsCut` true when the limit was reached (`packages/core/src/loop/gates.ts`)
- [x] T-11 [AC-1] [AC-3] In `evaluateGates`, for a failed outcome with findings that were not cut, call `setAside`; pass the gate when none is left (`packages/core/src/loop/gates.ts`)
- [x] T-12 [AC-2] Say in the result's message how many findings were set aside, and keep them with their waiver ids in its evidence under `waived` (`packages/core/src/loop/gates.ts`)
- [x] T-13 [AC-3] Ignore, with the gate's own verdict kept, a `findings` list from a custom gate that `findingSchema` rejects (`packages/core/src/loop/gates.ts`)
- [x] T-14 [AC-1] [AC-2] [AC-3] Test a grep gate with all findings waived, some waived, none waived, more matches than the limit, and a custom gate with a malformed list (`packages/core/src/loop/gates_waivers.test.ts`)

### U-3 The record of waivers

Files: `packages/shared/src/ids.ts`, `packages/core/src/engine/bundle.ts`, `packages/core/src/store/schema.ts`, `packages/core/src/store/ledger.ts`, `packages/core/drizzle/0013_waivers.sql`, `packages/core/drizzle/meta/0013_snapshot.json`, `packages/core/drizzle/meta/_journal.json`, `packages/core/src/engine/waivers.ts`, `packages/core/src/engine/waivers.test.ts`, `packages/core/src/engine/engine.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/loop/policy.ts`, `packages/core/src/loop/policy.test.ts`, `packages/core/src/index.ts`, `packages/core/src/engine/README.md`
Depends on: U-1, U-2

- [x] T-15 [AC-4] Add the id kind `waiver` with prefix `v`, because `w` is the work queue's (`packages/shared/src/ids.ts`)
- [x] T-16 [AC-4] Add the kinds `waiver.recorded`, `waiver.confirmed`, `waiver.refused`, `waiver.revoked` to `EVENT_KINDS` (`packages/core/src/store/ledger.ts`)
- [x] T-17 [AC-4] [AC-20] Add the table `waivers`: id, gate, scope, rule, file, line text, path, reason, who, whether an agent, run, state, who settled it, when, event sequence (`packages/core/src/store/schema.ts`)
- [x] T-18 [AC-4] Generate the migration with `pnpm --filter @lilcaddie/core db:generate --name waivers` (`packages/core/drizzle/0013_waivers.sql`, `packages/core/drizzle/meta/0013_snapshot.json`, `packages/core/drizzle/meta/_journal.json`)
- [x] T-19 [AC-4] [AC-5] Add `recordWaiver`, appending `waiver.recorded` with `appendEvent` and inserting the row in one transaction, an agent's in state `awaiting` (`packages/core/src/engine/waivers.ts`)
- [x] T-20 [AC-18] Refuse `recordWaiver` from an agent when `liveRun` finds no run, with `E_NOT_ACTIVE` (`packages/core/src/engine/waivers.ts`)
- [x] T-21 [AC-17] Refuse a gate that is not in the run's phase or for which `isWaivable` is false, naming the phase's waivable gates (`packages/core/src/engine/waivers.ts`)
- [x] T-22 [AC-6] Refuse an agent's waiver of scope `path` or `everywhere` with `E_HUMAN_ONLY`, naming the person's command (`packages/core/src/engine/waivers.ts`)
- [x] T-23 [AC-14] [AC-15] Refuse a reason shorter than 20 or longer than 500 characters after trimming, with `E_INVALID_INPUT` (`packages/core/src/engine/waivers.ts`)
- [x] T-24 [AC-16] Refuse an agent's twenty-first waiver in one run, counted inside the transaction (`packages/core/src/engine/waivers.ts`)
- [x] T-25 [AC-11] Add `recordHumanWaiver`, any scope, state `in-force`, its event through `emitHuman` (`packages/core/src/engine/waivers.ts`)
- [x] T-26 [AC-9] [AC-10] [AC-12] Add `settleWaiver` for confirm, refuse and revoke, each reading the row and writing in one transaction through `emitHuman`, refusing a waiver not in the state the action needs (`packages/core/src/engine/waivers.ts`)
- [x] T-27 [AC-7] Add `waiversInForce(conn, runId)`: every `in-force` waiver, plus the `awaiting` ones of that run, at most 1,000, newest first (`packages/core/src/engine/waivers.ts`)
- [x] T-28 [AC-20] [AC-21] Add `listWaivers`, newest first, at most 200, each marked `unused` when it is in force and the latest result of its gate names no finding it covered (`packages/core/src/engine/waivers.ts`)
- [x] T-29 [AC-4] Pass a reason through `withoutSecrets` before it is kept (`packages/core/src/engine/waivers.ts`)
- [x] T-30 [AC-1] [AC-7] Give `gateContext` the run's `waiversInForce` (`packages/core/src/engine/advance.ts`)
- [x] T-31 [AC-8] Add `unconfirmedWaivers` to `GateDecisionInput`: when the gates pass on the final phase with any, `decideAfterGates` escalates with rule `waivers.unconfirmed`, naming them (`packages/core/src/loop/policy.ts`)
- [x] T-32 [AC-8] Pass the run's `awaiting` waiver ids to `decideAfterGates`, its one caller (`packages/core/src/engine/advance.ts`)
- [x] T-33 [AC-4] [AC-9] [AC-11] [AC-20] Add `recordWaiver`, `recordHumanWaiver`, `settleWaiver` and `waivers` to `Engine` (`packages/core/src/engine/engine.ts`)
- [x] T-34 [AC-4] Export the two modules' functions and types (`packages/core/src/index.ts`)
- [x] T-35 [AC-4] [AC-5] [AC-6] [AC-7] [AC-9] [AC-10] [AC-11] [AC-12] [AC-14] [AC-15] [AC-16] [AC-17] [AC-18] [AC-20] [AC-21] Test the record: one event and one row a call, each refusal changing nothing, the states, another run not seeing an unconfirmed waiver, the unused mark, a second confirm refused, a ledger with the new kinds read back (`packages/core/src/engine/waivers.test.ts`)
- [x] T-36 [AC-8] Test the escalation on the final phase and its absence on an earlier one (`packages/core/src/loop/policy.test.ts`)
- [x] T-37 [AC-4] Add the module to the folder's README (`packages/core/src/engine/README.md`)
- [x] T-56 [AC-1] Add `waiversInForce(runId)` to `Engine`, for the hook (`packages/core/src/engine/engine.ts`)
- [x] T-55 [AC-9] [AC-10] [AC-12] Add the three kinds a person's settling writes to `HUMAN_EVENT_KINDS`, so that a bundle from a project that accepts only signed actions checks their signatures (`packages/core/src/engine/bundle.ts`)

### U-4 The agent's tools

Files: `apps/mcp/src/server.ts`, `apps/mcp/src/waiver_tool.test.ts`, `apps/mcp/src/server.test.ts`, `apps/mcp/README.md`
Depends on: U-3

- [x] T-38 [AC-4] [AC-5] [AC-6] Add the tool `waiver_record` (gate, scope `finding` or `file`, rule, file, line text, reason), calling `engine.recordWaiver` (`apps/mcp/src/server.ts`)
- [x] T-39 [AC-20] Add the tool `waiver_list`, calling `engine.waivers` (`apps/mcp/src/server.ts`)
- [x] T-40 [AC-4] [AC-6] [AC-20] Test both tools through the server, a wide scope refused (`apps/mcp/src/waiver_tool.test.ts`)
- [x] T-41 [AC-4] Add both tools to the server's README (`apps/mcp/README.md`)
- [x] T-53 [AC-4] [AC-20] In the test of the tool surface, name the thirty-one tools, `waiver_list` among the read-only ones (`apps/mcp/src/server.test.ts`)

### U-5 The person's commands

Files: `apps/cli/src/commands/waiver.ts`, `apps/cli/src/cli.ts`, `apps/cli/src/json.ts`, `apps/cli/src/cli_waiver.test.ts`, `apps/cli/src/commands/README.md`
Depends on: U-3

- [x] T-42 [AC-11] Add `lilcaddie waive <gate> --scope <scope> --reason <text>` with `--rule`, `--file`, `--line`, `--path`, marked `humanOnly`, calling `engine.recordHumanWaiver` (`apps/cli/src/commands/waiver.ts`)
- [x] T-43 [AC-9] [AC-10] [AC-12] Add `lilcaddie waiver <confirm|refuse|revoke> <id>`, marked `humanOnly`, calling `engine.settleWaiver` (`apps/cli/src/commands/waiver.ts`)
- [x] T-44 [AC-20] [AC-21] Add `lilcaddie waivers`, printing each waiver's gate, scope, reason through `oneLine`, who, when and state, with the unused mark (`apps/cli/src/commands/waiver.ts`)
- [x] T-45 [AC-20] Give `lilcaddie waivers` a `--json` form through `printJson`, the kind `waivers` added to `JSON_KINDS` (`apps/cli/src/commands/waiver.ts`, `apps/cli/src/json.ts`)
- [x] T-46 [AC-11] Register `WAIVER_COMMANDS` beside `GUARD_COMMANDS` (`apps/cli/src/cli.ts`)
- [x] T-47 [AC-9] [AC-10] [AC-11] [AC-12] [AC-13] [AC-20] [AC-21] Test each command, and each person's command refused with `E_HUMAN_ONLY` under an agent's marks with no record made (`apps/cli/src/cli_waiver.test.ts`)
- [x] T-48 [AC-11] Add the commands to the folder's README (`apps/cli/src/commands/README.md`)
- [x] T-54 [AC-20] In the test of the JSON list, expect the gate, file and reason as text an agent wrote, the way `agentText` marks it (`apps/cli/src/cli_waiver.test.ts`)

### U-6 The documents

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`
Depends on: U-4, U-5

- [x] T-49 [AC-1] [AC-4] [AC-11] Describe waivers in the guide: who may record which scope, what holds a run, and that quick checks and `lilcaddie ci` do not apply them (`docs/GUIDE.md`)
- [x] T-50 [AC-11] Add the three commands to the viewer's guide (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-51 [AC-11] Regenerate the web guide from the sections; never by hand (`site/docs.html`)
- [x] T-52 [AC-4] Describe the record in the design (`docs/ARCHITECTURE.md`)

### U-7 Quick checks leave out waived findings

Files: `packages/core/src/loop/quick_checks.ts`, `packages/core/src/loop/quick_checks.test.ts`, `packages/harness/src/hooks.ts`, `packages/harness/src/hooks_quick.test.ts`
Depends on: U-2, U-3

- [x] T-57 [AC-1] [AC-3] Give `runQuickChecks` the waivers in force, reporting through `setAside` only the findings left (`packages/core/src/loop/quick_checks.ts`)
- [x] T-58 [AC-1] [AC-7] In `quickChecks`, pass `engine.waiversInForce` for the live run to `runQuickChecks`, its one caller (`packages/harness/src/hooks.ts`)
- [x] T-59 [AC-1] [AC-3] [AC-7] Test a waived finding left out, an unwaived one in the same file still reported, a waiver of another gate (`packages/core/src/loop/quick_checks.test.ts`, `packages/harness/src/hooks_quick.test.ts`)

### U-8 Changes from the code review

Files: `docs/features/finding-waivers/review.md`
Depends on: U-7

- [x] T-60 [R-1] Hold a run whose gates pass while it has an unconfirmed waiver at any phase, by dropping the final-phase condition in `decideAfterGates` (owned by U-3: `packages/core/src/loop/policy.ts`)
- [x] T-61 [R-2] Refuse a person's waiver for a gate id that no loaded loop has (owned by U-3: `packages/core/src/engine/waivers.ts`)
- [x] T-62 [R-3] Compile each path pattern once in `setAside` (owned by U-1: `packages/core/src/loop/waivers.ts`)
- [x] T-63 [R-4] Say in the comment on `findings` that the list must hold every reason the gate failed (owned by U-2: `packages/core/src/loop/gates.ts`)
- [x] T-64 [R-5] [R-6] Say in the guide that a bundle does not check the signature of a waiver's recording, and that a waiver names its gate by id alone (owned by U-6: `docs/GUIDE.md`)
- [x] T-65 [R-7] Left as it is: the tool's fields carry descriptions the engine's schema has no place for (`docs/features/finding-waivers/review.md`)
- [x] T-66 [R-8] [R-9] Left as they are: a person's waiver for a gate that reports no findings is listed as unused, and the three tests that time out under load are not this change's code (`docs/features/finding-waivers/review.md`)
