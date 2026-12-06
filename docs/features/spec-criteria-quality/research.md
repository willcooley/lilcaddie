# A specification is held to the quality of its acceptance criteria — research

## Question

What should decide that an acceptance criterion is a matter of taste, an
unproven claim or uncheckable: lists and a form written here, a prose-linting
package, or a checklist an agent answers?

## Options

- **OPT-1** Write it by hand with what the repository already has: word lists and a required verification line, read by a gate. No new dependency.
- **OPT-2** Use the `write-good` package, whose `weasel` check flags vague words in English prose.
- **OPT-3** Use the `retext-intensify` package, a retext plugin that flags weasel words, hedges and fillers.
- **OPT-4** Do as Spec Kit does: have the agent write and answer a checklist about the requirements ("is this vague term quantified?"), with no mechanical check.

## Comparison

| Option | Weekly downloads | Stars   | Last release | Licence | Fits our code?                                                                                                         | Cost of leaving later         |
| ------ | ---------------- | ------- | ------------ | ------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| OPT-1  | n/a              | n/a     | n/a          | n/a     | yes: a gate file beside the others, importing only its own `lib/`                                                      | none: one gate, one loop line |
| OPT-2  | 97,935           | 5,111   | 2021-02-16   | MIT     | no: a gate is copied into a project and cannot import a package; its lists are about prose style, not requirements     | low                           |
| OPT-3  | 4,075            | 20      | 2023-09-08   | MIT     | no: same, and it needs the retext parser too; ESM-only                                                                 | low                           |
| OPT-4  | n/a              | 153,987 | not found    | MIT     | partly: it is skill text, which the flows have; but nothing refuses a weak criterion, which the specification requires | none                          |

Neither package is actively maintained: `write-good` last released in 2021
(its repository was last pushed in March 2025), `retext-intensify` in 2023.
Neither is widely used by this project's bar. Their word lists target hedging
in prose ("many", "various", "very", "some"), which is a different list from
the one requirements guidance uses.

What the guidance on requirements says, which any option would draw on:

- Summaries of INCOSE's Guide to Writing Requirements give its rule R7 as
  avoiding vague terms ("some", "several", "about", "approximate"), with
  further rules against escape clauses and open-ended time words. The guide
  itself is sold, and was not read; the list comes from a vendor's
  reproduction.
- OpenUP's guideline on requirement pitfalls names "user-friendly",
  "versatile" and "flexible" as vague, and generalisations such as "usually"
  and "normally" as danger signs.
- Community copies of Spec Kit's checklist skill call the checklist "unit
  tests for English" and ask whether success criteria are measurable; one
  validation list flags "fast", "scalable", "secure", "intuitive" and
  "robust" where no measure is given. The upstream template was not found in
  the search, so the wording is from mirrors.
- Microsoft's training on Spec Kit advises writing criteria as observable
  facts with a concrete target in place of "responsive".

Not found out: the exact text of INCOSE R7 from the guide itself; Spec Kit's
own release date; how often any of these lists flags a sound criterion.
Nothing found measures a word list's false refusals on agent-written
specifications.

## Recommendation

OPT-1, because a gate here is a file copied into a person's project that can
import nothing but its own `lib/`, so no package can be used from it; because
both packages are unmaintained and aim at prose style; and because the
specification requires a refusal, which a checklist alone (OPT-4) does not
give. The lists should start from the words the requirements guidance names
(the Spec Kit and OpenUP ones above), which largely match the lists assumed
in the specification. OPT-4's wording is still worth borrowing for the skill
text: it tells the agent what to do instead, which a refusal should too.

What would change this recommendation: evidence that the word lists refuse
sound criteria often enough to cost attempts, which the tune loop could
measure; or a decision to let gates call a model.

## Sources

- https://www.npmjs.com/package/write-good — the package and its `weasel` check; version 1.0.8, MIT. Downloads, release date and licence read from the npm registry and download API on 2026-12-05.
- https://github.com/btford/write-good — 5,111 stars, last pushed 2025-03-10, 25 open issues. Read from the GitHub API on 2026-12-05.
- https://www.npmjs.com/package/retext-intensify — version 7.0.0, released 2023-09-08, MIT, 4,075 weekly downloads. Read on 2026-12-05.
- https://github.com/retextjs/retext-intensify — 20 stars, last pushed 2023-09-08; flags weasels, hedges and fillers. Read on 2026-12-05.
- https://github.com/github/spec-kit — 153,987 stars, last pushed 2026-12-04, MIT. Read from the GitHub API on 2026-12-05.
- https://tessl.io/registry/tessl-labs/spec-kit/0.6.4/files/skills/speckit-04-checklist/SKILL.md — a mirror of Spec Kit's checklist skill: "unit tests for English", measurable criteria. From search results on 2026-12-05.
- https://openkash.github.io/ai-agent-dev-workflow/skills/spec/references/validation-checklist.html — the list of vague adjectives to flag. From search results on 2026-12-05.
- https://learn.microsoft.com/en-us/training/modules/spec-driven-development-github-spec-kit-enterprise-developers/5-write-effective-spec-file — criteria as observable facts. From search results on 2026-12-05.
- https://www.altium.com/documentation/altium-365/requirements-portal/valiassistant/quality-assessment?version=22 — a vendor's reproduction of INCOSE rule R7. From search results on 2026-12-05.
- https://profs.etsmtl.ca/cfuhrman/openupbasic/publish/openup_basic/guidances/guidelines/requirement_pitfalls,_1AOsMO0JEdqHTdbLTmC5IQ.html — OpenUP's requirement pitfalls. From search results on 2026-12-05.
