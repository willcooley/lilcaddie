# Finding waivers — architecture

## Approach

A gate that can name its findings one by one returns them beside its verdict. `evaluateGates`, the one place every gate's outcome becomes a recorded result, sets aside the findings covered by a waiver in force and passes the gate when none is left. Waivers are records in lilcaddie's store, kept the way would-be refusals are: a ledger event and a row, written in one transaction. An agent records narrow ones through an MCP tool; they count only in its own run and hold that run at its end until a person confirms or refuses them. A person records, confirms, refuses and revokes through `humanOnly` commands. Nothing is added to a loop file, and a project with no waivers is judged as before.

## Components

- `packages/core/src/loop/waivers.ts` — what a finding is, what a waiver covers, which waiver counts. Pure. New.
- `packages/core/src/loop/gates.ts` — `GateOutcome` carries findings; `grepGate` returns them; `evaluateGates` sets covered ones aside. Changed. A gate that returns no findings is treated exactly as today.
- `packages/core/src/engine/waivers.ts` — records, settles and lists waivers in the store. New.
- `packages/core/src/store/schema.ts`, `packages/core/src/store/ledger.ts`, `packages/core/drizzle/0013_waivers.sql` — the table, the four event kinds, the migration. Changed and new.
- `packages/shared/src/ids.ts` — the id kind `waiver`. Changed.
- `packages/core/src/loop/policy.ts`, `packages/core/src/engine/advance.ts` — the run's waivers reach the gates; a final phase that passes with unconfirmed waivers escalates. Changed.
- `packages/core/src/engine/engine.ts`, `packages/core/src/index.ts` — the methods and the exports. Changed.
- `apps/mcp/src/server.ts` — the tools `waiver_record` and `waiver_list`. Changed.
- `apps/cli/src/commands/waiver.ts` — `lilcaddie waive`, `lilcaddie waiver`, `lilcaddie waivers`. New.

## File placement

- `packages/core/src/loop/waivers.ts` — used by: `loop/gates.ts` and `engine/waivers.ts`, two folders of core, and `loop` is the lower one (`engine` already imports `loop`). Kind: source. Role: pure matching. Copies: `packages/core/src/loop/quick_checks.ts`, beside it.
- `packages/core/src/loop/waivers.test.ts` — used by: the loop folder only. Kind: test. Copies: `packages/core/src/loop/quick_checks.test.ts`.
- `packages/core/src/loop/gates_waivers.test.ts` — used by: the loop folder only. Kind: test, apart from `gates.test.ts` because that file is long already. Copies: `packages/core/src/loop/quick_checks.test.ts`.
- `packages/core/src/engine/waivers.ts` — used by: the engine only. Kind: source. Role: one kind of record. Copies: `packages/core/src/engine/retirement.ts`, beside it.
- `packages/core/src/engine/waivers.test.ts` — used by: the engine only. Kind: test. Copies: `packages/core/src/engine/retirement.test.ts`.
- `packages/core/drizzle/0013_waivers.sql`, `packages/core/drizzle/meta/0013_snapshot.json` — made by `drizzle-kit generate`, never by hand. Copies: `packages/core/drizzle/0010_would_be_refusals.sql`.
- `apps/mcp/src/waiver_tool.test.ts` — used by: the MCP server only. Kind: test. Copies: `apps/mcp/src/instructions_tool.test.ts`.
- `apps/cli/src/commands/waiver.ts` — used by: the CLI only. Kind: source. Role: one group of commands. Copies: `apps/cli/src/commands/guard.ts`.
- `apps/cli/src/cli_waiver.test.ts` — used by: the CLI only. Kind: test. Copies: `apps/cli/src/cli_guard.test.ts`.

## Data flow

