# {{outputs.slug}} — teach report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Summary:** {{outputs.summary}}

The scores are in the gate lines below: the teacher's under "Baseline", the
student's under "Teach" and "Confirm". The instructions as they were before
this run are in `proof/original.md`, beside this report; the tasks are in
`bench.json`, and each round is in `lessons.md`.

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
