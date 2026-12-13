# Review findings keep their ids — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place. AC-1 to AC-7 in what a gate returns and what `recordGateResults` writes; AC-8 to AC-18 in a new gate script that is given the earlier findings; AC-19 and AC-20 in the status text; AC-21 and AC-22 in `runView` and the reports' shared tail; AC-23 to AC-25 in the loop files and the optional reading of an event; AC-26 in a test; AC-27 in the guide.
- spec.md AC-19 against investigation.md, one thing added. AC-19 names the status of the run. In the feature flow the review is written by a fresh session from instructions lilcaddie issues (`issueInstructions`), and that session does not read the status. So the earlier findings are also given in those instructions; without it the session that must answer them would not see them. Counted under AC-19.
- spec.md AC-21 against investigation.md: "a visit that ended with the work sent back" has no record of its own. Read as: a visit whose last judging kept a verdict that was not the approving one. The gate says which verdict approves, so it says, with what it keeps, whether the review approved.
- spec.md AC-3 against investigation.md: a gate's evidence is in a row that can be edited, and is cut at 16,000 characters. The findings therefore go into the `gates.evaluated` event's payload and are read back from the event, never from the row.
- spec.md against impact.md: every risk has a criterion or a task. Layout misread: T-14 to T-19 and the message of T-21. Wrong findings kept: T-14 (rows of the findings section only). Ledger growth: T-2's limits and T-11. Existing tests of two visits: for the tests phase. Text to a terminal: T-2 and T-9.
- research.md against investigation.md: OPT-1 fits; `lib/work.mjs` has what the script needs. No conflict.
- investigation.md, the name `findings`: taken by the waivers feature in a gate's outcome. What a review keeps is called `review` there, and the type a kept review.
- Names: "finding", "kept", "earlier finding", "answer", "serious" as in spec.md. The gate is `findings-answered`. The section a later review writes its answers under is "Earlier findings".
- Unknowns carried forward: whether other harnesses show the status section (not tried); how large an event may grow before a status slows (measured by T-11 for the reading this work adds, not for the status as a whole).
- review.md, first visit: R-1 and R-2 are Important and are tasks T-30 and T-31 below.
- review.md R-3: done with them, as task T-32: an earlier problem is printed in the reviewer's instructions without angle brackets.
- review.md R-4: done with them, as task T-33: the id a first cell starts with is the finding's id.
- review.md R-5: left. A run is stopped by its budget of gate evaluations long before 5,000 events of its own; the audit says so.
- review.md R-6: left. The status view holds all 50 and the reviewer's instructions hold every one; the limit of the status text is the status's own.
- review.md R-7: left. The field is optional in the schema, which is the whole of the handling.

## Approach

Three units. U-1 is the engine: a gate may hand back a kept review, the judging's event carries it, and one new module reads kept reviews out of the ledger by visit for the three places that need them (the gate's context, the status and the reviewer's instructions, the report). U-2 is the flows: the gate script that reads a review document and applies the rules, the generator that adds it to the five flows and words the skills, the instructions and the reports, and the generated files. U-3 is the guide. U-2 needs U-1's context method and view fields; U-3 needs nothing.

## Work units

### U-1 Keeping and reading back

Files: `packages/core/src/loop/kept_review.ts`, `packages/core/src/loop/gates.ts`, `packages/core/src/engine/review_findings.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/engine/context.ts`, `packages/core/src/engine/status.ts`, `packages/core/src/engine/describe.ts`, `packages/core/src/engine/run_artifacts.ts`, `packages/core/src/engine/instructions.ts`, `packages/core/src/engine/README.md`, `packages/core/src/loop/README.md`, `packages/core/src/index.ts`
Depends on: none