1. An agent's phase fails a grep gate. The gate's message lists each finding as `file:line: text`.
2. The agent calls `waiver_record`. The arguments arrive from outside the process: the tool's zod input schema checks types, the allowed scopes (`finding`, `file`) and the lengths (reason 20 to 500 characters, rule, file and line text at most 500 each). `recordWaiver` in `engine/waivers.ts` is the one place that decides whether this caller may record this waiver: a live run, a waivable gate of its phase, a narrow scope, fewer than 20 agent waivers in the run. The count and the insert are one transaction, so two sessions cannot pass the limit together.
3. `recordWaiver` appends `waiver.recorded` and inserts the row in state `awaiting`, in that transaction.
4. At the next judging, `gateContext` reads `waiversInForce` for the run: every waiver a person recorded or confirmed, and this run's `awaiting` ones. A project is expected to hold tens of waivers; the read is capped at 1,000 rows, newest first.
5. `grepGate` collects up to 2,000 matches and returns them as findings. Past 2,000 it says the list was cut, and nothing is set aside: the gate fails as it does today.
6. `evaluateGates` calls `setAside`. Findings a custom gate returned are parsed with `findingSchema` first; a list that does not parse is ignored and the gate's own verdict stands. With none left the result passes; its message says how many were set aside and its evidence names each with its waiver.
7. When the final phase passes, `decideAfterGates` is given the run's `awaiting` waiver ids. With any, it escalates and names them; the run does not complete.
8. A person runs `lilcaddie waiver confirm <id>` or `refuse <id>`. The command is `humanOnly`, refused under an agent's marks before the engine is reached. `settleWaiver` reads the row and writes the new state with its event in one transaction, through `emitHuman` so that a project that accepts only signed actions gets a signed one; a waiver already settled is refused, so two people cannot settle one twice.
9. `lilcaddie waivers` lists at most 200, newest first, marking as unused each waiver in force that the latest recorded result of its gate does not name.

## Decisions

- **D-1** Use OPT-1: waivers live in lilcaddie's store, as a table `waivers` with four event kinds and a generated migration. Why: it is the only place an agent cannot write except through a tool that checks what it may do, and it records who acted. Reversible: no. A database opened by this build keeps the table, and the event kinds stay in ledgers. The `events` table itself does not change.
- **D-2** A waivable gate is one that returns findings; of the gates that exist, only a grep gate with `absent: true` does. The scanner gate reads exit codes and is not waivable until it reports findings. Why: a waiver that cannot be matched to a finding would be a switch that turns a gate off. Reversible: yes.
- **D-3** A one-finding waiver matches rule, file and trimmed line text, not the line number. Why: lines move with every edit above them. Reversible: yes.
- **D-4** (changed after review finding R-1: the run is now held at the first phase whose gates pass while a waiver is unconfirmed, not only at its end, so that a refusal makes the gate fail before the run moves past it.) An unconfirmed agent waiver holds the run by a rule of its own in the policy, not as a pending decision. Why: a pending decision escalates at every phase and is settled by `lilcaddie approve` of the whole run, which would confirm waivers a person had not looked at one by one. Reversible: yes.
- **D-5** Unused waivers are worked out when listed, from the latest recorded result of the gate, and nothing is stored about use. Why: no second fact to keep in step. Reversible: yes.
- **D-6** The grep gate collects up to 2,000 matches for judging and sets nothing aside past that. Why: a waiver can be honoured only when every finding was seen. Reversible: yes.
- **D-7** `lilcaddie ci` does not apply waivers in this change. Why: it judges gates outside a run; adding them is separate work and nothing here prevents it. Reversible: yes. Quick checks after an edit were first left out too; the build showed an agent would be told of a finding it had waived after every edit, so `runQuickChecks` is given the waivers in force (plan U-7).

## Alternatives rejected

- OPT-2, a suppression file in the repository: rejected because an agent can edit a file, so the rule that wider scopes take a person would rest on the pre-tool guard alone, and who decided would be whatever the file says.
- OPT-3, a SARIF baseline with `@microsoft/sarif-multitool`: rejected because no gate produces SARIF today, it would add a little-used .NET tool, and a baseline records that a finding was there before, not that a person judged it acceptable.
- Reusing pending decisions for an agent's waiver: rejected in D-4.
