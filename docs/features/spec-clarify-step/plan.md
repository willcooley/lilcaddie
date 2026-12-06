# Clarifying the specification as a step of the feature flow — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1 to AC-4, AC-15 and AC-17 are checks on the specification file, which a gate in `packages/harness/flows/shared/gates/` can make with `sectionBody` from `lib/work.mjs`. AC-5 to AC-14, AC-16, AC-18 and AC-19 are what the agent is told, which is the `spec` skill in `feature-specs.cjs`. AC-20 is the command's text in `lib.cjs`. AC-21 holds if the new gate is on the `spec` phase alone. AC-22 is `flows:generate`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. The risk that a record is filled in without the scan being done is not coverable by a gate; T-17 states it in the guide. No conflicts.
- research.md against investigation.md: the recommended option, OPT-2, is one more gate file beside `ids-traced.mjs` and `units-isolated.mjs`, which is how that folder is arranged. No conflicts.
- Names: the spec says "the clarification record"; the investigation found that Spec Kit and this run's own spec.md use the heading "Clarifications". The plan uses the heading `## Clarifications` for the record. No conflicts.
- Unknowns carried forward: whether a gate can tell an unattended run from one with a person. The plan does not need it: the gate accepts an answer marked "not confirmed by a person" in any run (AC-18, AC-19), and the skill decides which to write. Whether this repository's installed loop matches the source is left to verification, which uses a temporary project.

## Approach

The eight categories are written once, in `lib.cjs`, and reach both the skill's text and the gate through the loop file's gate options, so there is one list. U-1 (the gate) and U-2 (the scripts) share no file and can be built at the same time. U-3 runs the generator and so needs both. U-4 (the documents a person reads) depends on nothing and can be built alongside U-1 and U-2. Tests are written in their own phase, before any of this.

## Work units

### U-1 The gate on the clarification record

Files: `packages/harness/flows/shared/gates/spec-clarified.mjs`
Depends on: none

- [x] T-1 [AC-1] [AC-2] Add the gate `spec-clarified`: read the run's `spec.md` with `readDoc` and refuse, naming the missing record, when `sectionBody` finds no `## Clarifications` section (`packages/harness/flows/shared/gates/spec-clarified.mjs`)
- [x] T-2 [AC-3] [AC-4] Refuse, naming each one, when a category from the gate's `categories` option has no line in the record giving it one of the words clear, asked or assumed (`packages/harness/flows/shared/gates/spec-clarified.mjs`)
- [x] T-3 [AC-15] Refuse, quoting the question, when a question line in the record has no answer after it (`packages/harness/flows/shared/gates/spec-clarified.mjs`)
- [x] T-4 [AC-17] Refuse when the record has no question line and does not state that nothing needed asking (`packages/harness/flows/shared/gates/spec-clarified.mjs`)
- [x] T-5 [AC-18] [AC-19] Count an answer marked "not confirmed by a person" as an answer (`packages/harness/flows/shared/gates/spec-clarified.mjs`)
- [x] T-6 [AC-21] Pass without judging on a return visit, by calling `notApplicable` as `doc-complete.mjs` does (`packages/harness/flows/shared/gates/spec-clarified.mjs`)

### U-2 The specification skill, the phase and the command

Files: `packages/harness/scripts/flows/feature-specs.cjs`, `packages/harness/scripts/flows/lib.cjs`
Depends on: none

- [x] T-7 [AC-3] Define the eight categories once as a constant, export it, and pass it to the `spec` phase's new gate as its `categories` option (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-8 [AC-1] [AC-2] [AC-21] Add the `spec-clarified` gate to the `spec` phase alone, after its `doc-complete` gate (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-9 [AC-1] [AC-3] Add `## Clarifications` to the spec skill's template, with the eight category lines taken from the constant, and a "done when" line for each thing the gate checks (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-10 [AC-5] [AC-16] [AC-17] Add the step that checks the draft against each category, records a reasonable default under "Assumptions" without asking, and writes that nothing needed asking when no question remains (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-11 [AC-6] [AC-7] [AC-8] Replace the three-marker rule with the limit of three questions, the order of what to ask first, and recording each point not asked about under "Assumptions" as not confirmed (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-12 [AC-9] [AC-10] [AC-11] Say how a question is asked: one at a time, two or three lettered answers, one recommended with its reason in a sentence (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-13 [AC-12] [AC-13] [AC-14] Say how an answer is written: the question, the answer and the date in the record, the id of each criterion it added or changed beside it, new criteria numbered after the last (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-14 [AC-18] [AC-19] Say what to do when nobody can answer: write each question with its recommended answer, marked "not confirmed by a person", and advance; reword the "STOP and ask" section so it applies only when a person is present (`packages/harness/scripts/flows/feature-specs.cjs`)
- [x] T-15 [AC-20] Change the `feature-clarify` command's text to check the same categories from the constant and to add its questions and answers to the record (`packages/harness/scripts/flows/lib.cjs`)

### U-3 The generated flow

Files: `packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md`, `packages/harness/flows/feature/commands/lilcaddie-feature-clarify.md`, `packages/harness/flows/feature/loops/feature.json`
Depends on: U-1, U-2

- [x] T-16 [AC-22] Run `pnpm --filter @lilcaddie/harness flows:generate` and confirm with `flows:check` that only these three files changed (`packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md`, `packages/harness/flows/feature/commands/lilcaddie-feature-clarify.md`, `packages/harness/flows/feature/loops/feature.json`)

### U-4 What a person reads

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`
Depends on: none

- [x] T-17 [AC-1] Describe the clarifying step where the guide describes the feature flow's specification phase, and say that the gate checks the record is complete, not that the scan behind it was done (`docs/GUIDE.md`)
- [x] T-18 [AC-20] Change the description of `/lilcaddie-feature-clarify` to say it adds to the record of a specification already written (`docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`)
- [x] T-19 [AC-20] Run the viewer's `docs:site` so the web guide matches (`site/docs.html`)
- [x] T-20 [AC-2] Add `spec-clarified` where the architecture document lists the flows' gates (`docs/ARCHITECTURE.md`)
