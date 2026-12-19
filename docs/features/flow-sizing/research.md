# The process fits the change — research

## Question

How do other spec-driven tools give a small change less process than a large
one, and what decides which a change gets?

## Options

No package does this for lilcaddie: a flow is a loop file of its own format.
The options are approaches, read from four tools' own pages.

- **OPT-1** Do it with what the repository has: a short flow as the default, a
  middle flow started by name, and a gate that measures the change's size. No
  new dependency. A person picks the larger flow.
- **OPT-2** Offer named kinds of spec and let the person pick, with the lighter
  kind producing the same documents in one pass and no approval between them
  (Kiro's Quick Spec beside its Feature and Bugfix specs).
- **OPT-3** One front door that advises what to run next, with small changes
  going straight to build and larger work passing through more roles (BMAD's
  fast lane and full-depth path).
- **OPT-4** One light flow for everything, with nothing enforced between steps
  (OpenSpec: propose, apply, archive; any document may be changed at any time).
- **OPT-5** A checklist a person or a rule applies before starting: write a
  spec when at least three of six statements about the change are true
  (Uvik's fit test: files touched, number of criteria, boundaries crossed,
  schema or public interface changed, more than one worker, regulated code).

## Comparison

The package columns do not apply to OPT-1 and OPT-5; stars and licence are of
the tool that shows the approach.

| Option | Weekly downloads | Stars     | Last release | Licence   | Fits our code?                                                                                | Cost of leaving later                |
| ------ | ---------------- | --------- | ------------ | --------- | --------------------------------------------------------------------------------------------- | ------------------------------------ |
| OPT-1  | n/a              | n/a       | n/a          | n/a       | yes: flows, the size gate and `init` exist                                                    | none: a constant and one flow folder |
| OPT-2  | not found        | not found | not found    | not found | partly: the pick by name fits; dropping approvals between steps does not, gates are the point | low                                  |
| OPT-3  | not found        | 57.0k     | not found    | MIT       | partly: its page does not say what decides the path; an adviser would be a model's judgement  | medium: a routing agent to maintain  |
| OPT-4  | not found        | 77.4k     | not found    | MIT       | no: lilcaddie exists to block progress on a failed check                                      | n/a                                  |
| OPT-5  | n/a              | n/a       | n/a          | n/a       | partly: three of its six statements can be measured from the diff, the rest need a person     | low: thresholds in a loop file       |

What the pages show in common: every tool with more than one size lets the
person choose it, and none of the four measures a change that outgrew its
choice. The one benchmark found reports that a spec made no difference to
merge rate on tickets of one or two files (85% with none, 80–85% with one) and
a large one on tickets of six files or more (50% with none, 80% with one),
inside a stated noise band of ten points, on 50 Python tickets with one model,
run by a company that sells the related services.

Not found: weekly downloads for any of the tools, a release date for BMAD or
OpenSpec, Kiro's licence or stars, and how BMAD decides how much planning a
change needs (its page points to another page that was not read).

## Recommendation

OPT-1, taking from OPT-2 the choice by name and from OPT-5 the idea that the
dividing line is a count of things about the change that can be measured. It
is the only option that keeps every blocking check, needs no model's judgement
and adds nothing to maintain beyond one flow. What would change this: evidence
from the record that people pick the wrong size often enough for the measured
stop to be a nuisance, which is the case for building the moving-up this run
leaves out; or a benchmark with a narrower noise band showing a spec helps on
small changes too.

## Sources

- https://kiro.dev/docs/specs/ — the kinds of spec Kiro offers. Read on
  2026-12-18.
- https://kiro.dev/docs/specs/quick-spec/ — Quick Spec writes the three
  documents in one pass with no approval between them. Read on 2026-12-18.
- https://github.com/bmad-code-org/BMAD-METHOD — small changes go straight to
  build, larger work gets more depth; stars and licence. Read on 2026-12-18.
- https://github.com/Fission-AI/OpenSpec — the default steps, the documents of
  a change, nothing enforced between steps; stars and licence. Read on
  2026-12-18.
- https://uvik.net/blog/spec-driven-development-benchmark/ — merge rates by
  ticket size, the noise band, the fit test, the author's employer. Read on
  2026-12-18; the fit test's wording came from a summary of the page, not its
  full text.
