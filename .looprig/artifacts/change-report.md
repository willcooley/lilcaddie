# {{loop.name}} — {{run.id}}

**Goal:** {{run.goal}}

**Summary:** {{outputs.summary}}

## Phases

{{#each phases}}- [{{state}}] {{title}}
{{#each gates}}  - {{gate}}: {{pass | passfail}}
{{/each}}{{/each}}
## Decisions

{{#each decisions}}- ({{source}}) {{question}} → {{chosen}} — {{rationale}}
{{else}}None recorded.
{{/each}}
## Evidence

{{#each evidence}}- {{kind}}: {{summary}}
{{else}}None recorded.
{{/each}}
