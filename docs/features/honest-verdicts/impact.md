# Honest verdicts — impact

## Files and modules touched

| File or module                                                                  | New, changed or removed                                           | What depends on it                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/engine/observe.ts`                                           | changed                                                           | `engine.ts`, `advance.ts`, `records.ts`, `instructions.ts`; reached from `apps/cli/src/commands/record.ts` and `apps/mcp/src/server.ts`; tested by `engine_assurance.test.ts`, `run_races.test.ts`, `apps/mcp/src/observe.test.ts` |
| `packages/core/src/engine/advance.ts`                                           | changed (the tree comparison is shared with `observe`)            | `engine.ts`; every advance                                                                                                                                                                                                         |
| `packages/core/src/engine/residue.ts`                                           | changed                                                           | `records.ts`, `run_artifacts.ts`, `packages/core/src/index.ts`, `evidence_method.test.ts`                                                                                                                                          |
| `packages/core/src/engine/run_artifacts.ts`                                     | changed (`artifactData` gains exceptions and basis)               | every artifact template; the conformance check that each artifact reproduces from its recorded data                                                                                                                                |
| `packages/core/src/engine/context.ts`                                           | changed (`pinsSchema`, `currentPins`, `pinDrift`)                 | `advance.ts`, `conformance.ts`, `runs.ts`, `status.ts`                                                                                                                                                                             |
| `packages/core/src/engine/runs.ts`                                              | changed (first pins, `repin`)                                     | `engine.ts`, the CLI's `repin`                                                                                                                                                                                                     |
| `packages/core/src/loop/definition.ts`                                          | changed (a loop may name meaning files)                           | `project.ts`, `loopJsonSchema`, the loop hash, the `$schema` of all shipped loop files, `apps/cli/src/setup.test.ts`, `custom_gates.test.ts`                                                                                       |
| `packages/core/src/loop/gates.ts`                                               | changed (the command gate's pass message; a stated basis)         | every loop with a command gate; `describe.ts`; the viewer and reports, which print the message                                                                                                                                     |
| `packages/core/src/engine/conformance.ts`                                       | changed (rebuild comparison)                                      | `apps/cli/src/commands/ledger.ts`; five test files                                                                                                                                                                                 |
| `packages/core/src/loop/policy.test.ts` or a file beside `policy.ts`            | new                                                               | nothing                                                                                                                                                                                                                            |
| `apps/cli/src/commands/approval.ts`                                             | changed (prints the residue; a way to print it without approving) | the CLI's command list and help text; its tests                                                                                                                                                                                    |
| `packages/harness/flows/shared/gates/mutation-score.mjs`                        | changed                                                           | migration and tech-debt flows; `packages/harness/src/flows.test.ts`; `packages/harness/scripts/flows/bug-migration-debt.cjs`                                                                                                       |
| `packages/harness/flows/shared/gates/lib/work.mjs`                              | changed (`notApplicable` states its basis)                        | every shipped gate script that calls it; `flows.test.ts` asserts its text                                                                                                                                                          |
| `packages/harness/flows/*/artifacts/*-report.md` (twelve templates print gates) | changed                                                           | each flow's report gate; the `artifacts` pin of any run in progress                                                                                                                                                                |
| `docs/THREAT_MODEL.md` (name to be settled)                                     | new                                                               | `docs/README.md`, the site's guide if it lists pages                                                                                                                                                                               |
| `SECURITY.md`, `docs/GUIDE.md`, `docs/ARCHITECTURE.md`                          | changed (links; the basis table)                                  | `site/docs.html` is written from the guide's source                                                                                                                                                                                |
| A test that reads those documents                                               | new                                                               | nothing                                                                                                                                                                                                                            |
| `package.json` of `@lilcaddie/core`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`    | changed only if the owner approves `fast-check`                   | the frozen lockfile in CI; the release-age wait                                                                                                                                                                                    |

## Behaviour that changes

- `lilcaddie observe` and the `evidence_observe` tool refuse where they
  recorded before: when a file changed while the command ran. An agent that
  edits while its test suite runs sees a new error.
- A command gate's pass message gains a sentence. Anything that matches the
  old text exactly (a test, a script, a person's own tooling) stops matching.
- The mutation-score gate's pass message changes, and its evidence gains a
  `basis`.
- Every shipped report gains an exceptions section and a basis beside each
  gate. A report rendered before and after the change differs in bytes.
- `lilcaddie approve <run>` prints more before it approves.
- A loop file may carry a new key. A loop that uses it is refused by an older
  lilcaddie, whose schema is strict.
- `lilcaddie conformance` (the ledger check) can report content differences it
  did not look for before, on records that passed until now.
- Nothing changes for a loop that names no meaning files (AC-30).

## Risks

| Risk                                                                                                                     | Likelihood                       | Effect                                                      | How it will be caught                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A command a gate names writes files git does not ignore (coverage, a report), so `observe` now always refuses it         | medium                           | observed evidence becomes impossible for that command       | a test that observes a command which writes a non-ignored file; the plan decides what is excused before the tests are written                                  |
| A run in progress when lilcaddie is updated sees its report template change and stops with artifact drift                | medium                           | a person must repin                                         | already how template changes behave; stated in the change notes; a test that an old `pins` value without the new field still parses                            |
| Reports rendered before the change no longer reproduce from their recorded data, so conformance fails on old runs        | medium                           | false alarm on every existing record                        | a test rendering a stored artifact made with the old data shape; `engine_assurance.test.ts` conformance cases                                                  |
| The rebuild comparison reports differences on honest records because an event lacks a field or stores it in another form | medium                           | false alarm; people stop trusting the check                 | AC-44's "not comparable" path; a test over a record made by a full run of each kind of row                                                                     |
| The new word `reported` is confused with the existing basis `report`, which means a tool's own report file               | high                             | a reader takes the weakest basis for the strongest          | settled in the architecture phase as a recorded decision; a test that the guide's basis table lists every value the code can emit                              |
| Two meanings of "residue" in one codebase                                                                                | medium                           | the review-time list and the approval-time list drift apart | one function builds both; a test that the approval residue contains every entry of the review residue                                                          |
| The property test's model copies the policy's code and so proves nothing                                                 | medium                           | a wrong policy change passes                                | code review step naming this; the model written as a table of rules, not as branches in the same order; one planted fault in the policy shown to fail the test |
| Depending on `fast-check`: a new package in the supply chain, its newest version two days old                            | low                              | a compromised or broken release reaches the test run        | development dependency only; a version past the seven-day wait; the frozen lockfile; owner's approval recorded as a decision                                   |
| Meaning files stop legitimate work (adding a dependency edits `package.json`)                                            | high where used, none by default | a run waits for a person                                    | no shipped flow names any; the drift message names the file (AC-34); documented in the guide                                                                   |
| A pattern list that matches a huge tree slows every judging                                                              | low                              | slow advance                                                | AC-31 and AC-33 limits, each with a test                                                                                                                       |
| Residue lines carry an agent's text to a person's terminal                                                               | medium                           | control characters or a forged line in the approval prompt  | every value through `oneLine`, as `residueLines` does today; a test with a waiver reason holding a newline and an escape sequence                              |
| The rebuild comparison is slow on a long record                                                                          | low                              | conformance takes too long                                  | AC-43, with a timed test on 10,000 events                                                                                                                      |

Checked and found no risk: the `events` table's columns do not change; no
approval, signing or human-only check is loosened; `DEFINITION_PATHS` and the
trust digest are not widened (AC-35).

## Data and migrations

- No table is added or altered, and the `events` table is untouched.
- `runs.pins` is a JSON text column: it gains one optional field for meaning
  files. Rows written before read as having none.
- The `evidence.added` payload for an observed record is unchanged in shape.
  Whether a refused observation leaves an event of its own is a design choice
  for the architecture phase; if it does, it is a new event kind in the code
  list, not a table change.
- The loop file format gains one optional key, and `loopJsonSchema` output
  changes with it. One-way in practice once people write loops that use it: a
  key cannot be taken back without breaking those files.
- `artifactData` gains fields; stored artifact records made earlier lack them.

## Rollback

Revert the commits. Nothing stored needs converting back: an older lilcaddie
ignores the extra field in `runs.pins` only if its schema allows unknown keys,
which `pinsSchema` (a plain `z.object`) does. A loop file that names meaning
files must have that key removed before an older lilcaddie will read it, and
`lilcaddie trust` asked again. Reports rendered while the feature was in place
would fail the unedited-artifact check after a revert until rendered again.
