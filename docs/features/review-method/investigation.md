# The review method on the record — investigation

## How it works today

**Recording evidence.** `addEvidence` (`packages/core/src/engine/records.ts`) parses its input with `evidenceInputSchema` (`engine/context.ts`): a strict object of `kind`, `summary` and optional `data`, so any other field is refused today. It needs a live run (`requireActive`), checks the caller's turn where the phase has roles (`assertTurn`), takes secrets out, and in one transaction emits `evidence.added` with `{kind, summary, data, phase}` and inserts the `evidence` row. The MCP tool `evidence_add` (`apps/mcp/src/server.ts`) passes `evidenceInputSchema.shape` as its input schema and answers `Recorded "<kind>" evidence #<id>.`; `lilcaddie evidence add <kind> <summary> [--data]` (`apps/cli/src/commands/record.ts`) answers the same.

**The evidence row.** `evidence` in `store/schema.ts` has `kind`, `summary`, `data`, `source` (`reported` or `observed`), and four columns only an observed command run fills: `command`, `exitCode`, `fingerprint` and `weak`. `weak` is a caveat in words, set by `observe.ts` when the command lilcaddie ran looks as if it proved little. Nothing records how a review was made.

**Gates that count evidence.** `evidenceGate` (`loop/gates.ts`) counts the phase's or the run's records of a kind and passes at `min`, with the message `N "<kind>" evidence record(s), as the agent reported them: lilcaddie did not observe what they describe.` With `observed: true` it goes to `observedEvidenceGate`, which leaves out records by command, exit code, freshness and, with `rejectWeak: true`, by caveat; a pass states each caveat (`Caveat: …`). `loop/definition.ts` refuses `rejectWeak` on a gate without `observed: true`. The records a gate sees come from `gateContext` in `engine/advance.ts`, and each row is counted only if `evidenceIsRecorded` finds its `evidence.added` event with the same kind and source (and, for observed rows, command, exit code and fingerprint): a row edited in the database does not count.

**The code review of a shipped flow.** Five flows have a review phase that ends in `{"type": "evidence", "kind": "review"}`: feature, bug, migration, security and tech-debt (`packages/harness/flows/*/loops/*.json`). In the feature flow the phase also has an `instructed` gate and a `reviewer` entry: the skill tells the session to call `instructions_issue`, which renders `feature-review-instructions.md` from the specification and the change alone (`gather` in `engine/instructions.ts`), to hand that file unchanged to a fresh session, and to record `review` evidence itself afterwards. So the session that records the review is the one that built the work, even when a separate session wrote review.md. The skill says "You do not review it yourself", and nothing records whether that was kept. The loops installed in this repository's `.lilcaddie/` are an older copy without `instructed`; in the last three runs here the building session wrote review.md itself.

**What the reviewer is shown.** The instructions template has four values: `fingerprint`, `document`, `spec` and `change`. It holds no gate result, waiver or caveat today. Nothing shows the reviewer, or the session that records the review, what the checks set aside.

**What the checks set aside.** A gate result's stored evidence carries `waivers: [ids]` when findings were set aside under them (`latestUse` in `engine/waivers.ts` reads it per gate; `gate_results` rows carry the run's id). Caveats are the `weak` column of the run's evidence rows.

**Where a person reads evidence.** `runView` (`engine/run_artifacts.ts`) gives artifact templates `evidence: [{id, phase, kind, summary, source}]`; `feature-report.md` lists them as `- <phase> · <kind>: <summary>`. The template language (`artifact/template.ts`) has `{{#if}}`, `{{#unless}}`, `{{#each}}` and `{{else}}`. The viewer's timeline shows `Evidence recorded (<kind>)` with the summary (`packages/viewer/src/web/events.ts`). There is no command or tool that lists evidence.

## Relevant code

