# Monitor mode for hooks — architecture

## Approach

One setting, `guard.mode`, read with the rest of `.lilcaddie/config.json`
and carried on the loaded project. The pre-tool hook already asks three
questions that can end in a refusal; each is changed to answer with the
reason only, and one place in `handleHook` turns a reason into a reply: a
refusal in enforce mode, or, in monitor mode, a would-be refusal kept in the
record and advice to the agent. The record is a new table with its own
ledger event, written in one transaction like every other record, in a new
folder of the engine beside `activity/` and `work/`. One read command lists
it, and `doctor` and `brief` say when the mode is on.

## Components

- `packages/core/src/project/project.ts` — `guard.mode` in `configSchema`, `guardMode` on `Project`. Changed.
- `packages/core/src/store/ledger.ts` — the event kind `guard.would-refuse`. Changed.
- `packages/core/src/store/schema.ts` — the table `would_be_refusals`. Changed.
- `packages/core/drizzle/0010_would_be_refusals.sql`, `packages/core/drizzle/meta/0010_snapshot.json` — the generated migration. New. `packages/core/drizzle/meta/_journal.json` gains its entry. Changed.
- `packages/core/src/guard/would_refuse.ts` — records one would-be refusal, lists them, counts them since an instant. New.
- `packages/core/src/guard/would_refuse.test.ts` — its tests. New.
- `packages/core/src/guard/README.md` — what the folder is for. New.
- `packages/core/src/engine/engine.ts` — three methods that call the module with the engine's store and actor. Changed.
- `packages/core/src/index.ts` — exports. Changed.
- `packages/harness/src/hooks.ts` — reasons, the one place that replies, the refusal of a write to the settings file. Changed. In enforce mode it accepts every payload it accepts today and returns the same replies, byte for byte; the existing hook tests hold it to that.
- `packages/harness/src/hooks_monitor.test.ts` — tests of both modes. New.
- `apps/cli/src/commands/guard.ts` — the command `lilcaddie guard`. New.
- `apps/cli/src/cli_guard.test.ts` — its tests. New.
- `apps/cli/src/cli.ts`, `apps/cli/src/json.ts`, `apps/cli/src/commands/brief.ts`, `apps/cli/src/commands/doctor.ts` — registration, the JSON kind, the two notices. Changed.

## File placement

- `packages/core/src/guard/would_refuse.ts` — used by: the engine only, within `core`. Kind: source. Role: a record with a ledger event and a table. Copies: `packages/core/src/work/reservations.ts`, a folder per part of the product with the record's functions in one file.
- `packages/core/src/guard/would_refuse.test.ts` — used by: the test run. Kind: test. Role: tests of the file beside it. Copies: `packages/core/src/work/reservations.test.ts`.
- `packages/core/src/guard/README.md` — used by: readers. Kind: document. Role: a folder's README. Copies: `packages/core/src/work/README.md`.
- `packages/core/drizzle/0010_would_be_refusals.sql` — used by: `openStore`. Kind: generated output. Role: a migration. Copies: `packages/core/drizzle/0009_file_reservations.sql`; written by `drizzle-kit generate`, never by hand.
- `packages/core/drizzle/meta/0010_snapshot.json` — used by: `drizzle-kit`. Kind: generated output. Role: a migration's snapshot. Copies: `packages/core/drizzle/meta/0009_snapshot.json`.
- `packages/harness/src/hooks_monitor.test.ts` — used by: the test run. Kind: test. Role: tests of one behaviour of `hooks.ts`. Copies: `packages/harness/src/hooks_checkout.test.ts`.
- `apps/cli/src/commands/guard.ts` — used by: `apps/cli/src/cli.ts` only. Kind: source. Role: a group of commands. Copies: `apps/cli/src/commands/checkout.ts`.
- `apps/cli/src/cli_guard.test.ts` — used by: the test run. Kind: test. Role: tests of one command through the command line. Copies: `apps/cli/src/cli_checkout.test.ts`.

## Data flow

1. A harness calls `lilcaddie hook <harness> pre-tool` with its payload on stdin. The payload is outside data: `parsePayload` in `hooks.ts` is the one place that checks it (`payloadSchema`), as today. No caller is judged: a hook call acts only on the repository it is run in.
2. `handleHook` opens the project. The settings file is outside data: `configSchema` in `project.ts` is the one place that checks it, and rejects a `guard.mode` that is neither value. Whether these definitions may be run at all is decided where it is today, by the trust check in `openProject`.
3. Before anything else, a file-tool call whose target is `.lilcaddie/config.json` is refused, in either mode.
4. The three questions are asked in today's order. Each answers with a reason or nothing. Nothing: the call goes through, as today.
5. A reason in enforce mode: `denyTool`, as today. Nothing is recorded.
6. A reason in monitor mode: `engine.recordWouldRefuse` writes one `guard.would-refuse` event and one row in one transaction (`store.write`), so two hook processes writing at once each append their own event and row, and neither reads before it writes. The reason is at most 6,000 characters when it arrives (`MAX_REASON_CHARS`); secrets are removed and it is cut to 2,000, with a flag. The tool name is cut to 120 characters and the session id to 200, since both come from the payload. Then `adviseTool` tells the agent.
7. If that write fails, the hook's existing `catch` applies: the call goes through and the failure is recorded as a failed `hook:pre-tool` activity. Monitor mode never refuses.
8. A person runs `lilcaddie guard [--hours <n>]`. `--hours` is outside data: `listWouldRefusals` is the one place that checks it, a whole number from 1 to 672. The list is bounded: at most 500 rows, newest first, and the command says when there are more. Anyone who can run the command line in the repository may read it, like every other read command.
9. `lilcaddie brief` asks for a count since the last brief (one `count(*)` over an indexed time), and `lilcaddie doctor` reads `guardMode` from the project.

## Decisions

- **D-1** Use OPT-1: one switch, `guard.mode`, with `enforce` and `monitor`. Why: it is what the spec asks for, it sits beside `checkout.oneWriter`, and monitor both records and tells the agent, as Gatekeeper's `warn` does. Reversible: yes, a setting and one branch.
- **D-2** Keep would-be refusals in a table of their own with a new ledger event kind, not in the activity record. Why: the activity record cuts a message to 500 characters and its arguments to 2,000 in all, and has no column for a session, a phase or a tool, so it cannot meet AC-3 and AC-18; and a would-be refusal is told apart from everything else by its kind (AC-4). Reversible: no. A store opened by this version carries the table and the events for good.
- **D-3** The hook refuses a file-tool write to `.lilcaddie/config.json` in both modes. Why: AC-17. Leaving it to the trust check does not meet it: after the write the hook cannot open the project and lets everything through, which is worse than monitor mode. Reversible: yes, one check. It changes what an agent may do today, so the owner should see it: it is in the impact analysis under "Behaviour that changes".
- **D-4** Record would-be refusals only; a refusal that is enforced stays unrecorded, as today. Why: no criterion asks for it, and recording every refusal adds a store write to enforce mode, which this feature promises not to change. Reversible: yes; the table could take both later with one more column.

## Alternatives rejected

- OPT-2, separate enforce, audit and warn modes: rejected because the spec has one mode, and "record without telling the agent" has no criterion.
- OPT-3, an action for each rule: rejected because the guard's rules are code paths with no public names, and a mixed mode is a non-goal of the spec.
- The activity record for would-be refusals: rejected under D-2.
- A command that sets the mode: rejected because the setting is one of the definitions a person trusts, and lilcaddie does not edit those.
