# Outside detector as gate evidence — architecture

## Approach

One new shared custom gate, `detector`, and one new library file beside the others the shared gates use. The gate runs the command the loop file names, then reads the SARIF report that command wrote to a file inside the repository. The reader turns the report into plain results; the gate decides between three outcomes: passed, failed on findings (with the findings handed to the engine, which already applies waivers to a custom gate's findings), or not judged because the detector could not scan. Nothing in `packages/core` changes: the engine already accepts `findings` from a custom gate and already refuses an agent's waiver for any gate but a grep gate.

## Components

- `packages/harness/flows/shared/gates/lib/sarif.mjs` — the one SARIF reader: `readSarif` and `looksLikeSarif`. New.
- `packages/harness/flows/shared/gates/detector.mjs` — the gate. New.
- `packages/harness/src/gate_detector.test.ts` — the gate called directly with a hand-made context. New.
- `packages/harness/src/gate_detector_engine.test.ts` — the gate judged by the engine, with waivers. New.
- `packages/harness/fixtures/false-blocks/detector--suppressed-and-passing-results.json` — correct work the gate must pass. New.
- `packages/harness/src/flows.test.ts` — the list of installed gate names. Changed.
- `packages/harness/flows/shared/gates/lib/commands.mjs`, `lib/reports.mjs` (`reportPath`), `lib/work.mjs` (`notApplicable`) — used as they are.
- `docs/ARCHITECTURE.md`, `docs/GUIDE.md`, `packages/harness/README.md`, `packages/viewer/src/docs/sections/howto.ts`, `site/docs.html` — documents. Changed.

## File placement

- `packages/harness/flows/shared/gates/lib/sarif.mjs` — used by: the shared gates only. Kind: source. Role: code several gates may share. Copies: `packages/harness/flows/shared/gates/lib/reports.mjs`, beside it.
- `packages/harness/flows/shared/gates/detector.mjs` — used by: loop files, through the flows' shared folder. Kind: source. Role: a shared custom gate. Copies: `packages/harness/flows/shared/gates/security-scan.mjs`, beside it.
- `packages/harness/src/gate_detector.test.ts` — used by: the harness package's tests. Kind: test. Role: one shared gate's test. Copies: `packages/harness/src/gate_spec_clarified.test.ts`, beside it.
- `packages/harness/src/gate_detector_engine.test.ts` — used by: the harness package's tests. Kind: test. Role: a shared gate judged by the engine. Copies: `packages/harness/src/gate_pr_ready.test.ts`, beside it.
- `packages/harness/fixtures/false-blocks/detector--suppressed-and-passing-results.json` — used by: `packages/harness/src/false_blocks.test.ts`. Kind: test data. Role: a false-blocks case. Copies: `packages/harness/fixtures/false-blocks/tests-run--report-with-a-byte-order-mark.json`, beside it.

## Data flow

1. A phase's gates are judged. The engine's `customGate` calls the gate with its context and the gate's entry from the loop file. The loop file was trusted by a person before any of it runs; the caller is judged there, not here.
2. The gate checks its options, which arrive from the loop file: `command` and `report` must be non-empty strings, `report` must resolve inside the repository (`reportPath`), `level` must be `error`, `warning` or `note`, `timeoutMs` a positive number, `failedExit` a list of integers. A wrong option fails the gate with a message for a person; nothing has run.
3. If a file exists at the report path, `looksLikeSarif` reads it only when it is at most 20 MB. An earlier report is deleted and `context.wrote` is told; anything else stops the gate without deleting.
4. The gate runs the command with `context.exec`, which bounds the time (the gate's `timeoutMs`, 20 minutes by default) and keeps at most 64,000 characters of output.
5. Timed out: fail. Could not start: not judged. Exit code listed in `failedExit`: not judged.
6. `readSarif` checks the report's size (at most 20 MB) before reading, parses it, and checks every shape it uses by hand; a report it cannot read gives a reason, and the gate is not judged. The 20 MB limit bounds the work: every result is read once, in one pass.
7. The gate keeps the results at or above its level. None left and exit 0: pass. None left and another exit code, or a run that says it failed: not judged. Some left: fail, with the first 50 in the message and, when there are at most 2,000, all of them as `findings`.
8. The engine checks the `findings` list against `findingSchema`, applies the waivers in force (`afterWaivers`), and records the result with the gate's evidence.

## Decisions

- **D-1** Use OPT-1: read the report by hand in `lib/sarif.mjs`, with no dependency. Why: a gate file is copied into a repository and can import only Node's modules and `./lib/`; the packages found do not read reports. Reversible: yes, it is one file behind two functions.
- **D-2** A new gate `detector`, not an option of `security-scan` or `visual-check`. Why: those gates' verdicts and messages are about scanners and screenshots, their loops ship today, and a gate that returns findings must fail for no other reason; a separate gate changes nothing existing. Reversible: yes, until loop files outside this repository name it.
- **D-3** The report is a file the command writes, named by the `report` option; what the command prints is never parsed. Why: printed output is cut at 64,000 characters and mixes two streams. Reversible: yes; reading printed output could be added as another option.
- **D-4** Findings come from the report; the exit code only tells "could not scan" apart (non-zero with no counted finding, or a code in `failedExit`). Why: detectors disagree on exit codes (Semgrep 0 or 1, impeccable 2 for findings and 1 for failure). Reversible: yes.
- **D-5** The gate does not let an agent waive its findings. Why: `isWaivable` stays as the waivers change decided it; a person's waiver covers a detector's finding. Reversible: yes, by widening `isWaivable` later.
- **D-6** No shipped loop names the gate. Why: lilcaddie ships no detector and a person chooses one; the guide shows the gate entry to add. Reversible: yes.

## Alternatives rejected

- OPT-2, `node-sarif-builder`: rejected because it writes SARIF logs and does not read them, and a gate copied into `.lilcaddie/gates/` has no `node_modules` to load it from.
- OPT-3, `@types/sarif`: rejected because types are erased at run time, so the report would be cast, which rule D1 forbids, and the gates are plain `.mjs`.
- Reading SARIF inside `packages/core` as a built-in gate type: rejected because it would add a gate type to the loop definition's schema, which every loop file and harness reads, for something a custom gate already can do.
