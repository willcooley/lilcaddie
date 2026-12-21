# Honest verdicts — research

## Question

How should the tests of AC-39 and AC-40 generate at least 1,000 cases for the
loop policy and print the smallest failing one: with code written here, or with
a property-testing package?

Every other part of the feature (the observe check, the residue, the pass
messages, meaning files, the threat-model page, the rebuild comparison of
AC-41 to AC-44) uses what the repository already has and needs no package, so
this is the one question a package could answer.

## Options

- **OPT-1** Write it by hand with what the repository already has: a small seeded generator in the test file that builds `GateDecisionInput` values, a plain model beside it, and a loop of 1,000 cases. No new dependency. Finding the smallest failing case is also written by hand.
- **OPT-2** Use the `fast-check` package as a development dependency of `@lilcaddie/core`, called from ordinary Vitest tests (`fc.assert(fc.property(...))`).
- **OPT-3** Use `fast-check` together with `@fast-check/vitest`, its Vitest wrapper (`test.prop`).

## Comparison

| Option | Weekly downloads               | Stars                   | Last release                                                     | Licence | Fits our code?                                                                                                                                                                                                          | Cost of leaving later                              |
| ------ | ------------------------------ | ----------------------- | ---------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| OPT-1  | n/a                            | n/a                     | n/a                                                              | n/a     | yes: no dependency; but shrinking a failing case to its smallest form (AC-40) is the hard part and would be ours to write and test                                                                                      | none                                               |
| OPT-2  | 67,748,139 (11 to 17 Dec 2026) | 5,453                   | 5.0.1 on 17 Dec 2026; 4.11.1 the same day; 4.11.0 on 21 Nov 2026 | MIT     | yes: plain functions inside Vitest tests, shrinking built in, one runtime dependency (`pure-rand`, MIT, no dependencies of its own), no install script, Node 22.12 or newer for 5.x where the repository asks for 22.18 | low: the tests that use it live in test files only |
| OPT-3  | 830,399 (11 to 17 Dec 2026)    | 5,453 (same repository) | 0.6.2; date not found                                            | MIT     | partly: its peer range names Vitest ^4.1.0 or ^5.0.0, which covers the catalog's ~5.1.1, but it is a second package at version 0.x for a shorter spelling of the same test                                              | low                                                |

Two facts bear on OPT-2 and OPT-3 beyond the table. The repository's
`pnpm-workspace.yaml` sets `minimumReleaseAge: 10080` (seven days): on 19 Dec
2026 neither 5.0.1 nor 4.11.1 is old enough to install, and 5.0.0 becomes old
enough on 23 Dec 2026. The newest version already past the wait is 4.11.0. And
fast-check's own guide to model-based testing warns that a model which copies
the system tests the code against itself: the model must be a simpler statement
of the rules, which holds for any option here.

Not found: the release date of `@fast-check/vitest` 0.6.2; whether fast-check
4.11.0 states a minimum Node version (only the 5.0.1 manifest was read); how
many of the weekly downloads come from other packages depending on it.

## Recommendation

OPT-2, at a version already past the release-age wait (4.11.0 today), because
AC-40 asks for the smallest failing case and shrinking is the part of a
generator that is easy to get wrong by hand, while fast-check is widely used,
released this week, MIT, and adds one small transitive package to tests only.
OPT-3 adds a second package for wording alone. OPT-1 is the fallback if the
owner does not want a dependency: it meets AC-39 and can meet AC-40 only for
the flat input of the policy, by trying each field at its smallest value.

What would change this recommendation: the owner declining a new development
dependency; the release-age wait or trust policy refusing the version chosen;
or the policy's input proving small enough that a hand-written generator of
under about fifty lines can reduce a failing case field by field.

Adding the package is not decided here. It needs a recorded decision and the
owner's agreement.

## Sources

- https://api.npmjs.org/downloads/point/last-week/fast-check — weekly downloads of `fast-check`. Read on 2026-12-19.
- https://api.npmjs.org/downloads/point/last-week/@fast-check/vitest — weekly downloads of `@fast-check/vitest`. Read on 2026-12-19.
- https://registry.npmjs.org/fast-check/latest — exact name, version 5.0.1, licence, repository link, dependency on `pure-rand`, Node engine, no install script. Read on 2026-12-19.
- https://registry.npmjs.org/fast-check — release dates of 4.9.0 to 5.0.1. Read on 2026-12-19.
- https://registry.npmjs.org/@fast-check/vitest/latest — exact name, version 0.6.2, licence, peer range for Vitest, repository link. Read on 2026-12-19.
- https://registry.npmjs.org/pure-rand/latest — licence and that it has no dependencies. Read on 2026-12-19.
- https://api.github.com/repos/dubzzz/fast-check — stars, licence, not archived, last push 18 Dec 2026, 62 open issues. Read on 2026-12-19.
- https://api.github.com/repos/dubzzz/fast-check/releases?per_page=3 — the three latest releases and their dates. Read on 2026-12-19.
- https://fast-check.dev/docs/guides/model-based-testing/ — how commands and a model are used, and the warning against a model that mimics the system. Read on 2026-12-19.
