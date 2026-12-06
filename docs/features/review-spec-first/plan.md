# A code review asks first whether the change does what was asked — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1 to AC-3 are the review skill in `feature-specs.cjs`, adapted to the other three flows by `adapt`; AC-4 is the `doc-complete` gate of `reviewLoop`; AC-5 to AC-16 are a new gate file beside `criteria-verifiable.mjs`; AC-17 and AC-18 are `reviewLoop` and the flows' tests. No conflicts.
- spec.md against impact.md: the risk that the migration and debt replacements change a heading the gate looks for is covered by AC-1 (each of the four generated skills names both stages) and by task T-17; the risk of a run already in review is a note in the hand-over, not a criterion. No conflicts.
- research.md against investigation.md: OPT-1 fits. `reviewLoop` takes a third argument, the source document and id kind, which each flow already names in its trace gates; the review phase, its route and its counts stay as they are. No conflicts.
- While planning, the spec's AC-9 and AC-13 were made exact: a "Code quality" section that begins with "Not reviewed" counts as skipped, so the reviewer can say why after the words; and an assumption now says a line answers its first id. Both were silent cases in the first draft.
- The plan audit's findings are answered: P-1, the second false-block fixture is now a review that passes, a line answering one criterion and mentioning another (architecture and U-1); P-2, AC-18 is verified by the three drives that exist, and the tech-debt flow by AC-17's trace test (spec and T-18); P-3, T-18 names every place in `flows.test.ts` that writes a review.
- Found while building, and added on the return to the tests phase: the security flow builds its review from the feature review skill, so it would have taken the two stages too (T-21); and one review in `flows.test.ts` (the bug flow's second review, line 2719) was still in the old form (T-18).
- Unknowns carried forward: whether the reviewer-instructions work reads the required sections from `doc-complete` (it lands separately); how agents fill the sections (the first runs will show it).

## Approach

The gate first, with its own tests, because the reading rules are where this can go wrong and the gate does not depend on the flows. Then the flows: the constants and the skill in `feature-specs.cjs`, the gate in `gatesFor` and `reviewLoop`, the source passed by each flow, and regeneration. The tests that drive the four flows change in the tests phase, before the code. Last, the shared-gates table.

## Work units

### U-1 The gate

Files: `packages/harness/flows/shared/gates/spec-compliance.mjs`, `packages/harness/src/gate_spec_compliance.test.ts`, `packages/harness/fixtures/false-blocks/spec-compliance--table-row.json`, `packages/harness/fixtures/false-blocks/spec-compliance--second-id-on-a-line.json`
Depends on: none

- [x] T-1 [AC-11] Read the source document (`from`) and the review with `readDoc`, refusing with its message when either is missing (`packages/harness/flows/shared/gates/spec-compliance.mjs`)
- [x] T-2 [AC-12] [AC-16] Collect the criteria with `idsIn` over `withoutCode`; pass, saying there are none, when there are none; refuse naming the `max` option when there are more (`packages/harness/flows/shared/gates/spec-compliance.mjs`)
- [x] T-3 [AC-4] Refuse when the review has no `section` or no `quality` section, naming it (`packages/harness/flows/shared/gates/spec-compliance.mjs`)
- [x] T-4 [AC-14] [AC-15] Read each line of the compliance section: its first id of the kind, and the first `not met` or `met` after it, as whole words in any case; a criterion with any `not met` line is not met (`packages/harness/flows/shared/gates/spec-compliance.mjs`)
- [x] T-5 [AC-5] Refuse each criterion named on no line, naming it (`packages/harness/flows/shared/gates/spec-compliance.mjs`)
- [x] T-6 [AC-6] Refuse each criterion named with no answer, naming it and the two answers (`packages/harness/flows/shared/gates/spec-compliance.mjs`)
- [x] T-7 [AC-7] Refuse each criterion not met, naming it (`packages/harness/flows/shared/gates/spec-compliance.mjs`)
- [x] T-8 [AC-8] Refuse each id a line answers that the source does not hold, naming it as no criterion of this run (`packages/harness/flows/shared/gates/spec-compliance.mjs`)
- [x] T-9 [AC-9] When every criterion is met, refuse a code quality section that begins with the `skipped` words (`packages/harness/flows/shared/gates/spec-compliance.mjs`)
- [x] T-10 [AC-10] [AC-13] Return every problem in one message with the problems as evidence; pass with the number of criteria met when there is none (`packages/harness/flows/shared/gates/spec-compliance.mjs`)

### U-2 The flows

Files: `packages/harness/scripts/flows/feature-specs.cjs`, `packages/harness/scripts/flows/lib.cjs`, `packages/harness/scripts/flows/bug-migration-debt.cjs`, `packages/harness/scripts/flows/security.cjs`, `packages/harness/flows/feature/loops/feature.json`, `packages/harness/flows/bug/loops/bug.json`, `packages/harness/flows/migration/loops/migration.json`, `packages/harness/flows/tech-debt/loops/tech-debt.json`, `packages/harness/flows/feature/skills/lilcaddie-feature-review/SKILL.md`, `packages/harness/flows/bug/skills/lilcaddie-bug-review/SKILL.md`, `packages/harness/flows/migration/skills/lilcaddie-migration-review/SKILL.md`, `packages/harness/flows/tech-debt/skills/lilcaddie-tech-debt-review/SKILL.md`, `packages/harness/src/flows.test.ts`, `packages/harness/src/flows_trace.test.ts`
Depends on: U-1

- [x] T-11 [AC-3] [AC-4] Add `COMPLIANCE_SECTION`, `QUALITY_SECTION` and `NOT_REVIEWED`, each written once and exported beside `SPECS` (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-12 [AC-1] [AC-3] Give the review skill's template a "Spec compliance" section with a `met` and a `not met` line, and a "Code quality" section, before "Findings" (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-13 [AC-1] [AC-2] Rewrite the review skill's steps in two stages: spec compliance for every criterion; then, only if every criterion is met, code quality (passes 2 to 10); otherwise "Not reviewed" and `changes`; with the rules and "Done when" lines to match (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-14 [AC-5] Add `compliance` to `gatesFor`, with the constants and `MAX_CRITERIA` as options (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-15 [AC-4] [AC-5] Give `reviewLoop` the source document and id kind, the two new sections in its `doc-complete` gate, and the `compliance` gate; the feature loop passes `spec` and `AC` (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-16 [AC-17] Pass `bug` and `AC` from the bug loop, and `scope` and `B` from the migration and debt loops (`packages/harness/scripts/flows/bug-migration-debt.cjs`)
- [x] T-17 [AC-1] [AC-17] Regenerate with `pnpm --filter @lilcaddie/harness flows:generate`; only the four loops and their review skills may differ (`packages/harness/flows/feature/loops/feature.json`, `packages/harness/flows/bug/loops/bug.json`, `packages/harness/flows/migration/loops/migration.json`, `packages/harness/flows/tech-debt/loops/tech-debt.json`, and the four review skills)
- [x] T-21 [AC-17] Build the review skill in one function, `reviewSpec`, with the two stages or one, and give the security flow's review the one-stage form so it stays as it was (`packages/harness/scripts/flows/feature-specs.cjs`, `packages/harness/scripts/flows/security.cjs`)
- [x] T-18 [AC-18] Write every review in `flows.test.ts` in the new form: the drives of the feature, bug and migration flows, the return-visit tests and every other place that writes `review.md`; and add the gate to the list of installed gates (`packages/harness/src/flows.test.ts`)
- [x] T-19 [AC-1] [AC-2] [AC-3] [AC-17] Hold the gate to the review phase of the four loops, and each of their review skills to naming both stages, "Not reviewed" and the line form (`packages/harness/src/flows_trace.test.ts`)
- [x] T-22 [AC-18] R-1: format `gate_spec_compliance.test.ts` and `flows_trace.test.ts` with Prettier in the tests phase, so `pnpm verify` passes its format check (`packages/harness/src/flows_trace.test.ts`)

### U-3 The document

Files: `docs/ARCHITECTURE.md`, `docs/GUIDE.md`
Depends on: U-1

- [x] T-20 [AC-5] Add the gate to the table of shared gates, with what it checks (`docs/ARCHITECTURE.md`)
- [x] T-23 [AC-1] R-2: add a paragraph to the guide after the spec phase's: the two stages of the review in the feature, bug, migration and debt flows, "Not reviewed", and the gate `spec-compliance` (`docs/GUIDE.md`)
