# Fuller proof on the page of a run — research

## Question

How should the page show a short list of dated acts, and a check that may fail without failing its phase?

## Options

- **OPT-1** An ordered list made with the kit the page has. No new dependency.
- **OPT-2** A timeline from the package `react-chrono`.

## Comparison

| Option | Weekly downloads | Stars | Last release | Licence | Fits our code?                                                       | Cost of leaving later |
| ------ | ---------------- | ----- | ------------ | ------- | -------------------------------------------------------------------- | --------------------- |
| OPT-1  | n/a              | n/a   | n/a          | n/a     | yes: the phases of the same page are such a list                     | none                  |
| OPT-2  | 14,748           | 4,200 | 2025-12-16   | MIT     | partly: a look of its own beside the kit, and four packages it needs | low: one component    |

Downloads are of 2026-12-22 to 2026-12-28.

`react-vertical-timeline-component` (61,854 downloads a week, last release 2026-02-08) was dropped: its registry entry names neither a repository nor a licence.

## Recommendation

OPT-1. A run has a handful of acts, and an ordered list with a time in each entry is what a screen reader reads best. A package would bring its own look, scrolling and controls for that.

For the check that may fail, GitLab is the closest precedent. A job that is allowed to fail and does is marked with a warning, and its pipeline still counts as passed. That is the rule lilcaddie itself follows, so the page should follow it: the failed advice is marked, in words and in the caution tone, and the phase passes.

What would change this recommendation: a need to zoom, filter or compare many runs on one time line.

Not found out: how GitHub words the same thing; the page of its documentation that was tried did not open.

## Sources

- https://registry.npmjs.org/react-chrono — version 3.3.3, its date, licence, repository, what it needs. Read on 2026-12-29.
- https://api.npmjs.org/downloads/point/last-week/react-chrono — downloads. Read on 2026-12-29.
- https://api.github.com/repos/prabhuignoto/react-chrono — stars, not archived. Read on 2026-12-29.
- https://registry.npmjs.org/react-vertical-timeline-component — version 4.0.0, its date, no licence or repository named. Read on 2026-12-29.
- https://api.npmjs.org/downloads/point/last-week/react-vertical-timeline-component — downloads. Read on 2026-12-29.
- https://gitlab.com/gitlab-org/gitlab/-/raw/master/doc/ci/yaml/_index.md — how a job that is allowed to fail is shown, and that its pipeline is successful. Read on 2026-12-29.
