# {{outputs.slug}} — testing report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Defects found in the application:** {{outputs.defects_found}}

**Summary:** {{outputs.summary}}

What the suite is now worth, each defect and what is not done are in
`verification.md`, beside this report. The counts before are in `survey.md`,
the flaky tests and their causes in `flaky.md` and `stabilized.md`, the
reshaping in `structure.md`, the scenarios and the defects they found in
`scenarios.md`, and the probes in `review.md` and `strengthened.md`.

## Phases

{{#each phases}}- [{{state}}] {{title}}
{{#each gates}} - {{gate}}: {{pass | passfail}}{{#unless enforced}} · not enforced{{/unless}} · basis: {{basisShown}} — {{message}}
{{/each}}{{/each}}

## Exceptions

{{#if exceptions.none}}None
{{/if}}{{#each exceptions.entries}}- {{type}}: {{text}}
{{/each}}{{#if exceptions.more}}And {{#if exceptions.atLeast}}at least {{/if}}{{exceptions.more}} more, not listed here.
{{/if}}
## Decisions

{{#each decisions}}- ({{source}}, {{reversibility}}, {{status}}) {{question}} → {{chosen}} — {{rationale}}
{{else}}None recorded.
{{/each}}
## Evidence

{{#each evidence}}- {{phase}} · {{kind}}: {{summary}}
{{else}}None recorded.
{{/each}}
This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
