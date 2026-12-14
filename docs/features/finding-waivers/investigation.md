# Finding waivers — investigation

## How it works today

A phase's exit gates are judged by `evaluateGates` in `packages/core/src/loop/gates.ts`. It calls `runGate` for each gate and turns each `GateOutcome` (`pass`, `message`, optional `evidence`, optional `evaluated`) into a `GateResult` with `toResult`. The engine records each result as a row of `gate_results` (run, phase, attempt, gate, pass, message, `evidence` as JSON) under one `gates.evaluated` event. Nothing between a gate's outcome and its recorded result can set a finding aside.

Two kinds of gate report things a waiver could name:

- The built-in `grep` gate with `absent: true` (`grepGate`, `grepLines`). Each hit is a string `file:line: text`, the text trimmed and cut at 160 characters. It collects at most `MAX_REPORTED` (50) hits and stops, so it does not know every match once there are more than 50.
- The custom gate `security-scan` (`packages/harness/flows/shared/gates/security-scan.mjs`, installed as `.lilcaddie/gates/security-scan.mjs`). It runs each tool's command through `context.exec` and looks only at the exit code; on a non-zero code it quotes the last 25 lines of output. It reads no finding, so it has nothing a waiver could match.

A custom gate is a module whose default export takes `(context, gate)` and returns the same outcome shape; `GateContext` gives it `exec`, `evidence`, `outputs`, `approvals`, `memories` and others, and nothing about waivers.

Records an agent makes that wait for a person exist already: a decision recorded as one-way, or with low confidence, is kept in `decisions` with a status, counted by `pendingDecisionsIn`, and settled by `lilcaddie approve <decision-id>` or `reject`. The engine ends a run in `advance.ts` (`endRun(…, 'completed', …)`), after the last phase's gates pass.

A person's command is told from an agent's in `apps/cli/src/command.ts`: a command marked `humanOnly: true` is refused when the process carries an agent's marks (`E_HUMAN_ONLY`).

The one earlier feature that added a kind of record is would-be refusals: a table `would_be_refusals` in `packages/core/src/store/schema.ts`, a migration `packages/core/drizzle/0010_would_be_refusals.sql` made by `pnpm --filter @lilcaddie/core db:generate`, an event kind `guard.would-refuse` in `EVENT_KINDS` (`packages/core/src/store/ledger.ts`), and `recordWouldRefuse` and `listWouldRefusals` in `packages/core/src/guard/would_refuse.ts`, which append the event and insert the row in one transaction.

Agents reach the engine through MCP tools registered in `apps/mcp/src/server.ts` (`decision_record` is one), and people through commands in `apps/cli/src/commands/`.

## Relevant code

- `packages/core/src/loop/gates.ts` — `GateOutcome`, `GateResult`, `GateContext`, `evaluateGates`, `toResult`, `grepGate`, `grepLines`, `MAX_REPORTED`.
- `packages/core/src/store/schema.ts` — `gateResults`, `decisions`, `wouldBeRefusals`; row types are derived from these.
- `packages/core/src/store/ledger.ts` — `EVENT_KINDS`, `appendEvent`, `liveRun`, `pendingDecisionsIn`.
- `packages/core/src/guard/would_refuse.ts` — the pattern for a record with an event and a projection row.
- `packages/core/src/engine/advance.ts` — `judge`, where gates are judged and a run is completed.
- `packages/core/src/engine/records.ts` — decisions, approvals, and how a person's action is recorded (`emitHuman`).
- `packages/core/src/engine/engine.ts` — the `Engine` the MCP server and the CLI call.
- `apps/cli/src/command.ts`, `apps/cli/src/commands/approval.ts` — `humanOnly` and the human-only commands.
- `apps/mcp/src/server.ts` — the MCP tools.
- `packages/harness/flows/shared/gates/security-scan.mjs` — the scanner gate.

## Constraints

- Every state change is one transaction: a ledger event plus its projection row (D8). No `UPDATE` or `DELETE` on `events`.
- Row types come from the Drizzle schema; a new table needs a generated migration, and `EVENT_KINDS` is the one list of event kinds (R1).
- Data from outside is parsed with zod, never cast (D1). Errors are `LilCaddieError` with a code and a hint (D6). One clock and one id source (D9).
- `core` may not import apps; the MCP tool and the CLI commands call the engine.
- The human-only commands are a person's: an agent must not run them, in tests they are called through the command functions as the existing tests do.
- A gate's recorded evidence must be canonical JSON; `toResult` drops it otherwise.
- Gate files under `.lilcaddie/` are pinned by `trust`; a change to a shipped gate script reaches a project only through `sync`.

## Unknowns

- Whether the grep gate should be given the whole list of matches when there are more than 50. A waiver can only be honoured if every finding is seen; a cap that hides findings would let a gate pass with unseen ones. The plan must choose a larger limit for judging and a refusal past it.
- Whether a run that holds unconfirmed agent waivers should be held by the existing pending-decision mechanism or by a check of its own. Both are possible; the architecture decides.
- How the dashboard and `report.md` show a gate result whose evidence carries waived findings: not read. They show `message` today, so a message that says what was set aside is seen there without change.
- Whether adding four event kinds needs anything beyond the list: `guard.would-refuse` needed only the list entry and its payload, as far as `ledger.ts` shows; the replay and bundle code were not read.
