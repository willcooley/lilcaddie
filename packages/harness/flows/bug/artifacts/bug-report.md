# {{outputs.slug}} — bug report

**Reported:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}} · **Severity:** {{outputs.severity}}

**Fix:** {{outputs.summary}}

| Verdict     |                              |
| ----------- | ---------------------------- |
| Code review | {{outputs.review_verdict}}   |
| Security    | {{outputs.security_verdict}} |
| Final audit | {{outputs.audit_verdict}}    |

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
