# Clarifying the specification as a step of the feature flow — architecture

## Approach

The clarifying step is text in the specification skill and one check by a gate. The skill tells the agent to check its draft against eight categories, ask at most three questions one at a time, and write a `## Clarifications` section in `spec.md`. A new gate, `spec-clarified`, on the `spec` phase alone, reads that section and refuses when it is missing, when a category has no line, when a question has no answer, or when nothing was asked and the record does not say so. The category list is written once in the flow scripts and reaches the gate through the loop file's gate options, as other gates in `packages/harness/flows/shared/gates/` receive what they check. Nothing in the engine, the store or the ledger changes.

## Components

- `packages/harness/flows/shared/gates/spec-clarified.mjs` — judges the clarification record of a run's specification. New.
- `packages/harness/scripts/flows/lib.cjs` — holds the category list, gives the `spec` phase its second gate, words the `feature-clarify` command. Changed.
- `packages/harness/scripts/flows/feature-specs.cjs` — the `spec` skill's template, steps and rules. Changed.
- `packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md`, `packages/harness/flows/feature/commands/lilcaddie-feature-clarify.md`, `packages/harness/flows/feature/loops/feature.json` — generated from the two scripts. Changed by the generator.
- `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `docs/ARCHITECTURE.md` — what a person reads about the phase, the command and the gate. Changed.

## File placement

- `packages/harness/flows/shared/gates/spec-clarified.mjs` — used by: the feature flow's loop, through the engine's custom gates, in every project that installs a flow. Kind: source, hand-written gate. Role: one check on a run's document. Copies: `packages/harness/flows/shared/gates/ids-traced.mjs`, beside it, in name pattern and in importing only from `./lib/work.mjs`.

## Data flow

1. The agent in the `spec` phase reads `idea.md`, drafts `spec.md`, and checks the draft against the eight categories named in its skill.
2. For a point with a reasonable default it writes the default under "Assumptions". For the rest, up to three, it asks the person one question at a time; with nobody to ask, it takes its recommended answer.
3. It writes `## Clarifications` in `spec.md`: one line per category with the word clear, asked or assumed; one line per question with its answer, date and the criteria changed; or the statement that nothing needed asking.
4. The agent calls `loop_advance`. The engine runs the `spec` phase's gates: `doc-complete` as today, then `spec-clarified`.
5. `spec-clarified` reads `spec.md` through `readDoc`, which resolves the file from the run's `slug` output inside `docs/features/`, where `workFolder` has already refused a slug that cannot name a folder. This is the one place the file enters the gate. The file is the run's own document, at most a few hundred lines; the gate reads it once and loops over the lines of one section and over the categories in its options, eight today.
6. The gate takes `categories` from its options, which come from the loop file. It checks that the option is a list of non-empty text before using it, and answers that a person must fix the loop file when it is not, as `workFolder` does for a bad `area`.
7. The gate answers pass, or a refusal that names each missing thing in words the agent can act on. The engine records the result and advances or sends the agent back.

No step lets two callers write the same stored record, and no caller is authorised here: the gate reads a file and writes nothing.

## Decisions

- **D-1** Use OPT-2: the step in the skill, held by a gate of its own. Why: the spec requires a refusal that names what is missing, and the shared `doc-complete` gate stays about whole documents. Reversible: yes, one gate file and one line of the loop.
- **D-2** Write the category list once, in `lib.cjs`, and pass it to the gate as an option in the loop file. Why: one source for the skill's text, the command's text and the gate; the gate file is copied into projects and cannot import the scripts. Reversible: yes.
- **D-3** The record is a `## Clarifications` section of `spec.md`, with a line `- <category>: clear|asked|assumed` for each category, a line beginning `- Q` for each question carrying `→ Answer:`, and the sentence "Nothing needed asking." when there is no question. Why: a section of the file every later phase already reads, in a form a line-by-line check can judge and a person can read. Reversible: yes, while no other tool reads the format.
- **D-4** The gate does not try to tell an unattended run from one with a person. It counts an answer marked "not confirmed by a person" as an answer in any run. Why: the investigation found nothing in a gate's context that says who is present; the driver's prompt is what knows, and the skill follows it. Reversible: yes.
- **D-5** The `[NEEDS CLARIFICATION]` marker and `doc-complete`'s refusal of it stay. Why: the clarify command and existing specifications use it, and removing it is not asked for. Reversible: yes.

## Alternatives rejected

- OPT-1, widen `doc-complete` with in-section options: rejected because two options only one phase uses would make the gate every flow shares harder to read, and nothing else needs them yet.
- OPT-3, instructions alone as Spec Kit does: rejected because AC-2, AC-4 and AC-15 require a refusal, and instructions refuse nothing.
- OPT-4, a phase of its own ended by approval: rejected because it adds a phase and an approval to every feature run, and it would stop an unattended run, which the owner chose against.
