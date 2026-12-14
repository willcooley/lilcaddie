# Outside detector as gate evidence — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. The gate is a new shared custom gate beside `security-scan.mjs`; the report file follows `lib/reports.mjs`; findings go out through the `findings` list `customGate` already accepts; AC-35 is today's `recordWaiver` and `isWaivable`, unchanged. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or by a task below (malformed report by T-3 and T-21, stale report by T-12, path safety by T-11 and T-12, a finding the engine would reject by T-7 and T-23, size by T-2, false blocks by T-5, T-6 and T-24, path forms by T-8). No conflicts.
- research.md against investigation.md: OPT-1, reading the report by hand, is the only option that fits a gate file that may import only Node's modules and `./lib/`. No conflicts.
- Unknowns carried forward: no user-interface detector is installed, so the gate is tried against a report Semgrep writes and against hand-written reports (T-27); whether a redirected report is kept whole by every shell is not answered here and is said in the guide (T-29).
- Review findings, first visit. R-1, R-2 and R-5 need no change to the code: each is behaviour the code has and no test held, and the tests are added in the tests phase (`packages/harness/src/gate_detector.test.ts`). R-3, R-4 and R-6 are tasks T-30 to T-32 below. R-7 gets the test it recommends (`packages/harness/src/gate_detector_engine.test.ts`). R-8, R-9, R-10 and R-12 are left as the review says, and R-10 is said in security.md. R-11 is left and reported in the run's report.
- Review findings, second visit. R-13 (a wrong version quoted whole in the message) is Minor and is left open; it is named in the report as a follow-up.

## Approach

The reader comes first because it is pure: a file in, a list of results or a reason it cannot be read out. The gate is built on it and owns every test, since a shared gate's tests call the gate file itself. The documents come last, when the option names are settled. U-1 must be finished before U-2; U-3 can be written at the same time as U-2.

## Work units

### U-1 The SARIF reader

Files: `packages/harness/flows/shared/gates/lib/sarif.mjs`
Depends on: none

