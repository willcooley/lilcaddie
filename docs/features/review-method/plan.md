# The review method on the record — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1 to AC-5 and AC-23 to AC-26 in `evidenceInputSchema` and `addEvidence`; AC-7 to AC-11 in `evidenceGate` and the gate's schema; AC-12 in the five loop files; AC-13 to AC-15 and AC-21 in `runView` and the five report templates; AC-16 in `gather`, which already holds it; AC-17 to AC-20 and AC-22 in a new file beside `records.ts`. One conflict, resolved here: AC-10 uses the gate option `rejectWeak`, which `definition.ts` refuses today on a gate that is not `observed`; the plan lifts that one refusal (T-6) and leaves the others.
- spec.md against investigation.md, AC-6: the only places a record is listed are the report and the answer to recording it; there is no command or tool that lists evidence, and the viewer's timeline is out of scope by the specification's non-goals. AC-6 is delivered in those two places.
- spec.md against impact.md: every risk is covered by a criterion or by a task below. The edited-row risk is T-13; the report risk is T-16 and T-26; the limit is T-10; the older-store check is left to the verification phase, as impact.md says.
- research.md against investigation.md: OPT-1 fits: the caveat column, the gate option and the event the row is held to all exist. No conflicts.
- Names: "method" is `separate` or `author` everywhere; "the checks' residue" is the list in the answer; the gate option that needs a stated method is `needsMethod`.
- Unknowns carried forward: whether lilcaddie can observe which session wrote review.md is not needed by any criterion. The four flows other than feature do not gain `instructed`. Of the twelve report templates that list evidence, the five of flows with a code review are changed.
- One thing the investigation found that shapes the skills' words (T-24): in the feature flow the session that records the review is the one that built the work, even when a separate session wrote review.md. The method states who made the review, not who recorded it, and the checks' residue reaches the recording session, which is told to pass it to the reviewer.
- The gate's one-line description in `loop_status` (`evidence: 1 "review" record(s) in this phase`, from `describe.ts`) is not changed: the viewer reads that line with a pattern, and the viewer is out of scope. The need for a method is told by the skill and by the gate's failing message.

- review.md, first visit: R-1 and R-2 are Important and are tasks T-32 and T-33 below. R-8 is partly done with them (T-34).
- review.md R-3: left. The status line of the gate is read by the viewer with a pattern, and changing both is a change of its own; it is named in the report as a follow-up.
- review.md R-4: left. The sentence the gate adds is true, and the guide says a gate states the caveat of any record it counted.
- review.md R-5: left. The reads are bounded by the run's budget of evaluations and the cap on waivers in force.
- review.md R-6: left. Neither value decides a gate; the security review names it.
- review.md R-7: left. The specification says the method is stated, not shown, and the guide and the architecture document say so to the reader.
- review.md R-8: the command printing a waiver is tested in T-34; `needsMethod` on a gate of scope `run` is left, since the option is applied after the records are chosen and scope only chooses them.

## Approach

The store first, because the list of methods and the columns are what everything else names (U-1). Then the gate (U-2), which needs only the list. Then the engine (U-3): accepting and keeping the method, holding the row to its event, the checks' residue, and what a report is given. The tool and the command (U-4) and the shipped flows (U-5) each need the engine and not each other, so they can be built at the same time. The documents come last (U-6), when the words of the answers are settled.

## Work units

### U-1 The store

Files: `packages/core/src/store/schema.ts`, `packages/core/drizzle/0014_evidence_method.sql`, `packages/core/drizzle/meta/0014_snapshot.json`, `packages/core/drizzle/meta/_journal.json`
Depends on: none

- [x] T-1 [AC-1] [AC-2] Add `EVIDENCE_METHODS` (`separate`, `author`) as one `as const` tuple with its type (`packages/core/src/store/schema.ts`)
- [x] T-2 [AC-1] [AC-2] [AC-19] [AC-20] Add three nullable columns to `evidence`: `method`, `residue_shown` (how many entries the answer held) and `after_residue` (`packages/core/src/store/schema.ts`)
- [x] T-3 [AC-4] Generate migration 0014 with `pnpm --filter @lilcaddie/core db:generate`, adding only those columns (`packages/core/drizzle/0014_evidence_method.sql`, `packages/core/drizzle/meta/0014_snapshot.json`, `packages/core/drizzle/meta/_journal.json`)

