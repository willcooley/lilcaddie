# A specification is held to the quality of its acceptance criteria — impact

## Files and modules touched

| File or module                                                          | New, changed or removed | What depends on it                                                                                       |
| ----------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------- |
| `packages/harness/flows/shared/gates/criteria-checked.mjs`              | new                     | The feature loop's `spec` phase; every project that installs a flow gets a copy in `.lilcaddie/gates/`   |
| `packages/harness/flows/shared/gates/lib/work.mjs`                      | unchanged, called       | Every shared gate. Not changed, so no other gate moves                                                   |
| `packages/harness/scripts/flows/feature-specs.cjs`                      | changed                 | `lib.cjs` requires it; the generator writes the feature flow's skills from it                            |
| `packages/harness/scripts/flows/lib.cjs`                                | changed                 | Every flow script requires it; `gatesFor` and the feature loop are in it                                 |
| `packages/harness/flows/feature/loops/feature.json`                     | changed (generated)     | Runs of the feature loop started after an install                                                        |
| `packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md` | changed (generated)     | The agent in a feature run's `spec` phase; `flows_trace.test.ts` reads it against the gates              |
| `packages/harness/src/gates_still_catch.test.ts`                        | changed                 | Nothing; it is where a gate's refusals are tested                                                        |
| `packages/harness/fixtures/false-blocks/criteria-checked--*.json`       | new                     | `false_blocks.test.ts` runs every case in the folder                                                     |
| `packages/harness/src/flows.test.ts`                                    | changed                 | Nothing. Its list of installed gates (line 342) gains a name; `SPEC` (line 767) gains verification lines |
| `packages/harness/src/flows_trace.test.ts`                              | changed                 | Nothing. It should hold the skill to naming what the new gate checks                                     |
| `docs/ARCHITECTURE.md`                                                  | changed                 | Readers. Its table of shared gates (near line 985) lists each gate by name                               |
| `packages/harness/README.md`                                            | maybe changed           | Readers. It describes the flows and gates in prose, without a list                                       |

`criteria-checked` is a working name for the gate; the architecture phase
settles it.

## Behaviour that changes

- A feature run whose specification has a criterion with no verification, a
  word of taste, a claim word verified by hand, or an empty verification is
  refused at the `spec` phase, where today it passes. Each refusal uses one of
  the phase's four attempts.
- The spec skill asks for a `Verified by` line under every criterion, so every
  new specification is longer by one line a criterion.
- A project picks this up only when a person installs the flow again; a run
  already past `spec` is not judged again unless it is sent back there.
- Nothing changes for any other phase or flow: `doc-complete` and
  `lib/work.mjs` are not edited, and the new gate is named in one phase of one
  loop.
- Later phases read spec.md and trace `AC-` ids with `idsIn`; a `Verified by`
  line holds no id, so `ids-traced` counts the same ids as before.

## Risks

| Risk                                                                                                      | Likelihood | Effect                                                    | How it will be caught                                                                                                              |
| --------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| A listed word refuses a sound criterion ("a clear error message", "always returns the header row")        | medium     | An attempt is spent; the agent rewords or quotes the word | False-block cases in `packages/harness/fixtures/false-blocks/` for quoted words and words inside longer words; the tune loop later |
| The agent writes verifications that satisfy the form and say nothing ("Verified by test: a test")         | medium     | The gate passes a criterion it was meant to hold          | The list of empty verifications, tested in `gates_still_catch.test.ts`; the plan audit and review still read the criteria          |
| The skill's lists and the gate's lists drift apart                                                        | low        | The agent is refused for a word it was never shown        | One source in the scripts, passed to the gate as options; a test that the skill names every word in the loop file's options        |
| The verification line breaks a reader of spec.md in a later phase or in the viewer                        | low        | A later gate or page misreads the specification           | The end-to-end drive of the feature flow in `flows.test.ts`, with `SPEC` carrying the lines                                        |
| A specification written before this change is sent back to `spec` and refused for having no verifications | low        | The agent adds a line under each criterion                | The refusal names every criterion at once (AC-8), tested                                                                           |
| The generated files are edited by hand or left stale                                                      | low        | `pnpm verify` fails                                       | `flows_generated.test.ts`                                                                                                          |

Checked and found not at risk: the `events` table and the store (no engine
code changes); other flows (no other loop names the gate); dependencies (none
added, per the research).

## Data and migrations

None. No schema, stored data or setting changes; a loop file gains one gate
entry, and loop files are read as they are when a run starts.

## Rollback

Remove the gate's entry from the feature loop in `lib.cjs`, the verification
rules from the spec skill in `feature-specs.cjs`, and regenerate; or revert
the commit. A project that installed the flow installs it again. Specifications
written meanwhile keep their `Verified by` lines, which nothing else reads.
Nothing is one-way.
