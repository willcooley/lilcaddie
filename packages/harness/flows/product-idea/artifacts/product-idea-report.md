# {{outputs.slug}} — product idea report

**Idea:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Recommendation:** {{outputs.recommendation}} · **Audit:** {{outputs.audit_verdict}}

## Phases

{{#each phases}}- [{{state}}] {{title}}
{{#each gates}} - {{gate}}: {{pass | passfail}} — {{message}}
{{/each}}{{/each}}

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
