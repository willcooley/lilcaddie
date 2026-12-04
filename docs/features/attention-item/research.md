# One attention item when a run stops for a person — research

## Question

When an agent's work stops for a person, what should the person be shown,
and in what form should their answer go back?

## Options

None is a package; each is a shape for the question and the answer.

- **OPT-1** Enrich what exists: show a held decision with its reason and options, and let the approval carry a choice. No new dependency, no new kind of record.
- **OPT-2** A new record, the attention item, of its own: any stop writes one with a form (approval, choice, free text), and an answer is its own event. No new dependency. This is Archon's shape: its README says a run that reaches a decision it cannot make "pauses as one attention item: what it is, why it matters, a recommendation and the choices", that the workflow's `wait` node names a `form`, and that the answer "is written into the issue as the new scope".
- **OPT-3** Free text only: a person replies in words and the agent reads the reply. No new dependency. This is how a chat already works, and what a person does today after approving.

## Comparison

| Option               | Weekly downloads | Stars                    | Last release                           | Licence | Fits our code?                                                                                                                                                              | Cost of leaving later                                 |
| -------------------- | ---------------- | ------------------------ | -------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| OPT-1                | n/a              | n/a                      | n/a                                    | n/a     | yes: a decision already holds the question, the reason, the recommendation and the options, and an approval is already a signed event with a payload                        | low: one field in a payload, more lines in a catch-up |
| OPT-2 (as in Archon) | n/a: an approach | 24,055 (coleam00/Archon) | not found: releases were not looked up | MIT     | partly: it would stand beside decisions and approvals, which already are the things a person answers here; a second record of the same fact, with its own table and signing | high: a new table and event kinds                     |
| OPT-3                | n/a              | n/a                      | n/a                                    | n/a     | partly: nothing structured for a phone, and no record ties the words to the decision they answer                                                                            | low                                                   |

What the source adds beyond the shape: Archon's item carries a
recommendation as well as choices, so that the usual answer is one tap; and
its answer changes the scope of the work, it is not a comment beside it.
lilcaddie's decision already has the recommendation, and an approved
decision already becomes what later sessions are told.

OpenAI's Symphony specification takes the opposite position for
unattended runs, and says why: a request for approval or for input "MUST
NOT leave a run stalled indefinitely", and an implementation may satisfy
it, surface it to an operator, resolve it itself or fail the run, by a
policy it documents; its high-trust example treats a turn that needs input
as a hard failure. That is an argument for making the one item a person does
get quick to answer, since the alternative on offer is not to ask.

## Recommendation

OPT-1, taking from OPT-2 the four parts of an item (what, why, the
recommendation, the choices) and the rule that the answer becomes what the
agent works from.

What would change this recommendation: stops that are not decisions needing
structured answers of their own, such as a form with several fields; then a
record of its own earns its table.

Not found out: how Archon stores an attention item and its answer; only its
README was read. No other tool's handling was read today.

## Sources

- https://github.com/coleam00/Archon (README) — the attention item and its four parts, the `wait` node with a `form`, the answer written back as scope. Read on 2026-12-03.
- https://github.com/coleam00/Archon — 24,055 stars, MIT (GitHub API). Read on 2026-12-03.
- https://github.com/openai/symphony/blob/main/SPEC.md — §10.5, approval, tool calls and user-input policy: a request for input must not stall a run indefinitely. Read on 2026-12-03.
