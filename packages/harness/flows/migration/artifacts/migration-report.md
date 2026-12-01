# {{outputs.slug}} — migration report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}} · **Risk:** {{outputs.risk}}

**Summary:** {{outputs.summary}}

| Measure                |                                   |
| ---------------------- | --------------------------------- |
| Mutation score, before | {{outputs.mutation_score}}%       |
| Mutation score, after  | {{outputs.mutation_score_after}}% |
| Plan audit             | {{outputs.plan_verdict}}          |
| Code review            | {{outputs.review_verdict}}        |
| Security               | {{outputs.security_verdict}}      |
| Final audit            | {{outputs.audit_verdict}}         |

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
