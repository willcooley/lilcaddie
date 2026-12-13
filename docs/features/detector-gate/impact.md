# Outside detector as gate evidence — impact

## Files and modules touched

| File or module                                      | New, changed or removed | What depends on it                                                                         |
| --------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------ |
| `packages/harness/flows/shared/gates/lib/sarif.mjs` | New                     | Only the new gate. Copied into `.lilcaddie/gates/lib/` by every flow install.              |
| `packages/harness/flows/shared/gates/detector.mjs`  | New                     | Nothing until a loop file names it. Copied into `.lilcaddie/gates/` by every flow install. |
| `packages/harness/src/gate_detector.test.ts`        | New                     | Nothing.                                                                                   |
| `packages/harness/src/gate_detector_engine.test.ts` | New                     | Nothing. Proves the gate's findings meet the engine's waivers.                             |
| `packages/harness/src/flows.test.ts`                | Changed                 | Holds the exact list of gate names an install writes; gains `detector`.                    |
| `packages/harness/fixtures/false-blocks/`           | Changed (one new case)  | `packages/harness/src/false_blocks.test.ts` runs every case.                               |
| `packages/harness/README.md`                        | Changed                 | Readers.                                                                                   |
| `docs/ARCHITECTURE.md`                              | Changed                 | The table of shared gates.                                                                 |
| `docs/GUIDE.md`                                     | Changed                 | Readers; `site/index.html` must stay true to it.                                           |
| `packages/viewer/src/docs/sections/`                | Changed                 | `site/docs.html` is generated from it and is regenerated.                                  |
| `site/docs.html`                                    | Changed (generated)     | The project's web page.                                                                    |

Not touched: `packages/core` (a custom gate may already return findings, and a person's waiver may already name any gate), the security-scan and accessibility gates, the generated flows and their scripts, the store and its events.

## Behaviour that changes

Nothing existing changes for a run. One thing differs for a repository that installs or re-installs a flow: two more files appear under `.lilcaddie/gates/` (`detector.mjs` and `lib/sarif.mjs`). Because what `.lilcaddie/` defines has then changed, the person is asked to run `lilcaddie trust` again, as after any install. No shipped loop names the gate, so no detector runs unless a person adds the gate to a loop file. This is known from the code: `customGate` looks a gate up by the name a loop file gives, and no file under `packages/harness/scripts/flows/` is changed.

## Risks

| Risk                                                                                                                              | Likelihood | Effect                                                  | How it will be caught                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| A report that is malformed in a way the reader does not expect makes the gate throw, or pass                                      | Medium     | A crash in gate judging, or a false pass                | Tests feed the reader wrong types at each level (AC-21); anything it cannot read is "not judged", never a pass.               |
| A stale report from an earlier run is read as this run's                                                                          | Medium     | A pass or a failure that describes old code             | The report is removed before the detector runs (AC-26), and a missing report afterwards is "not judged" (AC-20).              |
| The report path is used to delete or read a file outside the repository, or a file that is not a report                           | Low        | A file of the person's is deleted                       | The path is checked to be inside the repository (AC-30); a file that is not a report is never deleted (AC-36).                |
| A finding is malformed for the engine (a field too long, a line of 0), so the engine drops the whole list and nothing is waivable | Medium     | Waivers silently stop applying                          | The gate cuts fields and gives only positive lines (AC-16, AC-17); a test runs the gate through the engine's `customGate`.    |
| A very large report exhausts memory                                                                                               | Low        | The gate process dies                                   | The size is checked before reading (AC-22).                                                                                   |
| The gate blocks correct work: a detector exits non-zero for a reason that is not a finding, or reports suppressed results         | Medium     | The agent is sent to fix what is right                  | Suppressed and non-`fail` results are not counted (AC-12, AC-37); a false-blocks case holds a clean report with such results. |
| File paths in findings differ between runs or machines (`file:` address against relative path), so a waiver stops matching        | Medium     | A waiver a person recorded no longer covers its finding | Paths are made relative to the repository's root with forward slashes (AC-14), tested with both forms.                        |
| The detector's command is an agent-chosen string                                                                                  | Low        | Arbitrary code would run                                | It is not: the command comes from the loop file, which runs only after a person trusts it. Nothing here changes that.         |

## Data and migrations

None. No table, event kind, stored value or configuration key is added; the gate's options live in the loop file of whoever uses it.

## Rollback

Remove the two gate files, the tests, the name from the list in `flows.test.ts` and the document changes. A repository that already installed the gate keeps its copies under `.lilcaddie/gates/`; they do nothing unless a loop file names the gate, and a loop file that does name it would then be told the gate is not registered.
