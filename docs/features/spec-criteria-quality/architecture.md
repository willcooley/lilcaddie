# A specification is held to the quality of its acceptance criteria — architecture

## Approach

One new shared gate, `criteria-verifiable`, is added to the feature loop's
`spec` phase beside `doc-complete`. It reads the "Acceptance criteria"
section of spec.md, splits it into criteria, and holds each to rules decided
by word lists and by the form of its `Verified by` line. The lists are
written once in the flow scripts, shown to the agent in the spec skill, and
handed to the gate as its options in the generated loop file, since a gate is
copied into a project and can import nothing but its own `lib/`. Nothing in
the engine changes: a custom gate is a file the loop names.

## Components

- `packages/harness/flows/shared/gates/criteria-verifiable.mjs` — the gate: judges each criterion of a specification. New.
- `packages/harness/src/gate_criteria_verifiable.test.ts` — the gate's tests: each refusal and the pass. New.
- `packages/harness/fixtures/false-blocks/criteria-verifiable--quoted-word.json` — a sound criterion that quotes a listed word, which must pass. New.
- `packages/harness/fixtures/false-blocks/criteria-verifiable--word-inside-a-word.json` — a sound criterion with a listed word inside a longer word, which must pass. New.
- `packages/harness/scripts/flows/feature-specs.cjs` — the three lists and the kinds as constants; the spec skill's template, rules and "Done when". Changed.
- `packages/harness/scripts/flows/lib.cjs` — `gatesFor` gains `criteria`; the feature loop's `spec` phase names the gate. Changed.
- `packages/harness/flows/feature/loops/feature.json`, `packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md` — generated from the two scripts. Changed, by the generator only.
- `packages/harness/src/flows.test.ts`, `packages/harness/src/flows_trace.test.ts` — the driven specification gains its verification lines; the trace holds the skill to the gate's lists. Changed.
- `docs/ARCHITECTURE.md` — the table of shared gates gains a row. Changed.

## File placement

- `packages/harness/flows/shared/gates/criteria-verifiable.mjs` — used by: the flows, as a shared gate. Kind: source, hand-written. Role: a custom gate. Copies: `packages/harness/flows/shared/gates/doc-complete.mjs`, beside it.
- `packages/harness/src/gate_criteria_verifiable.test.ts` — used by: the harness package's test run. Kind: test. Role: the tests of one gate. Copies: `packages/harness/src/gate_pr_ready.test.ts`, beside it, with the `judge` shape of `packages/harness/src/gates_still_catch.test.ts`.
- `packages/harness/fixtures/false-blocks/criteria-verifiable--quoted-word.json` — used by: `packages/harness/src/false_blocks.test.ts`. Kind: test data. Role: a case of correct work a gate must not block. Copies: `packages/harness/fixtures/false-blocks/ids-traced--ids-in-italics.json`, beside it.
- `packages/harness/fixtures/false-blocks/criteria-verifiable--word-inside-a-word.json` — used by: `packages/harness/src/false_blocks.test.ts`. Kind: test data. Role: the same. Copies: `packages/harness/fixtures/false-blocks/ids-traced--ids-next-to-punctuation.json`, beside it.

## Data flow

1. A feature run's `spec` phase is judged. The engine calls each gate the phase names; for this one, the default export of `criteria-verifiable.mjs` with the run's context and the gate's entry from the loop file.
2. The gate calls `notApplicable`, then `readDoc(context, gate, 'spec')`. The file comes from outside the process: `readDoc` is the one place that finds and reads it, and a missing file is a refusal that says to write it. No caller is refused: the gate reads a file of the person's own repository and changes nothing.
3. It takes the "Acceptance criteria" section with `sectionBody` over `withoutCode`. A missing section is left to `doc-complete`, and this gate passes with nothing to judge.
4. It walks the section's lines once. A list line that opens with an `AC-<number>` id starts a criterion; lines after it belong to it until the next one; the first of them that opens with `Verified by` is its verification, read as a kind and what follows the colon. The options arrive from the loop file, which a person may have edited: the gate reads `kinds`, `taste`, `claims` and `empty` as lists of strings and `max` as a number, and treats anything else as an empty list or as 200.
5. The specification's size is the agent's to choose. If it holds more than `max` criteria (200), the gate refuses at once, naming the limit, and judges none; otherwise the work is one pass over at most 200 criteria against lists of a few dozen words.
6. For each criterion it removes text inside double quotation marks and code marks, lowers the case, and calls `hasWord` for each word of `taste` and of `claims`. It checks the verification: present, a known kind, something after the kind, more than a phrase from `empty`. A `claims` word with a verification by hand is a problem.
7. Every problem is collected. With none, it returns `pass: true` and the number of criteria judged. With any, it returns `pass: false`, one message that names each criterion with what to change, and the problems as evidence. Nothing is stored by the gate; the engine records the outcome as it does for every gate.

## Decisions

- **D-1** Use OPT-1: word lists and a required verification line, written by hand, with no dependency. Why: a gate can import only its own `lib/`, the packages are unmaintained and about prose style, and the specification requires a refusal. Reversible: yes.
- **D-2** A new gate, not new options on `doc-complete`. Why: `doc-complete` holds whole documents of every flow to their headings; judging what one section says is a second job that changes for different reasons. Reversible: yes, one file and one loop entry.
- **D-3** The lists are written once in `feature-specs.cjs` and reach the gate as options in the loop file. Why: the skill and the gate must show and use the same words, and the gate cannot import the scripts; `lib.cjs` requires `feature-specs.cjs`, never the reverse. A team can also change a list in its own loop file. Reversible: yes.
- **D-4** The gate is named `criteria-verifiable`. Why: the shared gates are named for what is true when they pass (`doc-complete`, `ids-traced`, `tasks-done`). The plan's working name is changed to it. Reversible: yes, until a project installs it.
- **D-5** Only double quotation marks, straight or curly, and code marks exempt a word. Why: a single quotation mark is also an apostrophe, and treating it as a quote would hide the words between two possessives. Reversible: yes.
- **D-6** The gate's tests go in a file of their own. Why: `gates_still_catch.test.ts` is about refusals that survived a loosening of other gates; a gate with a dozen rules has its own file, as the three pull-request gates do. Reversible: yes.

## Alternatives rejected

- OPT-2, the `write-good` package: rejected because a gate copied into a project cannot import a package, its last release was in 2021, and its list is of hedging words in prose, not of what makes a requirement unjudgeable.
- OPT-3, the `retext-intensify` package: rejected for the same reason, and because it brings the retext parser with it and is little used.
- OPT-4, a checklist the agent answers, as Spec Kit does: rejected as the mechanism because nothing refuses a weak criterion; its advice to replace a vague word with a measure is kept in the wording of the refusals and the skill.