- [x] T-1 [AC-1] [AC-2] Define a kept review as one schema: the verdict, whether it approved, the findings (id, severity, problem) and the answers (id, status), with the types taken from it (`packages/core/src/loop/kept_review.ts`)
- [x] T-2 [AC-1] [AC-6] [AC-20] Hold a kept review to its limits in that schema: 200 findings, 300 characters of a problem passed through `oneLine`, the three severities, the two statuses (`packages/core/src/loop/kept_review.ts`)
- [x] T-3 [AC-1] [AC-23] Let a custom gate return a kept review under `review`, carried on its result; one that does not fit the schema is left out and the gate's own verdict stands (`packages/core/src/loop/gates.ts`)
- [x] T-4 [AC-1] [AC-2] [AC-3] [AC-7] Write a result's kept review into its entry of the `gates.evaluated` event, in the transaction that already records the judging (`packages/core/src/engine/advance.ts`)
- [x] T-5 [AC-4] [AC-25] Read the kept reviews of a run's phase from its `gates.evaluated` and `phase.entered` events, grouped by visit, each visit as its last judging kept it; an event without one keeps nothing (`packages/core/src/engine/review_findings.ts`)
- [x] T-6 [AC-8] [AC-17] [AC-18] Give the findings of every visit before the current one, each id once with the severity and problem it was first kept with (`packages/core/src/engine/review_findings.ts`)
- [x] T-7 [AC-9] [AC-10] Offer those earlier findings to a gate as an optional member of its context, supplied by the engine's judging (`packages/core/src/loop/gates.ts`, `packages/core/src/engine/advance.ts`)
- [x] T-8 [AC-19] Put the earlier findings of the current phase in the status view, at most 50 with the total (`packages/core/src/engine/context.ts`, `packages/core/src/engine/status.ts`)
- [x] T-9 [AC-19] [AC-20] Print them in the status text as a section of its own, one line each through `oneLine`, with how an answer is written (`packages/core/src/engine/describe.ts`)
- [x] T-10 [AC-19] Give them to the reviewer's instructions as data the template can print (`packages/core/src/engine/instructions.ts`)
- [x] T-11 [AC-26] Read the events of a run once per judging with a limit on how many are read (`packages/core/src/engine/review_findings.ts`)
- [x] T-12 [AC-21] [AC-22] Give the report each finding kept on a visit whose review did not approve, with how the last judging of a later visit answered it: closed, open or not answered (`packages/core/src/engine/review_findings.ts`, `packages/core/src/engine/run_artifacts.ts`)
- [x] T-13 [AC-27] Describe the module and the gate's new return value in the two READMEs, and export what the harness tests need (`packages/core/src/engine/README.md`, `packages/core/src/loop/README.md`, `packages/core/src/index.ts`)
- [x] T-30 [R-1] [AC-1] Hold the carry of a kept review through a waiver to the tests now written for it (a gate that passes, fails, is waived in full and in part), changing `afterWaivers` only if one fails (`packages/core/src/loop/gates.ts`)
- [x] T-31 [R-2] [AC-2] Export nothing that nothing outside its file uses: the limit of earlier findings shown, the two lists of words and the types `FindingSeverity` and `KeptAnswer` (`packages/core/src/loop/kept_review.ts`, `packages/core/src/engine/review_findings.ts`)
- [x] T-32 [R-3] [AC-20] Print an earlier problem in the reviewer's instructions with its angle brackets replaced, so it cannot close the tag it is printed in; what is kept and what the status holds stay as written (`packages/core/src/engine/instructions.ts`)

### U-2 The gate and the flows

Files: `packages/harness/flows/shared/gates/findings-answered.mjs`, `packages/harness/scripts/flows/lib.cjs`, `packages/harness/flows/feature/loops/feature.json`, `packages/harness/flows/bug/loops/bug.json`, `packages/harness/flows/migration/loops/migration.json`, `packages/harness/flows/security/loops/security.json`, `packages/harness/flows/tech-debt/loops/tech-debt.json`, `packages/harness/flows/feature/skills/lilcaddie-feature-review/SKILL.md`, `packages/harness/flows/bug/skills/lilcaddie-bug-review/SKILL.md`, `packages/harness/flows/migration/skills/lilcaddie-migration-review/SKILL.md`, `packages/harness/flows/security/skills/lilcaddie-security-code-review/SKILL.md`, `packages/harness/flows/tech-debt/skills/lilcaddie-tech-debt-review/SKILL.md`, `packages/harness/flows/feature/artifacts/feature-report.md`, `packages/harness/flows/bug/artifacts/bug-report.md`, `packages/harness/flows/migration/artifacts/migration-report.md`, `packages/harness/flows/security/artifacts/security-report.md`, `packages/harness/flows/tech-debt/artifacts/tech-debt-report.md`, `packages/harness/flows/feature/artifacts/feature-review-instructions.md`, `packages/harness/README.md`
Depends on: U-1

