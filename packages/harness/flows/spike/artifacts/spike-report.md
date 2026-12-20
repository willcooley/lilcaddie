# {{outputs.slug}} — spike report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Verdict:** {{outputs.verdict}} · **Risk if built:** {{outputs.risk}}

**Summary:** {{outputs.summary}}

The answer to each question, the issues and the recommendation are in
`findings.md`, beside this report. The questions are in `question.md`, how
the code works today in `investigation.md`, the options in `research.md`,
what was tried in `experiments.md` and `prototype/`, and what building it
would touch in `impact.md`.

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
