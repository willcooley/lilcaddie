# Clarifying the specification as a step of the feature flow — investigation

## How it works today

The flows are generated, not written by hand. `packages/harness/scripts/flows/generate.cjs` (`main`) loads `lib.cjs` and the other flow scripts, which write every file under `packages/harness/flows/` except `shared/gates`, the one folder its `HAND_WRITTEN` list names. `pnpm --filter @lilcaddie/harness flows:check` runs the same script with `--check` and fails when a committed file differs from what the scripts produce.

The specification phase has three parts.

- **The skill.** `packages/harness/scripts/flows/feature-specs.cjs` calls `skill('spec', …)` with the phase's `read`, `write`, `template`, `steps`, `must`, `mustNot`, `stop`, `done` and `handoff`. `renderSkill` in `lib.cjs` turns that into `flows/feature/skills/lilcaddie-feature-spec/SKILL.md`, adding the same opening and the four `ALWAYS_NOT` lines to every skill. The template has the headings Summary, Acceptance criteria, Non-goals, Assumptions and Open questions. Step 5 sends an open point to "When you do not know" in the handoff: take a reasonable default and write it under Assumptions, or mark `[NEEDS CLARIFICATION: …]`, ask with two or three options and wait. At most three markers are allowed. Nothing in the skill has the agent look for unclear points by category, and nothing has it write down what was asked.
- **The gate.** The `spec` phase in the `emit` call of `lib.cjs` has one gate, `g.doc('spec', ['Summary', 'Acceptance criteria', 'Non-goals', 'Open questions'], {ids: 'AC', forbid: ['NEEDS CLARIFICATION']})`, and one output, `has_ui`. `gatesFor` makes that a `custom` gate named `doc-complete`. `packages/harness/flows/shared/gates/doc-complete.mjs` checks that each named section exists and is not empty (`sectionBody` in `lib/work.mjs`), that at least one `AC-` id is present (`idsIn`), and that the text `NEEDS CLARIFICATION` is absent. It also has options `diagrams`, `links`, `mentions`, `minIds` and `onlyIf`. It has no option that looks inside a section for a list of words or for a question without an answer.
- **The command.** The same `emit` call lists a second command, `feature-clarify`, whose text is written inline in `lib.cjs`. It reads `idea.md` and `spec.md`, looks for four kinds of problem, asks the three that matter most with answers labelled A, B, C and a recommendation, waits, and writes each answer into `spec.md` as criteria. It records no question and no answer. No phase, skill or gate refers to it: the only other places that name it are `packages/harness/src/flows.test.ts` (the list of installed commands), `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts` and `site/docs.html`.

An unattended run is told so by its prompt, not by the skill. `DRIVE_PROMPT` in `packages/harness/src/driver.ts` says nobody is there to answer, to ask no questions, and to record each choice with `lilcaddie decide`. The spec skill's "STOP and ask" section says the opposite for the same situation, and says nothing about a run with no person.

A run records the hash of its loop when it starts and refuses to continue if the definition changes under it (`packages/core/src/loop/README.md`).

This repository's own installed copy is older than the source: `.lilcaddie/gates/doc-complete.mjs` lacks the `diagrams` check that `packages/harness/flows/shared/gates/doc-complete.mjs` has.

## Relevant code

- `packages/harness/scripts/flows/feature-specs.cjs` — `skill('spec', …)`: the spec skill's steps, template, rules and "done when" lines. The clarifying step is written here.
- `packages/harness/scripts/flows/lib.cjs` — the `spec` phase's `instructions` and gate, the inline `feature-clarify` command, `renderSkill`, `gatesFor`.
- `packages/harness/scripts/flows/practices.cjs` — `SPEC_MUST`: rules the spec skill shares with nothing else today.
- `packages/harness/flows/shared/gates/doc-complete.mjs` — the gate the spec phase uses; hand-written.
- `packages/harness/flows/shared/gates/lib/work.mjs` — `sectionBody`, `hasWord`, `idsIn`, `withoutCode`, `readDoc`, `notApplicable`: what a gate that reads a section of a run's document would call.
- `packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md`, `packages/harness/flows/feature/commands/lilcaddie-feature-clarify.md`, `packages/harness/flows/feature/loops/feature.json` — generated; changed only by running `flows:generate`.
- `packages/harness/src/driver.ts` — `DRIVE_PROMPT`: what an unattended agent is told.
- `packages/harness/src/flows.test.ts` — "a spec with an unanswered question, or no numbered criteria, does not pass": how the spec gate is tested today, through a real run in a temporary project.
- `packages/harness/src/gates_still_catch.test.ts` — tests that `doc-complete` still refuses what it should.
- `packages/harness/src/flows_generated.test.ts` — holds the committed flows to the scripts.
- `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts` — where the clarify command is described to a person. `site/docs.html` is written from the viewer's docs and is not edited by hand.

## Constraints

- (a) Source is grouped by role inside each package: `packages/harness/scripts/flows/feature-specs.cjs`, `packages/harness/flows/shared/gates/doc-complete.mjs`.
- (b) A test sits beside the code of its package in `src/`, named for what it covers: `packages/harness/src/flows.test.ts`, `packages/harness/src/gates_still_catch.test.ts`.
- (c) Files are lower case; gates use hyphens and `.mjs` (`doc-complete.mjs`, `ids-traced.mjs`), TypeScript uses underscores (`flows_generated.test.ts`, `gate_pr_ready.test.ts`).
- (d) Code shared by gates lives in `packages/harness/flows/shared/gates/lib/` (`work.mjs`, `answers.mjs`); code shared by flow scripts in `packages/harness/scripts/flows/lib.cjs` and `practices.cjs`.
- (e) Apps import packages and packages never import apps; `core` imports `shared` and never the reverse (`AGENTS.md`). A gate file imports only from `./lib/` and Node.
- Generated files are never edited by hand; `flows:check` and `flows_generated.test.ts` refuse it.
- A gate file is plain JavaScript run by the engine with `(context, gate)`, and answers `{pass, message}` where the message tells the agent what to fix.
- `AGENTS.md`: `pnpm verify` exits 0 before the work is called done; no check is switched off; no dependency is added without the owner.
- The repository's own `.lilcaddie/` is not changed by an agent; a person updates it.

## Unknowns

- Whether this repository's installed `feature` loop matches the source loop apart from the gate file. Only `doc-complete.mjs` was compared. It would take a diff of `.lilcaddie/loops/feature.json` against `packages/harness/flows/feature/loops/feature.json`.
- How a gate could tell an unattended run from one with a person. No value for it was found in what `doc-complete.mjs` reads from `context`; the driver's prompt is the only place found that knows. It would take reading the engine's gate context in `packages/core/src/project/custom_gates.ts`, which was not opened.
- Whether a run started before the change, and still in a later phase, is affected when a person updates the installed flow. The loop README says a run refuses to continue when its definition changes; the code that does so was not opened.
- Whether the tune loop's frozen cases include a feature run's spec phase, which would let the new wording be measured. Not looked at.
