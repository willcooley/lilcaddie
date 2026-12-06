# Clarifying the specification as a step of the feature flow — research

## Question

Where should the clarifying step live and what should hold it: the specification phase's instructions alone, a check by lilcaddie on what was written down, or a phase of its own?

## Options

- **OPT-1** Put the step in the specification skill and widen the existing `doc-complete` gate with options that look inside one section: every category named, and no question left without an answer. No new dependency.
- **OPT-2** Put the step in the specification skill and add one new hand-written gate, used only by the specification phase, that reads the clarification record: every category named with its word, every question answered, and a statement when nothing was asked. `doc-complete` stays as it is. No new dependency.
- **OPT-3** Do as Spec Kit does: the instructions tell the agent to scan by category, ask up to five questions one at a time and write each answer under a dated "Clarifications" heading, and nothing checks that it happened. No new dependency.
- **OPT-4** Make clarifying a phase of its own between specification and investigation, ended by a person's approval of the specification, as the gated workflow in arXiv 2611.05094 ends each stage. No new dependency.

No option needs a package: the work is text for an agent and a check on a Markdown file, and the repository already has the helpers to read a section of a run's document.

## Comparison

| Option | Weekly downloads | Stars | Last release | Licence | Fits our code?                                                                                                                                                                                                   | Cost of leaving later                                                                          |
| ------ | ---------------- | ----- | ------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| OPT-1  | n/a              | n/a   | n/a          | n/a     | partly: `doc-complete` is shared by every flow, and its options today are about a whole document; two options that only one phase uses make the shared gate harder to read                                       | low: remove two options and their tests                                                        |
| OPT-2  | n/a              | n/a   | n/a          | n/a     | yes: one gate per kind of check is how `shared/gates/` is arranged (`ids-traced`, `units-isolated`, `tasks-done`), and `lib/work.mjs` already reads a section                                                    | low: remove one gate file, its line in the loop and its tests                                  |
| OPT-3  | n/a              | n/a   | n/a          | n/a     | no: the spec asks that the phase be refused without the record (AC-2, AC-4, AC-15), and instructions alone refuse nothing                                                                                        | none                                                                                           |
| OPT-4  | n/a              | n/a   | n/a          | n/a     | partly: it would work, but it adds a phase and an approval to every feature run, changes the phase count the guide and the web page state, and an unattended run would stop at it, which the owner chose against | medium: a phase removed from a loop changes its definition for every project that installed it |

What the pages read today add:

- Spec Kit's clarify instructions scan ten categories, cap the questions at five, ask one at a time with a recommended option, and write each accepted answer as a question-and-answer line under a dated heading before applying it to the section it changes. Nothing in them is checked by a program.
- The study of a gated specification workflow (arXiv 2611.05094) had a reviewer check each artefact against a fixed list of defects for its stage. Subjective acceptance criteria were among the defects it reported most, and the first review of 15 of 20 artefacts found something blocking. It also found repeated re-reviews used about half of the reviewer's tokens, and recommends that checks be run by tooling the model cannot override. It is an observational study of the authors' own nine features, with no control.
- "Markdown Is Not a Firewall" (arXiv 2611.27112, abstract only) found that a rules file behaved as advice across four coding agents, while a gate decided what actually happened.

## Recommendation

OPT-2, because the spec requires a refusal that names what is missing, the evidence read says instructions alone are treated as advice, and a gate of its own keeps the shared `doc-complete` gate simple. The questions and their limit go in the skill, where OPT-3's mechanics are worth copying: one question at a time, a recommended answer, the answer logged with its date. OPT-4 is rejected for the cost it adds to every run and because it stops an unattended run.

What would change this recommendation: a second phase in another flow needing the same in-section checks, which would favour OPT-1's general options; or a measurement with the tune loop showing that agents already write a complete record from instructions alone, which would favour OPT-3.

What could not be found out: any measurement of whether asking three questions or five gives a better specification; and how well a keyword check of a record tracks whether the agent really looked at each category. A gate can check the record is complete, not that the scan behind it was honest.

## Sources

- https://raw.githubusercontent.com/github/spec-kit/main/templates/commands/clarify.md — Spec Kit's clarify instructions: categories, question limit, one at a time, recommended answer, where answers are written. Read on 2026-12-05.
- https://arxiv.org/abs/2611.05094 and https://arxiv.org/html/2611.05094v1 — the gated specification workflow study: stages, reviewer findings, cost of re-review, recommendations. Read on 2026-12-05.
- https://arxiv.org/abs/2611.27112 — "Markdown Is Not a Firewall", abstract only: a rules file acted as advice, a gate decided. Read on 2026-12-05.
