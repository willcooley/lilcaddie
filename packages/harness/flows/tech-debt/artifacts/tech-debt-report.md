# {{outputs.slug}} — tech-debt report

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

{{#if review.method}}**How the code review was made:** {{#if review.author}}by the session that wrote the work. This is the weaker kind of review: no session that did not write the change has reviewed it.{{else}}by a separate session, as the session that recorded it states. lilcaddie does not observe which session wrote a review.{{/if}}

{{/if}}## Findings that sent the work back

{{#each findings}}- {{id}} ({{severity}}, found in {{phase}}): {{problem}} — {{ending}}
{{else}}No review sent the work back.
{{/each}}
Each is a finding a code review made before it sent the work back, with what a later review answered: closed and open are that reviewer's judgement, which lilcaddie does not check.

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

{{#each evidence}}- {{phase}} · {{kind}}: {{summary}}{{#if method}} ({{made}}){{/if}}
{{else}}None recorded.
{{/each}}
This report is rendered from lilcaddie's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
