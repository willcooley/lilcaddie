# The review method on the record — architecture

## Approach

The method is a property of an evidence record, kept the way an observed command's caveat already is: in the `evidence.added` event and in the row, with the row counted by a gate only when it agrees with its event. A review made by the session that wrote the work gets its weakness as that same caveat, so the existing ways of showing and refusing a caveat apply to it, and no second notion of "weak" is added. The gate that counts evidence gains one option, `needsMethod`, and `rejectWeak` is allowed on reported evidence. The checks' residue is computed when a review with a method is recorded, returned in the answer, and its size kept with the record; nothing new is stored for it and no new kind of event is added.

## Components

- `packages/core/src/store/schema.ts` — `EVIDENCE_METHODS` and three nullable columns on `evidence`. Changed.
- `packages/core/drizzle/0014_evidence_method.sql`, `packages/core/drizzle/meta/0014_snapshot.json`, `packages/core/drizzle/meta/_journal.json` — the generated migration. New, new, changed.
- `packages/core/src/loop/definition.ts` — the gate's options. Changed.
- `packages/core/src/loop/gates.ts` — `EvidenceRecord.method`, `evidenceGate`. Changed.
- `packages/core/src/engine/context.ts` — `evidenceInputSchema`. Changed.
- `packages/core/src/engine/records.ts` — `addEvidence`. Changed.
- `packages/core/src/engine/residue.ts` — `checksResidue`, `residueShownThisVisit`, `residueLines`, the caveat's words. New.
- `packages/core/src/engine/advance.ts` — what a gate is told about a record, and `evidenceIsRecorded`. Changed.
- `packages/core/src/engine/run_artifacts.ts` — `runView`. Changed.
- `apps/mcp/src/server.ts`, `apps/cli/src/commands/record.ts` — the tool and the command. Changed.
- Five loops, five review skills and five report templates under `packages/harness/flows/`, written by the scripts in `packages/harness/scripts/flows/` (`lib.cjs`, `bug-migration-debt.cjs`, `security.cjs`), where the change is made. Changed.
- Tests: `packages/core/src/loop/gates_method.test.ts`, `packages/core/src/engine/evidence_method.test.ts`, `apps/mcp/src/evidence_method_tool.test.ts`, `apps/cli/src/cli_evidence_method.test.ts`, `packages/harness/src/flows_review_method.test.ts`. New. `packages/core/src/engine/instructions.test.ts`. Changed.
- Used as they are: `emit` and the store's `write` (one transaction), `phaseEnteredSeq`, `assertTurn`, `requireActive`, the `waivers` and `gate_results` tables, the template language's `{{#if}}`.

## File placement

- `packages/core/drizzle/0014_evidence_method.sql` — used by: `openStore`, which applies migrations in order. Kind: generated migration. Role: adds the columns. Copies: `packages/core/drizzle/0013_waivers.sql`, beside it.
- `packages/core/drizzle/meta/0014_snapshot.json` — used by: `drizzle-kit`, to compute the next migration. Kind: generated. Role: the schema as of 0014. Copies: `packages/core/drizzle/meta/0013_snapshot.json`, beside it.
- `packages/core/src/engine/residue.ts` — used by: `packages/core/src/engine/records.ts`, and through the package's index by the tool and the command. Kind: source. Role: one engine concern in one file. Copies: `packages/core/src/engine/waivers.ts`, beside it, which reads the same two tables.
- `packages/core/src/loop/gates_method.test.ts` — used by: the core package's tests. Kind: test. Role: one aspect of the gates, tested with hand-made records. Copies: `packages/core/src/loop/gates_waivers.test.ts`, beside it.
- `packages/core/src/engine/evidence_method.test.ts` — used by: the core package's tests. Kind: test. Role: one engine concern, tested through `Engine`. Copies: `packages/core/src/engine/waivers.test.ts`, beside it.
- `apps/mcp/src/evidence_method_tool.test.ts` — used by: the MCP app's tests. Kind: test. Role: one tool's behaviour. Copies: `apps/mcp/src/waiver_tool.test.ts`, beside it.
- `apps/cli/src/cli_evidence_method.test.ts` — used by: the CLI's tests. Kind: test. Role: one command's behaviour. Copies: `apps/cli/src/cli_waiver.test.ts`, beside it.
- `packages/harness/src/flows_review_method.test.ts` — used by: the harness package's tests. Kind: test. Role: one property of the shipped flows. Copies: `packages/harness/src/flows_trace.test.ts`, beside it.

## Data flow

