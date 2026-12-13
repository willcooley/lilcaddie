# Review findings keep their ids — impact

## Files and modules touched

Core, the engine (`packages/core`):

- `src/loop/gates.ts` — what a gate may return gains a review's kept findings (under a name of its own; `findings` is taken by the waivers feature), and `GateContext` gains a way to ask for the findings kept on earlier visits. The new member is optional, as `waivers` is, because five other places build a context (`engine/routing.ts`, `project/ci.ts`, `project/gate_test.ts` and the tests' fakes) and none of them has an earlier visit.
- `src/engine/advance.ts` — `gateContext` supplies the earlier findings; `recordGateResults` writes what a gate kept into the `gates.evaluated` event.
- a new module beside `src/engine/residue.ts` for reading kept findings back out of the ledger: per visit, earlier than this visit, and how each one ended.
- `src/engine/describe.ts` and the view it is given — a status section listing the earlier findings to answer.
- `src/engine/run_artifacts.ts` — `runView` gives the report the findings that sent the work back and how each ended.
- `src/engine/README.md`, `src/index.ts` if a type is needed outside.

The flows (`packages/harness`):

- `flows/shared/gates/` — a new gate script, and `lib/work.mjs` if a helper is shared.
- `scripts/flows/lib.cjs` — `withRework` adds the gate to the review phase of the five flows; `reportTail` adds the report's section; the review skill's text says how an earlier finding is answered. Then `pnpm --filter @lilcaddie/harness flows:generate` rewrites the five loops, five review skills and five report templates under `flows/`.
- tests: a new test file for the gate, and `flows_generated.test.ts`, `flows.test.ts`, `flows_review_method.test.ts`, `gates_still_catch.test.ts` wherever they count a review phase's gates or drive a review through two visits.
- `README.md`.

Documents: `docs/GUIDE.md`, the viewer's guide (`packages/viewer/src/docs/sections/`), `site/docs.html` regenerated, `docs/ARCHITECTURE.md`.

Readers of the `gates.evaluated` event, checked and not expected to change: `packages/core/src/engine/conformance.ts` (compares the event with its rows by kind), `packages/harness/src/trial_checks.ts` (reads `results[].pass` through a schema), `packages/viewer/src/web/events.ts` (prints a sentence from the booleans).

## Behaviour that changes

- A review phase of the five shipped flows keeps its findings at each judging and, on a later visit, does not pass until each earlier finding is answered. A second review that today passes by rewriting its document will be sent back once with the list of ids to answer.
- The status of a run in a review phase gains a section when there are earlier findings.
- The five reports gain a section, or one line when no review sent the work back.
- `gates.evaluated` events of a review phase grow: up to 200 findings of about 350 characters each, at every judging of that phase, the stop hook's judgings included.
- A custom gate anyone has written keeps working: what it returns is read as before, and the new field is optional.
- Nothing changes for a loop that does not name the new gate, or for a run already in progress, which is held to the loop and gate scripts it started under.

## Risks

- **A reviewer is blocked by the layout, not by the work.** The gate reads a table row or a line; a finding written in another shape is not seen, or an answer is not recognised. Mitigation: the message names the ids it could not find answers for and shows the exact line to write; the skill shows the layout; a test for each misreading found.
- **A findings table that is read wrongly keeps wrong findings**, and a later visit then asks for answers to ids that were never findings (an `R-3` mentioned in a sentence). Mitigation: only rows of the findings section that start with an id and a severity are findings.
- **The event grows the ledger.** A run with many judgings of a large review would add tens of kilobytes each time. Mitigation: the limits in AC-1 and AC-6; a measurement in the tests (AC-26).
- **The verdict and the answers disagree in a way the gate cannot see**: a finding marked closed that is not. Accepted and said in the guide (AC-27); it is the specification's first non-goal.
- **Existing tests that drive a review through two visits** will fail until their second review answers the first's findings. They are tests of the flows, to be found in the full suite and corrected in the tests phase, as happened with the review method.
- **A gate script from an older install has no such gate**: a repository must run `lilcaddie update` to get it. Until then its loops are the old ones too, so nothing asks for it.
- **Text from a review document reaches a terminal and a report.** Mitigation: `oneLine` and a length limit on everything kept, where it is kept.

## Data and migrations

No table and no column is added, and the `events` table is not changed. The findings travel in the payload of the existing `gates.evaluated` event, as an added field on the entry of the gate that kept them; older events have no such field and are read as keeping nothing. `gate_results` rows are unchanged. Nothing is migrated.

## Rollback

Remove the gate from `withRework`, regenerate the flows and remove the status and report sections. Events already written keep their extra field, which nothing then reads. Runs started with the gate keep it until they end, since a run is held to its loop.
