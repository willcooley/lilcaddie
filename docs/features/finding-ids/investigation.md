# Review findings keep their ids — investigation

## How it works today

**A review phase is judged by gates, and none of them reads what was found.** In the shipped feature flow (`packages/harness/flows/feature/loops/feature.json`, phase `review`) the gates are: `doc-complete` (review.md has its headings), `spec-compliance` (every criterion is answered met or not met), `output-equals` (`review_verdict` is `approve`), `instructed` (the reviewer's instructions were issued and followed), `doc-complete` again under the id `findings-numbered` (with the verdict `changes`, at least one `R-` id is in the document), and an `evidence` gate for one `review` record that states its method. `findings-numbered` counts ids anywhere in the document; it does not read a row, a severity or a problem. The other four flows with a code review (bug, migration, security, tech debt) get `findings-numbered` and the review record that states its method from one function, `withRework` in `packages/harness/scripts/flows/lib.cjs`.

**When the verdict is `changes` the phase fails twice and the run goes to the tests phase** (`onFail: {retry: 1, then: {goto: 'tests'}}`; the other four go to `reproduce`, `safety-net` or `tests`). On the return visit the tests skill has the agent answer every `R-` id in plan.md (a task or a line), and the build's gate `trace:R:review>plan` holds plan.md to that. So an earlier finding is held on the way back through the plan. Nothing holds the second review to it: the review skill says only "review it again from step 1, update review.md, and record again".

**What a judging leaves on the record.** `recordGateResults` in `packages/core/src/engine/advance.ts` writes one `gates.evaluated` event whose payload lists, per gate, its name and three booleans (`pass`, `evaluated`, `enforced`), and one `gate_results` row per gate with the message (cut to 8,000 characters) and the gate's `evidence` as JSON (cut to 16,000 characters, which leaves JSON that cannot be parsed). The message and the evidence are in the row only, not in the event. A row can be edited without the ledger's chain noticing; the method of a review (the previous feature) is in its event for that reason.

**What a custom gate can see and return.** A custom gate is a script called with a `GateContext` (`packages/core/src/loop/gates.ts`): the root, the phase, evidence records, outputs, approvals, artifacts, the phase's snapshot, the change, memories, the reviewer's instructions issued "in this visit", and the waivers in force. It cannot see the result of any earlier judging. It returns `{pass, message, evidence?, evaluated?, findings?}`, parsed by `gateOutcomeSchema`; `findings` there already means something else: the findings of a check that a waiver may set aside (`findingSchema`, from the waivers feature). A review's findings need another name.

**A visit has a boundary already.** `phaseEntry(ctx, runId, phaseId)` in `packages/core/src/engine/context.ts` returns the sequence number of the latest `phase.entered` event for the phase; `lastResults` and `issuedThisVisit` use it to mean "since the run last entered this phase". Every entry of a phase writes `phase.entered` (`packages/core/src/engine/runs.ts`), so the earlier visits of a phase are the spans between those events.

**How a document is read by a gate.** The shipped gates share `packages/harness/flows/shared/gates/lib/work.mjs`: `readDoc` (finds the run's document from the `slug` output), `sectionBody` (the text under a `##` heading), `idsIn`, `withoutCode`. `spec-compliance.mjs` reads a section line by line, takes the first id on a line and the answer word after it (`met` or `not met`), and limits how many it takes (200). Core has no reader of markdown; knowledge of a document's layout lives in these scripts.

**What a status shows.** `describe.ts` builds the status text from a view: "Do this now", "Why you are not done yet" from the last results' messages, the gates as a checklist, outputs, the application, memory. It has no section for something an earlier visit left to do.

**What a report shows.** `runView` in `packages/core/src/engine/run_artifacts.ts` gives the report templates the phases with their gates' last results, decisions, evidence, waivers and the review's method. The five reports share `reportTail` in `packages/harness/scripts/flows/lib.cjs`. Nothing lists what a review found.

**How the review documents were written in practice.** In `docs/features/review-method/review.md` and `docs/features/note-drift/review.md` the findings are a table under "Findings" with columns ID, Severity, Where, Problem, Recommendation, and the second visit kept the rows and added a list saying where each finding stands. That list was the reviewer's choice.

## Relevant code

- `packages/core/src/loop/gates.ts` — `GateContext`, `gateOutcomeSchema`, `customGate`, `GateResult`: where a gate's outcome is parsed and what a gate may ask the engine.
- `packages/core/src/engine/advance.ts` — `gateContext` (builds the context for a judging) and `recordGateResults` (the event and the rows).
- `packages/core/src/engine/context.ts` — `phaseEntry`, `lastResults`, the limits on a stored message and evidence.
- `packages/core/src/engine/describe.ts` — the status text.
- `packages/core/src/engine/run_artifacts.ts` — `runView`, what a report template can print.
- `packages/core/src/store/ledger.ts` — the event kinds; `gates.evaluated` and `phase.entered` exist.
- `packages/harness/flows/shared/gates/` — the shipped gate scripts and `lib/work.mjs`; `spec-compliance.mjs` is the nearest in kind.
- `packages/harness/scripts/flows/lib.cjs` — `withRework`, `reportTail`, the reviewer's step and the review skill's text, from which the five flows' loops, skills and report templates are generated (`pnpm --filter @lilcaddie/harness flows:generate`).
- `packages/harness/src/gate_spec_compliance.test.ts`, `flows_review_method.test.ts` — how a shipped gate and a flow's review phase are tested.
- `docs/GUIDE.md` ("How a review was made"), `packages/viewer/src/docs/sections/`, `docs/ARCHITECTURE.md` ("The method of a review") — where the review is described.

## Constraints

- The `events` table is not to be changed without asking. A new field in the payload of an existing event kind does not change the table; a new event kind does not either, but the viewer prints an unknown kind as raw text.
- A run is held to the gate scripts and loop it started under (their hashes are pinned), so a run in progress keeps the old review phase; only new runs get the new gate. The copy installed in this repository under `.lilcaddie/` is older than the shipped flows and is not to be edited here.
- Shipped flow files are generated; the change goes into `packages/harness/scripts/flows/*.cjs`.
- A gate script is plain JavaScript run by the engine with the context only; it does not import core.
- A stored gate evidence is cut at 16,000 characters, so 200 findings of 300 characters do not fit in a row's evidence.
- Whatever is printed from a review document is an agent's text: one line, no control characters.

## Unknowns

- Whether the findings should travel in the `gates.evaluated` event or in a record of their own. The event is where the ledger holds a judging; a record of its own (evidence written by the engine) would also be in an event. For the research and architecture phases.
- Whether core or the gate script should read the review document. Every document reader today is a script; the status and the report, which must print the findings, are core.
- How large `gates.evaluated` payloads may grow without slowing the status, which reads recent events. Not measured.
- Whether any harness other than Claude Code shows the status section an earlier finding would be listed in. The status text is the same for all; not tried.