### U-2 The gate

Files: `packages/core/src/loop/definition.ts`, `packages/core/src/loop/gates.ts`, `packages/core/src/loop/gates_method.test.ts`
Depends on: U-1

- [x] T-4 [AC-7] [AC-11] Add the option `needsMethod` (a boolean, off unless set) to the evidence gate's schema (`packages/core/src/loop/definition.ts`)
- [x] T-5 [AC-7] Refuse `needsMethod` on a gate with `observed: true`, with a hint: a command lilcaddie ran has no method (`packages/core/src/loop/definition.ts`)
- [x] T-6 [AC-10] Allow `rejectWeak` on an evidence gate that is not `observed`, leaving the other four options tied to it (`packages/core/src/loop/definition.ts`)
- [x] T-7 [AC-7] [AC-8] [AC-10] [AC-11] Give `EvidenceRecord` a `method`, and have `evidenceGate` leave out records with no method when `needsMethod` is set and records with a caveat when `rejectWeak` is set; when records exist and none counts for want of a method, fail with a message that names `separate` and `author` (`packages/core/src/loop/gates.ts`)
- [x] T-8 [AC-9] State each counted record's caveat in the passing message, as the observed gate does (`packages/core/src/loop/gates.ts`)
- [x] T-9 [AC-7] [AC-8] [AC-9] [AC-10] [AC-11] Test the gate with hand-made records: with and without each option, a mix of methods, and the two messages (`packages/core/src/loop/gates_method.test.ts`)

### U-3 The engine

Files: `packages/core/src/engine/context.ts`, `packages/core/src/engine/records.ts`, `packages/core/src/engine/residue.ts`, `packages/core/src/engine/advance.ts`, `packages/core/src/engine/run_artifacts.ts`, `packages/core/src/index.ts`, `packages/core/src/engine/evidence_method.test.ts`, `packages/core/src/engine/instructions.test.ts`, `packages/core/src/engine/README.md`
Depends on: U-1, U-2

- [x] T-10 [AC-17] [AC-18] [AC-22] Add `checksResidue(conn, runId)`: each waiver named by a gate result of the run as having set a finding aside (its id, gate, scope and reason), then each caveat on the run's evidence (the record's kind and the caveat), at most 50 entries with the total; and `residueLines`, the words both the tool and the command print (`packages/core/src/engine/residue.ts`)
- [x] T-11 [AC-1] [AC-2] [AC-5] [AC-23] [AC-24] [AC-25] Accept an optional `method` in `evidenceInputSchema`, one of `EVIDENCE_METHODS`; the existing checks of a live run and of the caller's turn stay before anything is written (`packages/core/src/engine/context.ts`)
- [x] T-12 [AC-1] [AC-2] [AC-3] [AC-4] [AC-17] [AC-19] [AC-20] [AC-26] In `addEvidence`, keep the method in the event and the row; for `author` keep the caveat; for a record of kind `review` with a method, compute the checks' residue, keep how many entries it had, mark the record when the residue was already shown in this visit to the phase, and return all of it (`packages/core/src/engine/records.ts`)
- [x] T-13 [AC-7] [AC-10] Tell gates each record's method, and count a reported row only when its method and its caveat are what its `evidence.added` event says (`packages/core/src/engine/advance.ts`)
- [x] T-14 [AC-6] [AC-13] [AC-14] [AC-15] [AC-21] Give artifact templates, for each evidence record, its method and whether it was made before or after the residue was shown, and for the run its latest review record's method (`packages/core/src/engine/run_artifacts.ts`)
- [x] T-15 [AC-17] Export `EVIDENCE_METHODS`, its type and `residueLines` from the package (`packages/core/src/index.ts`)
- [x] T-16 [AC-1] [AC-2] [AC-3] [AC-4] [AC-5] [AC-6] [AC-13] [AC-14] [AC-15] [AC-17] [AC-18] [AC-19] [AC-20] [AC-21] [AC-22] [AC-23] [AC-24] [AC-25] [AC-26] Test recording through the engine: each method, none, a wrong one, no live run, not the caller's turn, another kind; the residue with a waiver that set a finding aside and with a caveat, with none, at 50 and at 51; the second record of a visit; a gate with `needsMethod` and with `rejectWeak` judged by `advance`; a row whose method was edited in the database; a template rendered with and without a method (`packages/core/src/engine/evidence_method.test.ts`)
- [x] T-17 [AC-16] Test that a reviewer's instructions hold no gate result, waiver or caveat of a run that has them (`packages/core/src/engine/instructions.test.ts`)
- [x] T-32 [R-1] [AC-17] Print a waiver's gate and reason and a caveat through the shared `oneLine`, which drops control characters, and remove the local helper of that name (`packages/core/src/engine/residue.ts`)
- [x] T-33 [R-2] [AC-13] [AC-14] [AC-21] In `runView`, take a record's method and its order from its `evidence.added` event, and give it neither when the event is not that record's (`packages/core/src/engine/run_artifacts.ts`)
- [x] T-18 [AC-27] Say in the engine's README where the method and the residue live (`packages/core/src/engine/README.md`)

