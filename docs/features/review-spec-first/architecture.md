# A code review asks first whether the change does what was asked — architecture

## Approach

One new shared gate, `spec-compliance`, is added to the review phase that `reviewLoop` builds for the feature, bug, migration and debt loops, beside `doc-complete` and the verdict gate. It reads the run's source document for its criteria and the review's "Spec compliance" section for an answer to each, and holds "Code quality" to not being skipped once every criterion is met. `reviewLoop` takes the source document and id kind as a third argument, which each flow already names in its trace gates. The review skill is rewritten in two stages; the other three flows get it through the word replacements they already apply. The section names and the "Not reviewed" words are written once in the flow scripts and handed to the gate as options, since a gate is copied into a project and can import nothing but its own `lib/`. Nothing in the engine changes, and the review phase keeps its route, its verdict and its place in each loop.

## Components

- `packages/harness/flows/shared/gates/spec-compliance.mjs` — the gate: judges the review's answer for each criterion. New.
- `packages/harness/src/gate_spec_compliance.test.ts` — the gate's tests: each refusal and the pass. New.
- `packages/harness/fixtures/false-blocks/spec-compliance--table-row.json` — a sound review whose answers are table rows, which must pass. New.
- `packages/harness/fixtures/false-blocks/spec-compliance--second-id-on-a-line.json` — a sound review whose line answering AC-1 also mentions AC-2, which is answered on its own line; it must pass. New.
- `packages/harness/scripts/flows/feature-specs.cjs` — the section names and "Not reviewed" as constants; the review skill's template, steps, rules and "Done when". Changed.
- `packages/harness/scripts/flows/lib.cjs` — `gatesFor` gains `compliance`; `reviewLoop` takes the source and names the new sections and gate; the feature loop passes `spec` and `AC`. Changed.
- `packages/harness/scripts/flows/bug-migration-debt.cjs` — the bug loop passes `bug` and `AC`, the migration and debt loops `scope` and `B`. Changed.
- The four loop files and four review skills under `packages/harness/flows/` — generated from the scripts. Changed, by the generator only.
- `packages/harness/src/flows.test.ts`, `packages/harness/src/flows_trace.test.ts` — the driven reviews take the new form; the trace holds the gate to its four phases and the skills to the two stages. Changed.
- `docs/ARCHITECTURE.md` — the table of shared gates gains a row. Changed.

## File placement

- `packages/harness/flows/shared/gates/spec-compliance.mjs` — used by: the flows, as a shared gate. Kind: source, hand-written. Role: a custom gate. Copies: `packages/harness/flows/shared/gates/criteria-verifiable.mjs`, beside it.
- `packages/harness/src/gate_spec_compliance.test.ts` — used by: the harness package's test run. Kind: test. Role: the tests of one gate. Copies: `packages/harness/src/gate_criteria_verifiable.test.ts`, beside it.
- `packages/harness/fixtures/false-blocks/spec-compliance--table-row.json` — used by: `packages/harness/src/false_blocks.test.ts`. Kind: test data. Role: a case of correct work a gate must not block. Copies: `packages/harness/fixtures/false-blocks/criteria-verifiable--quoted-word.json`, beside it.
- `packages/harness/fixtures/false-blocks/spec-compliance--second-id-on-a-line.json` — used by: `packages/harness/src/false_blocks.test.ts`. Kind: test data. Role: a case of correct work a gate must not block. Copies: `packages/harness/fixtures/false-blocks/criteria-verifiable--word-inside-a-word.json`, beside it.

## Data flow

1. The agent in a review phase reads the generated skill: stage 1, a line per criterion in "Spec compliance"; stage 2, "Code quality", or "Not reviewed" when a criterion failed.
2. It writes `review.md`, sets `review_verdict` and calls `loop_advance`.
3. The engine runs the phase's gates. `spec-compliance` receives `{area, from, ids, section, quality, skipped, max}` from the loop file.
4. It reads `<from>.md` and collects the criteria with `idsIn(withoutCode(text), ids)`; none passes, more than `max` refuses.
5. It reads `review.md`; a missing `section` or `quality` refuses.
6. For each line of the compliance section (outside code), the first id of the kind is the criterion the line answers, and the first `not met` or `met` after it, in any case and as whole words, is its answer. A criterion with any `not met` line is not met.
7. It gathers every problem: criteria named nowhere, named with no answer, not met, answered ids the source does not hold, and code quality skipped when all are met. One message names them all; the list is the evidence.
8. With no problem it passes, naming how many criteria were met. The verdict gate and the return route are unchanged.

## Decisions

- **D-1** Use OPT-1: one review phase with two sections in order, held by the `spec-compliance` gate. Why: the gate holds the order without a new phase in four flows; the same session would do both phases anyway. Reversible: yes, one gate file and one gate line in `reviewLoop`. Recorded as d_mxb72ecx304fe6.
- **D-2** The section names and "Not reviewed" are constants in `feature-specs.cjs`, passed to the gate by `gatesFor`. Why: the skill needs them and cannot require `lib.cjs`; one source for skill, `doc-complete` and gate. Reversible: yes. Recorded as d_mxb72eeoe1aae9.
- **D-3** The section is named "Spec compliance" in all four flows. Why: the replacements of the migration and debt flows change lower-case words only, so the heading survives them, and one name keeps one option. The migration and debt flows call their `scope.md` the scope; "Spec compliance" reads as the review against it. Reversible: yes, one constant.
- **D-4** The gate does not read "Findings". Why: a not-met criterion is also a Critical `R-` finding, which the return route's trace gate already holds the plan to; reading both would judge one fact twice. Reversible: yes.

## Alternatives rejected

- OPT-2, two review phases: rejected because it adds a phase, a route and many counts to four flows while the same session does both stages; worth reconsidering once each stage has a fresh reviewer.
- OPT-3, instructions alone: rejected because nothing would refuse a review that skipped a criterion, which the specification requires.