1. A caller records evidence with `method`. `evidenceInputSchema` accepts `separate` or `author` and refuses anything else, before a run is looked for.
2. `addEvidence` finds the live run and checks the caller's turn, as today. If the kind is `review` and a method is given, it reads, before writing: whether a review record with a method already exists since the phase was entered (`residueShownThisVisit`), and the checks' residue (`checksResidue`).
3. In one transaction it emits `evidence.added` with the usual fields plus, when set, `method`, `weak` (the caveat, for `author`), `residueShown` (the number of entries) and `afterResidue`; and inserts the row with the same values.
4. It returns the id and, when there is one, the method, the caveat and the residue. The tool and the command print `residueLines` of it.
5. `checksResidue` reads the run's `gate_results`, takes the waiver ids each result's stored evidence names under `waivers`, and looks those waivers up; then reads the run's evidence rows that have a caveat. It gives at most 50 entries, waivers first, and the total.
6. When gates are judged, `gateContext().evidence` gives each record's `method` and `weak`. A reported row counts only if its event names the same method and the same caveat. `evidenceGate` then leaves out records without a method under `needsMethod`, and records with a caveat under `rejectWeak`, and states the caveats of what it counted.
7. `runView` gives a template, per evidence record, `method`, `order` (`before` or `after` the residue, when it has a method) and a ready phrase `made`; and `review`, the latest review record's method with a flag for `author`. The five report templates show them inside `{{#if}}`, so a run without a method renders as before.

## Decisions

- **D-1** Use OPT-1: the method is a field lilcaddie keeps with the evidence, with no dependency and no signed attestation. Why: the record needed is two words and a caveat, the place for them exists, and no package shows that a reviewer was separate. Reversible: yes; an attestation could be written later from the same record.
- **D-2** The weakness of an `author` review is the caveat column evidence already has, not a new column or status. Why: caveats are already stated by a passing gate, returned to the recorder and refusable by `rejectWeak`; a second mechanism would have to repeat all three. Reversible: yes.
- **D-3** A record without a method is still accepted; the need for one is a gate option, set in the five shipped loops. Why: loops people wrote record `review` evidence today, and refusing the record would break them on upgrade. Reversible: yes, by making the option the default later.
- **D-4** The method and the caveat are in the event, and a gate counts a row only when it agrees with its event. Why: rule D8, and because otherwise a row edited in the database turns an `author` review into a `separate` one. Reversible: no, in the sense that events written with the field stay; the field is optional, so nothing reads wrongly without it. Recorded as a two-way door: no existing event or column changes meaning.
- **D-5** The residue is returned in the answer to the review record and only its size is kept, in the same event; no new event kind and no stored copy. Why: the list is derived from waivers and caveats already on the record, and the viewer, which is out of scope, would show an unknown event kind as raw text. Reversible: yes.
- **D-6** "After the residue was shown" is decided by one fact lilcaddie has: an earlier review record with a method in the same visit to the phase. Why: lilcaddie cannot know what else a session read; this is the one ordering it can state truthfully. Reversible: yes.
- **D-7** The residue holds waivers that set a finding aside in this run and caveats on this run's evidence, and nothing else. Why: every gate before the review has passed, so these are what the checks let through without confirming; gate messages of passed gates would be noise. Reversible: yes; other kinds of entry can be added to the list.
- **D-8** `needsMethod` is refused on an `observed` gate, and `rejectWeak` is allowed on a reported one. Why: a command lilcaddie ran has no reviewer; and refusing a caveat is the way a loop says only a separate review will do. Reversible: yes.
- **D-9** The gate's one-line description (`describe.ts`) is left as it is. Why: the viewer reads that line with a pattern and is out of scope; the skill and the failing message say what is needed. Reversible: yes.

## Alternatives rejected

- OPT-2, an in-toto attestation signed with `sigstore`: rejected because signing calls a public transparency log and an identity provider over the network, lilcaddie's ledger already binds each record, and the attestation would still only repeat what the recorder states.
- OPT-3, `@actions/attest`: rejected because it works inside a GitHub Actions run, and a review is recorded on a developer's machine during a run of a loop.
- A separate `reviews` table: rejected because a review is evidence, gates already count evidence, and a second table would need its own event, projection and conformance check for two words.
- A new output on the review phase (`review_method`): rejected because an output belongs to the phase, not to a record, so a second visit's review could not be told from the first's, and a gate could not hold a row to an event.
- Refusing a `review` record without a method in the engine: rejected, see D-3.
- Having lilcaddie decide the method from session ids: rejected for now because the MCP server is not told the session, and a subagent's calls may carry its parent's id; see the investigation's unknowns.