### U-4 The tool and the command

Files: `apps/mcp/src/server.ts`, `apps/mcp/src/evidence_method_tool.test.ts`, `apps/cli/src/commands/record.ts`, `apps/cli/src/cli_evidence_method.test.ts`
Depends on: U-3

- [x] T-19 [AC-6] [AC-17] [AC-18] [AC-23] Describe `method` in the `evidence_add` tool and answer with the method and the residue's lines when the engine returns them (`apps/mcp/src/server.ts`)
- [x] T-20 [AC-5] [AC-6] [AC-17] [AC-18] [AC-23] Test the tool: a review with each method, the residue in the answer, a wrong method refused, a call without a method answered as today (`apps/mcp/src/evidence_method_tool.test.ts`)
- [x] T-21 [AC-6] [AC-17] [AC-18] [AC-23] Add `--method <separate|author>` to `lilcaddie evidence add`, in its usage and its answer (`apps/cli/src/commands/record.ts`)
- [x] T-34 [R-8] [AC-17] Test the command printing a waiver that set a finding aside (`apps/cli/src/cli_evidence_method.test.ts`)
- [x] T-22 [AC-5] [AC-6] [AC-17] [AC-23] Test the command the same way (`apps/cli/src/cli_evidence_method.test.ts`)

### U-5 The shipped flows

Files: `packages/harness/scripts/flows/lib.cjs`, `packages/harness/scripts/flows/bug-migration-debt.cjs`, `packages/harness/scripts/flows/security.cjs`, `packages/harness/flows/feature/loops/feature.json`, `packages/harness/flows/bug/loops/bug.json`, `packages/harness/flows/migration/loops/migration.json`, `packages/harness/flows/security/loops/security.json`, `packages/harness/flows/tech-debt/loops/tech-debt.json`, `packages/harness/flows/feature/skills/lilcaddie-feature-review/SKILL.md`, `packages/harness/flows/bug/skills/lilcaddie-bug-review/SKILL.md`, `packages/harness/flows/migration/skills/lilcaddie-migration-review/SKILL.md`, `packages/harness/flows/security/skills/lilcaddie-security-code-review/SKILL.md`, `packages/harness/flows/tech-debt/skills/lilcaddie-tech-debt-review/SKILL.md`, `packages/harness/flows/feature/artifacts/feature-report.md`, `packages/harness/flows/bug/artifacts/bug-report.md`, `packages/harness/flows/migration/artifacts/migration-report.md`, `packages/harness/flows/security/artifacts/security-report.md`, `packages/harness/flows/tech-debt/artifacts/tech-debt-report.md`, `packages/harness/src/flows_review_method.test.ts`
Depends on: U-2, U-3

