# A code review asks first whether the change does what was asked — impact

## Files and modules touched

| File or module                                                                                         | New, changed or removed | What depends on it                                                                                                  |
| ------------------------------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `packages/harness/flows/shared/gates/spec-compliance.mjs`                                              | New                     | The review phase of the feature, bug, migration and debt loops; copied into every project that installs one of them |
| `packages/harness/scripts/flows/lib.cjs` (`gatesFor`, `reviewLoop`)                                    | Changed                 | Every flow generated from `lib.cjs`; `reviewLoop` is called by the feature loop and by `bug-migration-debt.cjs`     |
| `packages/harness/scripts/flows/bug-migration-debt.cjs`                                                | Changed                 | The bug, migration and tech-debt flows: their review phase passes its source document and id kind                   |
| `packages/harness/scripts/flows/feature-specs.cjs` (`SPECS.review`)                                    | Changed                 | The review skill of all four flows, adapted by word replacement                                                     |
| `packages/harness/flows/{feature,bug,migration,tech-debt}/loops/*.json` and `skills/*-review/SKILL.md` | Changed (generated)     | What `install` and `sync` copy into a project                                                                       |
| `packages/harness/src/flows.test.ts`                                                                   | Changed                 | The end-to-end drives of the four flows write `review.md` in the new form; the installed-gates list gains the gate  |
| `packages/harness/src/flows_trace.test.ts`                                                             | Changed                 | Holds which phases name the gate and what the skills show                                                           |
| `packages/harness/src/gate_spec_compliance.test.ts`                                                    | New                     | Nothing; tests the gate file                                                                                        |
| `packages/harness/fixtures/false-blocks/spec-compliance--*.json`                                       | New                     | `false_blocks.test.ts` runs each                                                                                    |
| `docs/ARCHITECTURE.md`                                                                                 | Changed                 | Readers of the shared-gates table                                                                                   |

The security and testing flows have reviews of their own, not built by `reviewLoop`; they are not touched. Nothing in `packages/core`, the CLI, the MCP server or the viewer changes.

## Behaviour that changes

- An agent in the review phase of those four flows reads a skill in two stages: spec compliance for each criterion, then code quality, with "Not reviewed" when a criterion fails.
- A `review.md` in today's form (Scope, Findings, Verdict) no longer passes: it needs "Spec compliance" and "Code quality" too, and the first must answer every criterion.
- A review that approves while a criterion is unanswered or unmet is refused, with every such criterion named.
- A project picks this up only when its flows are installed or synced again from a build that has it.

## Risks

| Risk                                                                                                          | Likelihood                                           | Effect                                                                      | How it will be caught                                                                                                              |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| A run already in its review phase when the project's flows are synced is refused for a review in the old form | Medium in this repository, where runs are often live | The agent rewrites `review.md` in the new form; one or two refused attempts | The refusal names the missing section and criteria; noted in the shipped description                                               |
| The gate reads a criterion from the review's prose that is not an answer, such as "AC-1 is met only partly"   | Low                                                  | A wrong pass or a wrong refusal of one criterion                            | Unit tests of the reading rules; a false-block fixture for each known form of correct work                                         |
| The word replacements of the migration and debt flows change a heading or word the gate looks for             | Medium                                               | Their reviews are refused for a section the skill never named               | A test that each of the four generated review skills names the sections the gate is given                                          |
| A criterion `met` with no place named in the code                                                             | Medium                                               | The review passes on a bare word                                            | The skill requires a place; the audit phase checks each criterion again with evidence. Not gated, by the specification's non-goals |
| Conflict with the reviewer-instructions work in `reviewLoop`, the review skill and `flows.test.ts`            | High                                                 | A merge to resolve when the second lands                                    | Kept to small, local edits; named in the hand-over                                                                                 |
| The gate passes a review whose source document has no criteria                                                | Low                                                  | A review with no first stage passes                                         | AC-16 says so on purpose; the spec's own gates already require criteria in the feature and bug flows                               |

## Data and migrations

None. No schema, stored data or settings change. The loop files gain one gate entry each in four flows.

## Rollback

Revert the commit and sync the flows again: the gate entry leaves the four loops, the skill returns to one list of passes, and a review in the new form still passes the old `doc-complete` gate, whose sections it holds.
