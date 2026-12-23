# Clubhouse forwarding base — tests

Twenty-seven tests in two new files. Twenty-four fail before the fixes, each
for the reason its finding gives. Three pass already, and are kept on purpose:
two stand exactly at a limit whose other side is tested beside them, and one
shows that an output with no secret in it is left alone.

Findings SEC-7 to SEC-13 are Low and are not fixed in this run, so they have
no test; each is named under "End to end".

## Unit

`packages/core/src/engine/bundle_proof.test.ts`:

- SEC-1 — "says only consistency was proved where no approver is enrolled"
- SEC-1 — "says approvals were proved when an enrolled key signed each one"
- SEC-1 — "refuses an unsigned approval when signatures are required, with no approver enrolled"
- SEC-1 — "takes nothing in from a bundle that fails a required signature"
- SEC-2 — "voids the approval that was signed after it"
- SEC-2 — "is noticed without any signature, by the history the approval recorded"
- SEC-2 — "records a history on a person’s action on a run"
- SEC-4 — "is refused as input when a payload is nested far too deep"
- SEC-4 — "is read when its deepest value is 64 levels down" (at the limit; passes already)
- SEC-4 — "is refused as input when its deepest value is 65 levels down"
- SEC-4 — "is refused as input when a payload holds a \_\_proto\_\_ key"
- SEC-4 — "is read at exactly 33554432 characters" (at the limit; passes already)
- SEC-4 — "is refused as input at 33554433 characters"
- SEC-5 — "does not hold when the goal was changed"
- SEC-5 — "does not hold when the loop was changed"
- SEC-5 — "does not hold when the start time was changed"
- SEC-5 — "does not hold when the head it names has the last event’s number and another hash"
- SEC-6 — "is sealed by the checkout that exported it, which a stranger does not know"
- SEC-6 — "is named once the checkout is enrolled"
- SEC-6 — "is refused when a known checkout is required and the seal is a stranger’s"
- SEC-6 — "is refused when a known checkout is required and there is no seal"
- SEC-6 — "does not hold when an event was removed after it was sealed"
- SEC-6 — "keeps one key for a checkout from one export to the next"
- SEC-6 — "refuses an agent that tries to enroll a checkout, and enrolls nothing"

`packages/core/src/engine/records_secrets.test.ts`:

- SEC-3 — "are removed from a decision’s question, choice, options and rationale"
- SEC-3 — "are removed from an output’s value"
- SEC-3 — "leave an output without a secret as it was written" (passes already)

Corrected on the second visit to this phase (2026-12-14), after the first
attempt at the fixes:

- "are removed from a decision’s question, choice, options and rationale" gave
  the decision a reversibility the engine does not have (`reversible`); it is
  `two-way`. The test could never have passed.
- "records a history on a person’s action on a run" reads the field by its
  new name, `runHistory`.

Existing tests that state the new behaviour, changed on the same visit:

- SEC-2 — `packages/core/src/engine/engine_records.test.ts` — "is recorded as approved with the person’s choice, the recommendation kept beside it" and "writes an approval without a choice exactly as before, beside one with a choice" state a `decision.approved` event whole, so each now names `runHistory` in it.
- SEC-6 — `packages/core/src/project/trust.test.ts` — "counts the files that decide what is run, and no others" now counts `.lilcaddie/origins.json`.
- SEC-2 — `packages/core/src/device/server.test.ts` — "records an approval the device signed, which the approval gate then counts", unchanged: it is what holds a device's signature to the same message a terminal's is made over.

These run the engine against a real store in a temporary folder, as the
neighbouring `bundle.test.ts` does; nothing is stood in for.

Added or corrected on the third visit (2026-12-14), for the code review's
findings; each is named by the review's id and the finding it belongs to:

- R-1 (SEC-2) — `engine_records.test.ts`: the three `runHistory` lines are written so that lint passes; the payload is still compared whole.
- R-2 (SEC-1) — `bundle_proof.test.ts`, "a waiver in a bundle": "does not hold when a waiver recorded as a person’s is not signed, where an approver is enrolled"; "does not hold when a waiver recorded as a person’s is not signed and signatures are required"; "asks no signature of a waiver an agent recorded, where signatures are required"; "proves approvals where an agent recorded a waiver and an enrolled person confirmed it and approved".
- R-3 (SEC-1) — `bundle_proof.test.ts`: "says nothing was proved where the bundle does not hold"; and `proved` is null in "refuses an unsigned approval when signatures are required, with no approver enrolled".
- R-5 (SEC-5) — `bundle_proof.test.ts`: "does not hold when the loop’s hash was changed".
- R-6 (SEC-3) — `records_secrets.test.ts`: "are refused in an output’s value, and nothing is recorded", in place of "are removed from an output’s value".
- R-12, R-8, R-9, R-15, R-20, R-21, R-23 (SEC-6) — `packages/core/src/engine/origin.test.ts`, 26 tests of a checkout's key, a seal, enrolling a checkout and the list of known checkouts, with their refusals.
- R-13 (SEC-1) — "takes nothing in from a bundle that fails a required signature" is removed: it asserted on a ledger that verifying never changes.
- R-14 (SEC-5, SEC-2) — `bundle_proof.test.ts`: "does not hold when the run is said to start 1 ms after its first event"; "does not hold when the run is said to start 60001 ms before its first event"; "holds when the run is said to start exactly 60000 ms before its first event"; "still verifies as signed in the run’s bundle, which leaves the activity out"; "still stands where it was made, by the history it recorded, with no approver enrolled".
- R-17 (SEC-4) — `bundle_proof.test.ts`: "is refused as input when a payload holds a number too large to be one"; "is refused as input at 33554433 bytes, nearly all of them three-byte characters".
- R-26 — the ids of this run are out of the `describe` titles of `bundle_proof.test.ts`.

Added or corrected on the fourth visit (2026-12-14), for the second review:

- R-28 (SEC-6) — `apps/cli/src/cli_bundle.test.ts`: its helper returns the run's id as the engine gave it, so the file typechecks.
- R-29 (SEC-6) — `origin.test.ts`: "is still made where a hard link cannot be, failing with EPERM"; "is still made where a hard link cannot be, failing with ENOTSUP".
- R-30 (SEC-6) — `origin.test.ts`: "is the one another process made first, and no temporary file is left"; "is refused as a store failure where it cannot be written, and nothing new is left"; "is refused as a store failure naming the temporary file, where that file cannot be removed".
- R-31 (SEC-6) — `bundle_proof.test.ts`: "is refused its own key as a store failure, and no key is written to the working folder"; "is refused a sealed export as a store failure, and no key is written to the working folder".
- R-32 (SEC-6) — `bundle_proof.test.ts`: "does not stop an unsealed bundle being verified where no checkout is asked for"; "does not stop an unsealed bundle being taken in where no checkout is asked for"; "is refused as a definition when a known checkout is required"; "is refused as a definition when the bundle is sealed".
- R-33 (SEC-3) — `records_secrets.test.ts`: "are named by their kind where an output is refused for one, without being repeated"; "are not seen in an output that is a 64-character digest"; "are not seen in an output that only says the word token"; "are not said to be in an output of 200001 characters, which is refused as too long to check, and nothing is recorded".
- R-34 (SEC-6) — `origin.test.ts`: "is not valid when its checkout’s key signed the digest alone".
- R-35 (SEC-6) — `origin.test.ts`: "stores the key as its checkout gives it, where it was passed with other line ends".

Added on the fifth visit (2026-12-14), for the third review; the code they pin already behaved so, and each passes:

- R-41 (SEC-6) — `origin.test.ts`: "is refused as a store failure where no hard link can be made and its file cannot be written whole, and the folder is left empty"; "is the one another process made before its file could be created, where no hard link can be made"; "is refused as a store failure where its temporary file cannot be written, and the folder is left empty"; "is refused as a store failure where no hard link can be made and its file may not be created, and the folder is left empty".

## Integration

- SEC-1, SEC-6 (R-11, R-25) `apps/cli/src/cli_bundle.test.ts` — eleven tests of the command line: "writes the run’s record with the seal of the checkout it was exported in"; "exits 2 with --require-origin on a bundle that is not sealed, saying so"; "exits 2 with --require-origin on a bundle sealed by a checkout that is not enrolled, saying so"; "exits 0 with --require-origin once the sealing checkout is enrolled, naming it"; "exits 2 with --require-signed where an approval is not signed and no approver is enrolled"; "exits 0 without --require-signed on the same bundle, saying only consistency was proved"; "says in its --json document what was proved and which checkout sealed the bundle"; "says in its --json document that nothing was proved where the bundle does not hold"; "prints this checkout’s id and its public key"; "refuses an agent as a person’s to do, and writes no list of checkouts"; "enrolls the checkout for a person, and tells them to run lilcaddie trust again".
- SEC-6 (R-10) `packages/harness/src/sandbox_protect.test.ts` — "covers the files that say who may approve and which checkouts the project knows".

## End to end

None for the findings fixed here: no path through a browser or a network is
changed. Not tested because not fixed in this run, and left open for the
owner: SEC-7, SEC-8, SEC-9, SEC-10, SEC-11, SEC-12, SEC-13.