- [x] T-31 [AC-12] [AC-13] [AC-28] Make each change of this unit in the scripts the flows are generated from, and write the flows with `pnpm --filter @lilcaddie/harness flows:generate`; a flow file is never edited by hand (`packages/harness/scripts/flows/lib.cjs`, `packages/harness/scripts/flows/bug-migration-debt.cjs`, `packages/harness/scripts/flows/security.cjs`)
- [x] T-23 [AC-12] Set `needsMethod` on the `review` evidence gate of the code review phase in each of the five loops (`packages/harness/flows/feature/loops/feature.json`, `packages/harness/flows/bug/loops/bug.json`, `packages/harness/flows/migration/loops/migration.json`, `packages/harness/flows/security/loops/security.json`, `packages/harness/flows/tech-debt/loops/tech-debt.json`)
- [x] T-24 [AC-28] In each of the five review skills, have the step that records the review state the method: `separate` when a session that did not write the change wrote the review, `author` otherwise; and say what to do with the residue the answer holds: give it to whoever made the review, and record again if a finding changes (`packages/harness/flows/feature/skills/lilcaddie-feature-review/SKILL.md`, `packages/harness/flows/bug/skills/lilcaddie-bug-review/SKILL.md`, `packages/harness/flows/migration/skills/lilcaddie-migration-review/SKILL.md`, `packages/harness/flows/security/skills/lilcaddie-security-code-review/SKILL.md`, `packages/harness/flows/tech-debt/skills/lilcaddie-tech-debt-review/SKILL.md`)
- [x] T-25 [AC-13] [AC-14] [AC-15] [AC-21] In each of the five report templates, show beside a record its method and whether it came before or after the residue, and, when the latest review's method is `author`, a sentence under the verdicts saying so (`packages/harness/flows/feature/artifacts/feature-report.md`, `packages/harness/flows/bug/artifacts/bug-report.md`, `packages/harness/flows/migration/artifacts/migration-report.md`, `packages/harness/flows/security/artifacts/security-report.md`, `packages/harness/flows/tech-debt/artifacts/tech-debt-report.md`)
- [x] T-26 [AC-12] [AC-13] [AC-14] [AC-15] [AC-21] [AC-28] Test the shipped flows: each of the five loops parses and its review gate needs a method; each of the five skills names both methods; each of the five reports renders with an `author` review, with a `separate` one and with none (`packages/harness/src/flows_review_method.test.ts`)

### U-6 Documents

Files: `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `packages/viewer/src/docs/sections/howto.ts`, `packages/viewer/src/docs/sections/commands.ts`, `packages/viewer/src/docs/sections/examples.ts`, `site/docs.html`, `site/run-graph.js`, `apps/mcp/README.md`, `apps/cli/src/commands/README.md`
Depends on: U-3, U-4, U-5

- [x] T-27 [AC-27] In the guide's account of evidence gates, add `needsMethod`, say that `rejectWeak` now also applies to a reported record's caveat, and add a short section on the review's method: the two words, the caveat, what the answer holds, and that the method is what the recorder states, not something lilcaddie checks (`docs/GUIDE.md`)
- [x] T-28 [AC-27] Say the same in the guide's source, in the command's and the tool's entries, and regenerate the site with `pnpm --filter @lilcaddie/viewer build && pnpm --filter @lilcaddie/viewer docs:site` (`packages/viewer/src/docs/sections/howto.ts`, `packages/viewer/src/docs/sections/commands.ts`, `packages/viewer/src/docs/sections/examples.ts`, `site/docs.html`, `site/run-graph.js`)
- [x] T-29 [AC-27] Record in the architecture document what is built and what is not: the method is stated, not observed (`docs/ARCHITECTURE.md`)
- [x] T-30 [AC-27] Update the tool's and the command's entries in the two READMEs where they list them (`apps/mcp/README.md`, `apps/cli/src/commands/README.md`)
