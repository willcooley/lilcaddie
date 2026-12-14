# Outside detector as gate evidence — research

## Question

How should a gate that is copied into a repository as one file read a SARIF 2.1.0 report: with a package, or with what Node already has?

## Options

- **OPT-1** Read the report by hand: `JSON.parse`, then check each shape the gate uses (version, runs, results, rules, locations, suppressions, invocations) and treat anything else as "cannot be read". No dependency.
- **OPT-2** Use the `node-sarif-builder` package.
- **OPT-3** Use the `@types/sarif` package for the report's types, with the reading still written by hand.

## Comparison

| Option | Weekly downloads | Stars     | Last release    | Licence | Fits our code?                                                                                                                                                               | Cost of leaving later      |
| ------ | ---------------- | --------- | --------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| OPT-1  | n/a              | n/a       | n/a             | n/a     | yes: a gate file may import only Node's own modules and `./lib/`, and the part of SARIF a gate needs is small                                                                | none                       |
| OPT-2  | 5,777,094        | 18        | 11 August 2026  | MIT     | no: it builds SARIF logs, it does not read them; and a gate copied into `.lilcaddie/gates/` has no `node_modules` to import it from                                          | low                        |
| OPT-3  | 5,591,289        | not found | 7 November 2023 | MIT     | no: types only, erased at run time, so a report would still be cast to them, which rule D1 forbids; the gates are plain `.mjs` and are not type-checked against a dependency | none: nothing would run it |

What the specification says about the parts the gate must read, so that the hand-written reader is right:

- A result's `level` is one of `none`, `note`, `warning`, `error`. Where a result states none, its rule's `defaultConfiguration.level` gives it, and where that is absent too it is `warning` (sections 3.27.10 and 3.50.3).
- A result's `kind` defaults to `fail`; a result whose `kind` is anything else (`pass`, `open`, `informational`, `notApplicable`, `review`) has level `none` and is not a problem found (section 3.27.9).
- `suppressions`: an absent or empty array means not suppressed. A non-empty array is read by each suppression's `status`: `accepted` (or no status) suppresses, `underReview` and `rejected` do not (sections 3.27.23 and 3.35.3).
- An invocation's `executionSuccessful` is true when the tool succeeded and false when it failed, "because not all programs exit with an exit code of 0 on success and non-0 on failure" (section 3.20.14). This is the report's own statement of "could not scan".
- A location's file is `physicalLocation.artifactLocation.uri`, a relative reference (with a `uriBaseId`) or an absolute `file:` address; its line is `physicalLocation.region.startLine`, counted from 1 (sections 3.4 and 3.30).
- GitHub's code scanning, the most used consumer of SARIF, reads the same properties and likewise takes a result's level over its rule's default.

How others do it: GitHub's code scanning and Semgrep both treat the SARIF file as the record of findings and the exit code as a separate signal; Semgrep exits 0 with findings unless `--error` is given, and another detector exits 2 with findings and 1 when it could not scan. No convention on exit codes is shared between tools, which is why the report, not the code, has to say what was found.

## Recommendation

OPT-1, because the gate must run as a file copied into a repository with no package beside it, the engine drops a custom gate's whole findings list if one item is malformed, so the reader has to check every shape itself anyway, and the two packages found do not read reports: one writes them and one is types only. The owner's rule on dependencies (only widely used, well-supported packages, and asked first) is met by adding none.

What would change this recommendation: a need to read much more of SARIF (code flows, fixes, taxonomies, version 2.2 when it is final), or gates gaining a way to carry dependencies into a repository. Then a maintained reader would be worth asking for.

## Sources

- https://docs.oasis-open.org/sarif/sarif/v2.1.0/os/sarif-v2.1.0-os.html — the SARIF 2.1.0 specification: level, kind, suppressions and their status, executionSuccessful, artifactLocation. Read on 12 December 2026.
- https://api.npmjs.org/downloads/point/last-week/node-sarif-builder and https://registry.npmjs.org/node-sarif-builder — 5,777,094 downloads in the week of 5 to 11 December 2026, version 5.0.0 of 11 August 2026, MIT, depends on `@types/sarif`. Read on 12 December 2026.
- https://github.com/nvuillam/node-sarif-builder — 18 stars, pushed to on 12 December 2026, not archived; a builder of SARIF logs. Read on 12 December 2026.
- https://api.npmjs.org/downloads/point/last-week/@types/sarif and https://registry.npmjs.org/@types/sarif — 5,591,289 downloads in the same week, version 2.1.7 of 7 November 2023, MIT, no dependencies. Read on 12 December 2026.
- https://docs.github.com/en/code-security/reference/code-scanning/sarif-files/sarif-support-for-code-scanning — which SARIF properties GitHub's code scanning reads, and that a result's level overrides its rule's default. Found by search on 12 December 2026; the search summary was read, not the page.
- https://semgrep.dev/docs/semgrep-appsec-platform/json-and-sarif — Semgrep's SARIF fields, with `executionSuccessful` under invocations. Found by search on 12 December 2026; the search summary was read, not the page.
