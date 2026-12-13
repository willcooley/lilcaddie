# Outside detector as gate evidence — investigation

## How it works today

A custom gate is a module in `.lilcaddie/gates/<name>.mjs` whose default export takes `(context, gate)` and returns `{pass, message, evidence?, evaluated?, findings?}`. `loadCustomGates` (`packages/core/src/project/custom_gates.ts`) loads each file by its hash; `customGate` (`packages/core/src/loop/gates.ts`) parses what it returns with `gateOutcomeSchema`, keeps `findings` only when it is a list of at most `MAX_WAIVABLE_FINDINGS` (2,000) items that each fit `findingSchema` (`rule`, `file`, optional positive integer `line`, `text`, each string at most 500 characters), and otherwise drops the list and lets the gate's own verdict stand. `afterWaivers` then sets aside the findings a waiver in force covers, and a failing gate whose every finding is covered passes. Since the waivers change, a custom gate can therefore hand over findings; no shipped custom gate does.

The gates lilcaddie ships live in `packages/harness/flows/shared/gates/` and are hand-written `.mjs` source (the rest of `flows/` is generated). Every flow's `flow.json` has `"include": ["../shared"]`, so installing any flow installs every shared gate; `packages/harness/src/flows.test.ts` (near line 345) holds the exact list of gate names an install writes.

Two shipped gates run an outside tool:

- `security-scan.mjs` runs each tool's command with `context.exec` and reads only the exit code. In mode `clean` any non-zero code is "reports findings", and the message quotes the last 25 lines of output. A tool that could not start (`couldNotStart` in `lib/commands.mjs`: exit 127 or 9009, or the shell's "not found" text) fails with `evaluated: false` when every problem is a missing tool. It cannot tell a detector that exits 2 for findings from one that exits 1 because it could not scan, and it returns no `findings`.
- `accessibility-check.mjs` does the same for one command.

`context.exec` is `execCommandHere` in `gates.ts`. It runs the command through the shell in the repository's root, merges standard output and standard error into one string, and keeps only the last 64,000 characters (`MAX_COMMAND_OUTPUT_CHARS`). A report printed by the command can therefore be cut, or mixed with warnings.

One gate already reads a report file a command writes: `tests-run.mjs`, with `lib/reports.mjs`. `reportPath(context, option)` refuses a path that is empty or leads outside the repository; `clearReport(file, rel)` deletes an earlier report before the command runs, and refuses to delete a file that is not a test report; `readTestReport` refuses a missing file and one over 64 MB. `context.wrote(file)` tells the engine the gate itself changed a file (used by `lib/bench.mjs` and `lib/perf.mjs`), so that the change does not count against the pass.

`notApplicable(context, gate)` in `lib/work.mjs` gives the shared `onlyIf`, `afterApproval` and return-visit options.

An agent may record a waiver only for a gate `isWaivable` accepts (`packages/core/src/loop/waivers.ts`): a `grep` gate with `absent: true`. `recordWaiver` in `packages/core/src/engine/waivers.ts` refuses any other gate with "cannot have a finding waived". A person's waiver (`recordHumanWaiver`) names any gate id a loaded loop has, so it can cover a custom gate's findings.

## Relevant code

- `packages/harness/flows/shared/gates/security-scan.mjs`, `accessibility-check.mjs` — the nearest existing gates; the new gate sits beside them.
- `packages/harness/flows/shared/gates/lib/commands.mjs` — `couldNotStart`, `tail`.
- `packages/harness/flows/shared/gates/lib/reports.mjs` — `reportPath`, `clearReport`, `readTestReport`: the pattern for a report file.
- `packages/harness/flows/shared/gates/lib/work.mjs` — `notApplicable`.
- `packages/core/src/loop/gates.ts` — `customGate`, `afterWaivers`, `MAX_REPORTED`, `MAX_WAIVABLE_FINDINGS`, `execCommandHere`.
- `packages/core/src/loop/waivers.ts` — `findingSchema`, `isWaivable`.
- `packages/core/src/loop/gates_waivers.test.ts` — how a custom gate's findings and waivers are tested in the engine.
- `packages/harness/src/gate_spec_clarified.test.ts` — how one shared gate is tested: it imports the `.mjs` file and calls it with a hand-made context.
- `packages/harness/src/flows.test.ts` — the list of installed gate names.
- `packages/harness/src/false_blocks.test.ts`, `packages/harness/fixtures/false-blocks/` — correct work a shared gate must pass.
- `docs/ARCHITECTURE.md` (the table of shared gates under "Flows — BUILT"), `docs/GUIDE.md`, `packages/harness/README.md`, `packages/viewer/src/docs/sections/` (the guide's source for `site/docs.html`).

## Constraints

- (a) Source is grouped by role inside packages: `packages/harness/flows/shared/gates/` holds gates, `packages/harness/src/` holds the harness code. (b) A gate's test is not beside the gate: it is in `packages/harness/src/`, named for the gate, as `packages/harness/src/gate_spec_clarified.test.ts` and `packages/harness/src/gate_pr_ready.test.ts`. (c) Gate files are kebab-case `.mjs` (`security-scan.mjs`, `tests-run.mjs`); TypeScript files are snake_case with `.test.ts` for tests (`hook_server.ts`, `flows_trace.test.ts`). (d) Code shared by gates is in `packages/harness/flows/shared/gates/lib/` (`lib/commands.mjs`, `lib/reports.mjs`). (e) A gate file imports only Node's own modules and `./lib/`: it is copied into a repository's `.lilcaddie/gates/` and must run there with no package installed. `core` imports `shared`, never the reverse; packages never import apps.
- A gate file cannot import zod, so outside data (the report) is checked by hand, shape by shape, and anything unexpected is a "cannot be read" result, never a thrown error or a cast.
- A custom gate's findings are dropped whole if one of them does not fit `findingSchema` or there are more than 2,000, so the gate must cut each field to 500 characters, give only positive integer lines, and leave the list out past 2,000.
- `findings` "must hold every reason the gate failed" (`GateOutcome` in `gates.ts`): a not-judged result must carry none.
- The list of gate names in `flows.test.ts` is protected only inside a phase that protects tests; it is changed in the tests phase.
- Never switch off a check; `pnpm verify` exits 0 at the end; no dependency is added.
- `site/docs.html` is generated from `packages/viewer/src/docs`; it is regenerated, never edited.

## Unknowns

- Whether `impeccable detect --sarif` writes SARIF 2.1.0 exactly as the gate will read it. It is not installed here and installing it is a person's choice. The gate will be tried against a report made by Semgrep, which is installed, and against hand-written reports; trying impeccable itself needs `npx impeccable`, which downloads a package.
- Whether every shell lilcaddie runs gates in keeps a redirected report (`> file`) whole on Windows. The try with Semgrep's own `--sarif-output` option does not answer that; a detector that only prints would.