- [x] T-14 [AC-1] Read the findings of a review document: each table row of its findings section whose first cell is an id, with the severity from the second cell and the problem from the column headed "Problem", or the cells after the severity where there is no such column (`packages/harness/flows/shared/gates/findings-answered.mjs`)
- [x] T-15 [AC-5] Fail on an id that two rows have, naming it (`packages/harness/flows/shared/gates/findings-answered.mjs`)
- [x] T-16 [AC-6] Fail on more than 200 findings, saying 200 is the most (`packages/harness/flows/shared/gates/findings-answered.mjs`)
- [x] T-17 [AC-9] [AC-13] [AC-14] Read the answers under "Earlier findings": a line's first id, then `closed` or `open` as the next word, then an explanation that holds a letter or a digit; anything else is no answer (`packages/harness/flows/shared/gates/findings-answered.mjs`)
- [x] T-18 [AC-8] [AC-10] [AC-11] [AC-12] Fail when an earlier finding has no answer, naming up to 20 ids with the total and showing the line to write; ask for nothing when there is no earlier finding (`packages/harness/flows/shared/gates/findings-answered.mjs`)
- [x] T-19 [AC-15] [AC-16] [AC-17] Fail when a finding kept as Critical or Important is answered open while the verdict is the approving one, naming it; let an open Minor pass (`packages/harness/flows/shared/gates/findings-answered.mjs`)
- [x] T-20 [AC-1] [AC-2] Return the kept review with every judging that could read the document, pass or fail: the verdict, whether it approves, the findings and the answers (`packages/harness/flows/shared/gates/findings-answered.mjs`)
- [x] T-21 [AC-24] Add the gate to the review phase of the five flows in `withRework` (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-22 [AC-12] [AC-27] Say in the five review skills and the feature reviewer's instructions how an earlier finding is answered, and print the earlier findings in those instructions (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-23 [AC-21] [AC-22] Add the findings that sent the work back, or the one line that none did, to the reports' shared tail (`packages/harness/scripts/flows/lib.cjs`)
- [x] T-24 [AC-24] Regenerate the flows with `pnpm --filter @lilcaddie/harness flows:generate` (`packages/harness/flows/feature/loops/feature.json`, `packages/harness/flows/bug/loops/bug.json`, `packages/harness/flows/migration/loops/migration.json`, `packages/harness/flows/security/loops/security.json`, `packages/harness/flows/tech-debt/loops/tech-debt.json`, `packages/harness/flows/feature/skills/lilcaddie-feature-review/SKILL.md`, `packages/harness/flows/bug/skills/lilcaddie-bug-review/SKILL.md`, `packages/harness/flows/migration/skills/lilcaddie-migration-review/SKILL.md`, `packages/harness/flows/security/skills/lilcaddie-security-code-review/SKILL.md`, `packages/harness/flows/tech-debt/skills/lilcaddie-tech-debt-review/SKILL.md`, `packages/harness/flows/feature/artifacts/feature-report.md`, `packages/harness/flows/bug/artifacts/bug-report.md`, `packages/harness/flows/migration/artifacts/migration-report.md`, `packages/harness/flows/security/artifacts/security-report.md`, `packages/harness/flows/tech-debt/artifacts/tech-debt-report.md`, `packages/harness/flows/feature/artifacts/feature-review-instructions.md`)
- [x] T-25 [AC-27] Add the gate to the harness README's list of shipped gates (`packages/harness/README.md`)
- [x] T-33 [R-4] [AC-1] Take the id a first cell starts with as the finding's id, whatever follows it in the cell; a cell that starts with anything else is no finding (`packages/harness/flows/shared/gates/findings-answered.mjs`)

### U-3 The guide

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`, `site/run-graph.js`, `docs/ARCHITECTURE.md`
Depends on: none

- [x] T-26 [AC-27] Say in the guide what is kept, how an earlier finding is answered, what stops a later review, and that closed is the reviewer's word (`docs/GUIDE.md`)
- [x] T-27 [AC-27] Say the same in the viewer's guide beside how a review was made (`packages/viewer/src/docs/sections/howto.ts`)
- [x] T-28 [AC-27] Regenerate the site's guide with `pnpm --filter @lilcaddie/viewer build` then `docs:site` (`site/docs.html`, `site/run-graph.js`)
- [x] T-29 [AC-27] Record in the architecture document that it is built, where the findings are kept, and what is not built (`docs/ARCHITECTURE.md`)
