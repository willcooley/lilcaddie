# A specification is held to the quality of its acceptance criteria — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1 to AC-11, AC-13 and AC-14 in a new gate beside `doc-complete.mjs`, calling `readDoc`, `sectionBody`, `withoutCode` and `hasWord` from `lib/work.mjs`; AC-12 in the `spec` skill in `feature-specs.cjs`; AC-1 and AC-15 in the feature loop's `spec` phase in `lib.cjs`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. A sound criterion refused for a listed word: AC-10, AC-11 (T-8, T-9). A verification that says nothing: AC-5, AC-6 (T-4, T-5). The lists drifting apart: T-13 and T-16 keep one source, T-19 holds the skill to it. The verification line breaking a later reader: T-18. An older specification refused: AC-8 (T-10). Stale generated files: T-17. No conflicts.
- research.md against investigation.md: the recommended option (OPT-1, written by hand, no dependency) fits the one constraint that rules the others out: a gate imports only `node:` modules and `./lib/`. OPT-2 and OPT-3 are packages a copied gate cannot import; OPT-4 refuses nothing. No conflicts.
- Names: impact.md gives the gate the working name `criteria-checked`; the architecture phase named it `criteria-verifiable` (D-4), and this plan uses that name throughout. The spec says "words of taste", "technical claims" and "empty verifications" for the three lists; the tasks call them `TASTE_WORDS`, `CLAIM_WORDS` and `EMPTY_VERIFICATIONS`. The spec's three kinds are written `Verified by test:`, `Verified by command:` and `Verified by hand:`.
- Unknowns carried forward: (1) no other flow was found to reuse the feature `spec` skill; the generated-files test and the end-to-end tests will show it if one does. (2) Only `docs/ARCHITECTURE.md` lists the shared gates by name; the guide, the site and the viewer's docs do not name `doc-complete` and are left alone. (3) `hasWord` is case-sensitive, so T-8 lowers both sides before calling it. (4) The worktree has no dependencies installed; the tests phase installs them with `pnpm install --frozen-lockfile`.

## Approach

The gate (U-1) comes first and depends on nothing: it is a file that reads a
document and its own options. The flow (U-2) names the gate in the loop and
teaches the skill its rules, so it follows U-1; the test that every gate a
loop names exists would fail otherwise. The document (U-3) needs only the
gate's name and what it checks, and can be written at the same time as U-2.
The lists live once, in the scripts, and reach the gate as options in the
generated loop file, because the gate cannot import the scripts.

## Work units

### U-1 The gate

Files: `packages/harness/flows/shared/gates/criteria-verifiable.mjs`, `packages/harness/src/gate_criteria_verifiable.test.ts`, `packages/harness/fixtures/false-blocks/criteria-verifiable--quoted-word.json`, `packages/harness/fixtures/false-blocks/criteria-verifiable--word-inside-a-word.json`
Depends on: none

- [x] T-1 [AC-1] [AC-13] Add the gate: read spec.md with `readDoc`, take the "Acceptance criteria" section with `sectionBody` over `withoutCode`, and collect every criterion as its id, its text and the `Verified by` line under it (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-2 [AC-3] Refuse a criterion with no `Verified by` line, naming its id (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-3 [AC-4] Refuse a verification whose kind is not in the `kinds` option, naming the id and the three kinds (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-4 [AC-5] Refuse a verification with nothing after its kind, naming the id as one nobody can carry out (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-5 [AC-6] Refuse a verification that says only a phrase from the `empty` option, naming the id and the phrase (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-6 [AC-2] Refuse a criterion holding a word from the `taste` option, naming the id and the word (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-7 [AC-7] Refuse a criterion holding a word from the `claims` option whose verification is by hand, naming the id and the word (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-8 [AC-10] Compare in lower case with `hasWord`, so only whole words match (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-9 [AC-11] Remove text inside quotation marks and code marks from a criterion before comparing it with a list (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-10 [AC-8] Return every problem in one message, with the problems as evidence, as `doc-complete` does (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-11 [AC-9] Pass, with the number of criteria judged, when there is no problem (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)
- [x] T-12 [AC-14] Refuse a specification with more criteria than the `max` option, naming the limit (`packages/harness/flows/shared/gates/criteria-verifiable.mjs`)

### U-2 The feature flow

Files: `packages/harness/scripts/flows/feature-specs.cjs`, `packages/harness/scripts/flows/lib.cjs`, `packages/harness/flows/feature/loops/feature.json`, `packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md`, `packages/harness/src/flows.test.ts`, `packages/harness/src/flows_trace.test.ts`
Depends on: U-1

- [x] T-13 [AC-12] Add `VERIFICATION_KINDS`, `TASTE_WORDS`, `CLAIM_WORDS` and `EMPTY_VERIFICATIONS`, each written once, exported beside `SPECS` (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-14 [AC-12] Give each example criterion in the `spec` skill's template a `Verified by` line (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-15 [AC-12] Add to the `spec` skill's rules and its "Done when" list the three kinds and every word and phrase of the three lists, built from the constants (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-16 [AC-1] Add `criteria` to `gatesFor`, and name it in the feature loop's `spec` phase with the four constants and `max: 200` as its options (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-17 [AC-1] [AC-15] Regenerate with `pnpm --filter @lilcaddie/harness flows:generate`; only the feature loop and the spec skill may differ (`packages/harness/flows/feature/loops/feature.json`, `packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md`)
- [x] T-18 [AC-9] Give `SPEC` a `Verified by` line under each criterion, and add the gate to the list of installed gates (`packages/harness/src/flows.test.ts`)
- [x] T-19 [AC-12] Hold a skill to naming every kind, word and phrase in the options of a `criteria-verifiable` gate on its phase (`packages/harness/src/flows_trace.test.ts`)

### U-3 The document

Files: `docs/ARCHITECTURE.md`
Depends on: U-1

- [x] T-20 [AC-1] Add the gate to the table of shared gates, with what it checks (`docs/ARCHITECTURE.md`)