- `packages/core/src/engine/context.ts` — `evidenceInputSchema`: where a `method` field would be accepted and checked.
- `packages/core/src/engine/records.ts` — `addEvidence`: the event, the row, and what it returns.
- `packages/core/src/store/schema.ts` — the `evidence` table and `EVIDENCE_SOURCES`; a new column needs a generated migration (`packages/core/drizzle/`, next is 0014).
- `packages/core/src/engine/advance.ts` — `gateContext().evidence` and `evidenceIsRecorded`: what a gate is told about each record, held to the ledger.
- `packages/core/src/loop/gates.ts` — `EvidenceRecord`, `evidenceGate`, `observedEvidenceGate`: where a stated method is needed, a caveat stated and a record with a caveat refused.
- `packages/core/src/loop/definition.ts` — the evidence gate's schema and the rule that ties `rejectWeak` to `observed`.
- `packages/core/src/engine/observe.ts` — `observeCommand`: how `weak` is set and returned as a caveat today; the closest existing feature.
- `packages/core/src/engine/waivers.ts` — `latestUse`, `listWaivers`: how a gate result names the waivers it used.
- `packages/core/src/engine/run_artifacts.ts` — `runView`: what a report template is given.
- `packages/core/src/engine/instructions.ts` — `gather`: what a reviewer's instructions hold.
- `packages/core/src/engine/conformance.ts` — `PROJECTIONS`: the evidence table is checked against `evidence.added` events.
- `apps/mcp/src/server.ts`, `apps/cli/src/commands/record.ts` — the tool and the command that record evidence.
- `packages/harness/flows/{feature,bug,migration,security,tech-debt}/loops/*.json` and their review skills — the gates and the words an agent follows.
- `packages/harness/flows/feature/artifacts/feature-report.md` — the report's template; the other flows have their own.
- Tests: `packages/core/src/engine/engine_records.test.ts` (recording), `packages/core/src/loop/gates.test.ts` and `engine_assurance.test.ts` (evidence gates), `engine/instructions.test.ts`, `packages/harness/src/flows.test.ts` (the shipped flows), `apps/mcp/src/server.test.ts`.

## Constraints

- Every state change is one transaction: a ledger event plus its projection row (D8). The method must be in the `evidence.added` event's payload as well as in the row, and `evidenceIsRecorded` must hold the row to the event, or a row edited in the database would change what a gate sees. The `events` table itself is not changed: a payload gains fields.
- Row types come from the Drizzle schema, and a union comes from an `as const` tuple (R1): the two methods are one tuple, used by the input schema, the column and the gate.
- Data from outside is parsed with zod, never cast (D1). Errors are `LilCaddieError` with a code and a hint (D6).
- `evidenceInputSchema` is strict and is the MCP tool's schema, so a new field appears to agents as soon as the server is rebuilt; an old server refuses it as an unknown field.
- A loop file that sets a new gate option is refused by an older lilcaddie (the gate schema is strict). Shipped flows and the engine move together, so this is the usual case.
- Loops installed under `.lilcaddie/` are pinned by `trust`; this change reaches a repository only when its flows are installed again. This repository's own `.lilcaddie/` is not touched by the work.
- How the files are arranged: (a) by the part of the product they serve: `packages/core/src/engine/`, `packages/core/src/loop/`; (b) a test sits beside its code: `packages/core/src/engine/records.ts` and `packages/core/src/engine/engine_records.test.ts`, `packages/core/src/loop/gates.ts` and `packages/core/src/loop/gates.test.ts`; (c) files are named in lower case with underscores: `run_artifacts.ts`, `engine_assurance.test.ts`; (d) exports are named, never default, except a gate file's: `export function addEvidence`, `export const evidenceInputSchema`; (e) shared things live in `packages/shared/src/` and in `packages/harness/flows/shared/`: `packages/shared/src/text.ts`, `packages/harness/flows/shared/gates/lib/work.mjs`.
- `site/docs.html` is written from `packages/viewer/src/docs`; the guide's text lives in `docs/GUIDE.md` and in those sections.

## Unknowns

- Whether lilcaddie can observe which session wrote review.md. `run_sessions` records the harness sessions that worked on a run, and the hooks know a session's id, but the MCP server that receives `evidence_add` is not told it, and a subagent's hook calls may carry its parent's id. Not established; the specification leaves proof out, and the method is what the recorder states.
- Whether the four flows other than feature should gain `instructed` as well. Not part of this work; they gain only the need for a stated method.
- None about the report templates: twelve flows have a report template that lists evidence, and five of those flows have a code review (bug, feature, migration, security, tech-debt). Whether the other seven should also show a method is a choice for the plan, not an unknown.
