# A code review asks first whether the change does what was asked — research

## Question

How should a review be split so that whether the change meets each criterion is settled first, and code quality is judged only after it: two sections of one review held by a gate, two review phases, or instructions alone?

## Options

- **OPT-1** Write it by hand with what the repository already has: one review phase whose document has a "Spec compliance" section (each criterion `met` or `not met`) before a "Code quality" section, held by a new gate file that judges the first section against the run's criteria. No new dependency.
- **OPT-2** Two review phases, as Superpowers does with two reviewers: a spec compliance phase, then a code quality phase, each with its own document and verdict.
- **OPT-3** Instructions alone: reorder the review skill into two stages and tell the reviewer to stop after the first when a criterion fails, with no gate.

## Comparison

| Option | Weekly downloads | Stars | Last release | Licence | Fits our code?                                                                                                                                                                                    | Cost of leaving later                                                    |
| ------ | ---------------- | ----- | ------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| OPT-1  | n/a              | n/a   | n/a          | n/a     | yes: a gate beside `criteria-verifiable`, options from the trace gates the flows already have; the review phase, its route and its counts stay as they are                                        | low: one gate file, one gate line in `reviewLoop`, two template sections |
| OPT-2  | n/a              | n/a   | n/a          | n/a     | partly: adds a phase to four flows; `reworkRoute` finds the review by its verdict output, and every count, handoff and test that names the review phase changes; the same session still does both | high: a phase in four loops, its skill and route                         |
| OPT-3  | n/a              | n/a   | n/a          | n/a     | yes: skill text only                                                                                                                                                                              | none                                                                     |

No package does this. A gate here is a file copied into a person's project that imports nothing but its own `lib/`, so a package could not be used from it. The question is one of process: the order of a review and what the gate holds it to.

What others do:

- Superpowers' "subagent-driven-development" skill follows each task with two reviews in order: a spec compliance reviewer, then a code quality reviewer, each with its own prompt file. Code quality review does not start while spec compliance has open issues, and a failed stage is fixed and reviewed again. Its own framing: the first checks that the right thing was built, the second that it was built right. Read from mirrors of the skill, not from the upstream repository.
- Vendor guides to code review put requirements first. ClickUp's checklist makes feature requirements its first stage, before readability, style and tests. Qase and Pluralsight say to stop and send the code back when it does not do what was specified, before going on with the review. These are conventions from blogs, not a standard.

Not found out: whether two reviews in order catch more than one review with the same items in that order. Nothing found measures it. Superpowers' gain may come mostly from its fresh reviewer per stage, which is the separate work on the reviewer's instructions.

## Recommendation

OPT-1, because it gives the order a record a gate can hold (every criterion named, each with an answer, none unmet, code quality not skipped once all are met) without adding a phase to four flows; because OPT-2 costs a phase, a route and many counts and still has the same session doing both stages; and because OPT-3 leaves nothing that refuses a review that skipped a criterion, which the specification requires.

What would change this recommendation: if the reviewer becomes a fresh session per stage (the reviewer-instructions work), two phases (OPT-2) could earn their cost, each handing its own instructions to its own reviewer. Moving from OPT-1 to OPT-2 then means splitting one document in two.

## Sources

- https://www.mintlify.com/obra/superpowers/skills/subagent-driven-development — two-stage review, spec compliance first, code quality only after; separate reviewer prompts. Read on 2026-12-05.
- https://skills.sh/obra/superpowers/subagent-driven-development — the same skill, listed from obra/superpowers. Read on 2026-12-05.
- https://cdn.jsdelivr.net/npm/superpowers-dev@1.0.1/skills/subagent-driven-development/SKILL.md — a published copy of the skill. Read on 2026-12-05.
- https://clickup.com/blog/code-review-checklist/ — feature requirements as the first stage of a review checklist. Read on 2026-12-05.
- https://qase.io/blog/code-review-checklist/ — code that does not behave as specified goes back before the review proceeds. Read on 2026-12-05.
- https://pluralsight.com/blog/platform/code-review-best-practices — postpone the review when the requirements are not met. Read on 2026-12-05.
