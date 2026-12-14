# Outside detector as gate evidence — tests

Every test of the gate calls the gate file itself with a real command: a small script that stands in for a detector, writes the report the test gave it and exits with the code the test asked for.

## Unit

- AC-1 `packages/harness/src/gate_detector.test.ts` — "passes when the detector exits 0 and its report lists nothing, naming the detector"; "reads a report that starts with a byte-order mark"; "reads a run that has no results"
- AC-2 `packages/harness/src/gate_detector.test.ts` — "fails on a finding, naming its rule, file and line"; "fails on findings even when the detector exits 0"
- AC-3 `packages/harness/src/gate_detector.test.ts` — "fails on a finding, naming its rule, file and line"; "names the first 50 of 120 findings and says there are 120"
- AC-4 `packages/harness/src/gate_detector.test.ts` — "names the first 50 of 120 findings and says there are 120"
- AC-5 `packages/harness/src/gate_detector.test.ts` — "hands every finding over with its rule, file, line and text"; "hands over exactly 2,000 findings"
- AC-7 `packages/harness/src/gate_detector.test.ts` — "fails on 2,001 findings and hands none over"
- AC-8, AC-9, AC-10 `packages/harness/src/gate_detector.test.ts` — "with level undefined/warning/error/note counts …" (four cases); "refuses a level it does not know, for a person to fix, and runs nothing"
- AC-11 `packages/harness/src/gate_detector.test.ts` — "gives a result with no level its rule’s default, found by index or by id"; "gives a result with no level and no rule default the level warning"
- AC-12 `packages/harness/src/gate_detector.test.ts` — "does not count a suppressed result"; "counts a result whose suppression is under review, rejected or empty"
- AC-13 `packages/harness/src/gate_detector.test.ts` — "counts the results of every run in the report"
- AC-14 `packages/harness/src/gate_detector.test.ts` — "reports a file: address inside the repository as a path from its root"; "reports a relative path with forward slashes, without a leading ./"
- AC-15 `packages/harness/src/gate_detector.test.ts` — "reports the detector’s name as the file of a result that names none"
- AC-16 `packages/harness/src/gate_detector.test.ts` — "hands every finding over with its rule, file, line and text"; "leaves out a start line that is not a positive whole number"
- AC-17 `packages/harness/src/gate_detector.test.ts` — "cuts a rule id, a file and a message to 500 characters, and puts the message on one line"
- AC-37 `packages/harness/src/gate_detector.test.ts` — "does not count a result of kind pass/open/informational/notApplicable/review" (five cases); "counts a result of kind fail"
- AC-18 `packages/harness/src/gate_detector.test.ts` — "is not judged when the command cannot be started, saying the detector is not installed"
- AC-19 `packages/harness/src/gate_detector.test.ts` — "fails when the detector does not finish within the time limit"
- AC-20 `packages/harness/src/gate_detector.test.ts` — "is not judged when the detector writes no report, giving its exit code"; "is not judged when the detector exits 0 and writes no report"
- AC-21 `packages/harness/src/gate_detector.test.ts` — "is not judged when the report is …" (eight cases: not JSON, an array, another version, no runs, runs not a list, a run not an object, results not a list, a result not an object)
- AC-22 `packages/harness/src/gate_detector.test.ts` — "is not judged when the report is larger than 20 MB"
- AC-23 `packages/harness/src/gate_detector.test.ts` — "is not judged when the detector exits non-zero and the report lists nothing that counts"
- AC-24 `packages/harness/src/gate_detector.test.ts` — "is not judged on an exit code the loop file lists as could-not-scan, whatever the report lists"; "judges findings on an exit code the loop file does not list"
- AC-25 `packages/harness/src/gate_detector.test.ts` — "is not judged when the report says a run did not succeed"
- AC-26 `packages/harness/src/gate_detector.test.ts` — "removes a report left by an earlier run before starting the detector"; "removes an empty file at the report path"
- AC-27 `packages/harness/src/gate_detector.test.ts` — each could-not-scan test asserts that no finding is handed over
- AC-28, AC-29, AC-30 `packages/harness/src/gate_detector.test.ts` — "refuses no command / an empty command / no report / a report outside the repository for a person to fix, and runs nothing"; with plan-audit finding F-1, "refuses a time limit that is not a positive number …" and "refuses could-not-scan codes that are not a list of whole numbers …"
- AC-31 `packages/harness/src/gate_detector.test.ts` — "fails when the detector does not finish within the time limit" (a limit of 500 ms stops a 30-second command); "gives the detector 20 minutes when the loop file sets no time limit"
- AC-32 `packages/harness/src/gate_detector.test.ts` — "records the command, the exit code, the findings counted and the results below the level"
- AC-36 `packages/harness/src/gate_detector.test.ts` — "refuses, without deleting or running, when the report path holds a file that is not a report"
- AC-12, AC-37 `packages/harness/src/false_blocks.test.ts` with `packages/harness/fixtures/false-blocks/detector--suppressed-and-passing-results.json` — a report holding only suppressed, passing, informational and note-level results, with a byte-order mark, must pass
- Not tied to a criterion: `packages/harness/src/gate_detector.test.ts` — "does not apply, and runs nothing, when the loop file ties it to an output that says otherwise" (the `onlyIf` option every shared gate that runs a tool has)

## Integration

- AC-5 `packages/harness/src/gate_detector_engine.test.ts` — "fails on its findings when no waiver is in force"; "sets aside the one finding a waiver covers and names the two that are left"
- AC-6 `packages/harness/src/gate_detector_engine.test.ts` — "passes when every finding is covered by a waiver in force"; "passes with exactly 2,000 findings, all covered"
- AC-7 `packages/harness/src/gate_detector_engine.test.ts` — "fails with 2,001 findings whatever waiver is in force"
- AC-27 `packages/harness/src/gate_detector_engine.test.ts` — "stays not judged, whatever waiver is in force, when the detector could not scan"
- AC-35 `packages/harness/src/gate_detector_engine.test.ts` — "refuses an agent’s waiver of one of its findings, and records nothing". The refusal exists today; the test fails now only because the gate file it loads does not exist, and holds the behaviour for the new gate (plan-audit finding F-2).
- AC-33 `packages/harness/src/flows.test.ts` — "all fifteen install side by side: they share their gates and commands" (the list of installed gate names gains `detector`)

## End to end

None as an automated test: lilcaddie ships no detector, and a test that downloaded one would need the network. AC-34 is a document and is checked by reading it in the verification phase, where the gate is also tried by hand against a report Semgrep writes.

## Added on the return visit from the code review

Listed here by level; each is in the files named above.

- Unit, R-1, AC-17 `packages/harness/src/gate_detector.test.ts` — "takes control characters out of a rule id, a file and a message". Passes already: the code does it.
- Unit, R-2, AC-11 `packages/harness/src/gate_detector.test.ts` — "finds a rule by its place in the report’s own list, past an entry that is not a rule"; "takes the first of two rules with one id"; "does not take a rule from an index outside the list". Pass already.
- Unit, R-4, AC-21 `packages/harness/src/gate_detector.test.ts` — "is not judged when the report holds no run at all". Fails until T-32 is built.
- Unit, R-5, AC-9 `packages/harness/src/gate_detector.test.ts` — "refuses a level that is not text, for a person to fix, and runs nothing". Passes already.
- Integration, R-7, AC-5, AC-17 `packages/harness/src/gate_detector_engine.test.ts` — "sets aside a finding whose rule, file and message were each cut to the engine’s limit". Passes already.

One test written on this visit was wrong and was corrected before it was recorded: the first form of the control-character test refused the line breaks the gate's own message has between findings.