- [x] T-1 [AC-21] Add `readSarif(file, rel, root)`: parse the file as JSON and refuse, with a reason, anything that is not an object with `version` "2.1.0" and a `runs` array of objects (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-2 [AC-22] Refuse a file larger than `MAX_SARIF_BYTES` (20 MB) from its size, before reading it (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-3 [AC-13] [AC-21] Walk every run's `results`, refusing a `results` that is present and not an array or a result that is not an object, and skipping a run with no `results` (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-4 [AC-11] Give each result its level: its own, else its rule's `defaultConfiguration.level` found by `ruleIndex` or by `ruleId` in the run's `tool.driver.rules`, else `warning` (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-5 [AC-12] Leave out a result whose `suppressions` is a non-empty array with no suppression of status `underReview` or `rejected` (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-6 [AC-37] Leave out a result whose `kind` is present and is not `fail`, and one whose level is `none` (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-7 [AC-16] [AC-17] Give each result a rule id, a message on one line and a start line only when it is a positive integer, each string cut to 500 characters (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-8 [AC-14] [AC-15] Give each result its file: the first location's `artifactLocation.uri`, a `file:` address or a path made relative to the repository's root with forward slashes when it is inside it, kept as given when it is not, and the tool's name when there is none (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-9 [AC-25] Report whether any invocation of any run has `executionSuccessful` false, and the tool's name from the first run's `tool.driver.name` (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-10 [AC-36] Add `looksLikeSarif(file)`: true for an empty file and for one of at most 20 MB that parses as an object with a `runs` array (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-30 [R-3] Take a leading byte-order mark off by comparing the first character's code with a named `0xfeff`, not with the character written into a pattern (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-31 [R-6] Stop exporting `MAX_SARIF_BYTES`, which no other file imports (`packages/harness/flows/shared/gates/lib/sarif.mjs`)
- [x] T-32 [R-4] Have `readSarif` refuse a report that holds no run, saying that it lists no run, so that the gate is not judged (`packages/harness/flows/shared/gates/lib/sarif.mjs`)

### U-2 The detector gate and its tests

Files: `packages/harness/flows/shared/gates/detector.mjs`, `packages/harness/src/gate_detector.test.ts`, `packages/harness/src/gate_detector_engine.test.ts`, `packages/harness/src/flows.test.ts`, `packages/harness/fixtures/false-blocks/detector--suppressed-and-passing-results.json`
Depends on: U-1

- [x] T-11 [AC-28] [AC-29] [AC-30] Refuse, before anything runs, a gate with no `command`, no `report`, or a `report` that `reportPath` says is outside the repository, each telling the agent to stop for a person (`packages/harness/flows/shared/gates/detector.mjs`)
- [x] T-12 [AC-26] [AC-36] Before running, remove an earlier report that `looksLikeSarif`, telling the engine with `context.wrote`, and refuse without deleting or running when the file is something else (`packages/harness/flows/shared/gates/detector.mjs`)
- [x] T-13 [AC-9] [AC-10] [AC-8] Read the `level` option (`error`, `warning`, `note`; `warning` when unset) and refuse any other value for a person to fix (`packages/harness/flows/shared/gates/detector.mjs`)
- [x] T-14 [AC-31] [AC-19] Run the command with `context.exec` under `timeoutMs`, 20 minutes when unset, and fail with "did not finish in time" when it timed out (`packages/harness/flows/shared/gates/detector.mjs`)
- [x] T-15 [AC-18] Fail as not judged, saying the detector is not installed or not on the PATH, when `couldNotStart` (`packages/harness/flows/shared/gates/detector.mjs`)
- [x] T-16 [AC-24] Fail as not judged when the exit code is in the `failedExit` option, whatever the report lists (`packages/harness/flows/shared/gates/detector.mjs`)
- [x] T-17 [AC-20] [AC-21] [AC-22] [AC-25] [AC-27] Fail as not judged, with the exit code and the end of the output and with no findings, when the report is missing, cannot be read, is too large or says a run failed (`packages/harness/flows/shared/gates/detector.mjs`)
- [x] T-18 [AC-1] [AC-23] With no counted finding, pass on exit code 0 naming the detector, and fail as not judged on any other code (`packages/harness/flows/shared/gates/detector.mjs`)
- [x] T-19 [AC-2] [AC-3] [AC-4] [AC-5] [AC-7] With counted findings, fail naming the first 50 as `file:line: [rule] text` and the total, and hand over the list as `findings` only when there are at most 2,000 (`packages/harness/flows/shared/gates/detector.mjs`)
- [x] T-20 [AC-32] Record as evidence the command, the exit code, the report's path, the level, the count of findings and the count of results below the level (`packages/harness/flows/shared/gates/detector.mjs`)
- [x] T-21 [AC-1] [AC-2] [AC-3] [AC-4] [AC-7] [AC-8] [AC-9] [AC-10] [AC-11] [AC-12] [AC-13] [AC-14] [AC-15] [AC-16] [AC-17] [AC-37] Test passing, failing and what a finding says, calling the gate file with a hand-made context whose command is a script that writes the report (`packages/harness/src/gate_detector.test.ts`)
- [x] T-22 [AC-18] [AC-19] [AC-20] [AC-21] [AC-22] [AC-23] [AC-24] [AC-25] [AC-26] [AC-27] [AC-28] [AC-29] [AC-30] [AC-31] [AC-32] [AC-36] Test every could-not-scan case, the loop file's mistakes and the evidence (`packages/harness/src/gate_detector.test.ts`)
- [x] T-23 [AC-5] [AC-6] [AC-35] Test the gate through the engine: its findings are accepted by `evaluateGates`, a waiver that covers every one passes the gate, and an agent's `waiver_record` for it is refused with nothing recorded (`packages/harness/src/gate_detector_engine.test.ts`)
- [x] T-24 [AC-12] [AC-37] Add a false-blocks case: a report holding only suppressed, passing and note-level results from a detector that exits 0 must pass (`packages/harness/fixtures/false-blocks/detector--suppressed-and-passing-results.json`)
- [x] T-25 [AC-33] Add `detector` to the list of gate names an install writes (`packages/harness/src/flows.test.ts`)

### U-3 Documents

Files: `docs/ARCHITECTURE.md`, `docs/GUIDE.md`, `packages/harness/README.md`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`
Depends on: U-1

- [x] T-26 [AC-33] Add the `detector` row to the table of shared gates (`docs/ARCHITECTURE.md`)
- [x] T-27 [AC-34] Add "A detector's report as a gate" under "Custom gates": the options, an example loop-file gate running a user-interface detector, how exit codes are read, and what was and was not tried (`docs/GUIDE.md`)
- [x] T-28 [AC-34] Say in the harness README that `lib/sarif.mjs` is the one SARIF reader and which gate uses it (`packages/harness/README.md`)
- [x] T-29 [AC-34] Add the same how-to to the guide's source, with the note that a detector which only prints its report is run with the shell's redirection, and regenerate `site/docs.html` with `pnpm --filter @lilcaddie/viewer build && pnpm --filter @lilcaddie/viewer docs:site` (`packages/viewer/src/docs/sections/howto.ts`, `site/docs.html`)
