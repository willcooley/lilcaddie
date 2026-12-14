# Finding waivers — research

## Question

Where should a waiver live so that it is a record with a reason and an author, is honoured by lilcaddie's gates, and is noticed when it no longer matches anything: in lilcaddie's own ledger, in a suppression file of the kind linters and scanners keep in the repository, or in a baseline made by an outside tool?

## Options

- **OPT-1** Keep waivers in lilcaddie's own store, as a ledger event plus a row, and have the engine set covered findings aside when it judges a gate. No new dependency.
- **OPT-2** Keep them in a suppression file in the repository, the way ESLint's bulk suppressions (`eslint-suppressions.json`) and Trivy's `.trivyignore.yaml` do, read by the gates.
- **OPT-3** Compare each scan with a stored baseline using Microsoft's SARIF Multitool (`@microsoft/sarif-multitool`, `match-results-forward`), and fail only on results that are new.

How others do it. ESLint's bulk suppressions write a file of violations set aside per file and rule, and ESLint exits non-zero when a suppression no longer matches anything, telling the user to run `--prune-suppressions`; this is the "stale waiver" report. Trivy's `.trivyignore.yaml` gives each ignored finding an id, optional `paths`, a `statement` (the reason) and an optional `expired_at` date. The SARIF 2.1.0 format has a `suppression` object on a result with a kind (`inSource` or `external`), a status and a `justification`. None of the three records who decided, and none tells a person's suppression from an agent's: in each, whoever can write the file can suppress anything.

## Comparison

| Option | Weekly downloads                      | Stars                       | Last release | Licence        | Fits our code?                                                                                                                                                                                                               | Cost of leaving later                           |
| ------ | ------------------------------------- | --------------------------- | ------------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| OPT-1  | n/a                                   | n/a                         | n/a          | n/a            | yes: the store already keeps records with an event and a row (would-be refusals), tells a person's command from an agent's, and judges gates in one place where findings can be set aside                                    | none: the records stay readable in the ledger   |
| OPT-2  | n/a (a file format, not a package)    | n/a                         | n/a          | n/a            | partly: a file is easy to read and review in a pull request, but an agent can edit a file, so "wider scopes take a person's command" would rest on the pre-tool guard alone, and who decided would be whatever the file says | low: delete the file and its reader             |
| OPT-3  | 17,148 (`@microsoft/sarif-multitool`) | 230 (`microsoft/sarif-sdk`) | 2026-12-08   | MIT (npm page) | no: it needs every gate to produce SARIF, which none does today; it is a .NET tool wrapped for npm; and a baseline says "this was here before", not "a person judged this acceptable, for this reason"                       | medium: gates would be built around SARIF files |

For scale, the packages whose approach OPT-2 copies: `eslint` had 224,063,013 downloads in the week to 2026-12-11, 27,715 stars, version 10.17.0 published 2026-12-11, MIT; `aquasecurity/trivy` has 40,174 stars, last pushed 2026-12-11, Apache-2.0. Both are widely used and maintained. `@microsoft/sarif-multitool` is maintained (released this month) but little used.

Not found: any tool that separates what an automated agent may suppress from what a person may; and any measurement of how often suppressions go stale in practice.

## Recommendation

OPT-1, taking two things from the others: ESLint's report of suppressions that no longer match anything, and Trivy's reason kept beside each ignored finding. The ledger is the only one of the three places an agent cannot write to except through a tool that checks what it may do, and it already records who acted. What would change this recommendation: a wish to review waivers in pull requests like code, which a file gives and a database does not; the list command could then also write a file, without the file being the source.

## Sources

- https://eslint.org/docs/latest/use/suppressions — bulk suppressions, `eslint-suppressions.json`, the error on unused suppressions and `--prune-suppressions`. Read on 2026-12-12.
- https://trivy.dev/latest/docs/configuration/filtering/ — `.trivyignore.yaml` with `paths`, `statement` and `expired_at`. Read on 2026-12-12.
- https://docs.oasis-open.org/sarif/sarif/v2.1.0/os/sarif-v2.1.0-os.html — the `suppression` object, its kinds and `justification`. Read on 2026-12-12.
- https://raw.githubusercontent.com/microsoft/sarif-sdk/main/docs/multitool-usage.md — `match-results-forward` with a previous baseline. Read on 2026-12-12.
- https://api.npmjs.org/downloads/point/last-week/eslint — weekly downloads, 2026-12-05 to 2026-12-11. Read on 2026-12-12.
- https://registry.npmjs.org/eslint — version 10.17.0, published 2026-12-11, MIT, repository link. Read on 2026-12-12.
- https://github.com/eslint/eslint — stars, last push 2026-12-12. Read on 2026-12-12.
- https://api.npmjs.org/downloads/point/last-week/@microsoft/sarif-multitool — weekly downloads. Read on 2026-12-12.
- https://registry.npmjs.org/@microsoft/sarif-multitool — version 5.10.0, published 2026-12-08, MIT, repository `microsoft/sarif-sdk`. Read on 2026-12-12.
- https://github.com/microsoft/sarif-sdk — stars, last push 2026-12-07; GitHub does not name its licence. Read on 2026-12-12.
- https://github.com/aquasecurity/trivy — stars, last push 2026-12-11, Apache-2.0. Read on 2026-12-12.
