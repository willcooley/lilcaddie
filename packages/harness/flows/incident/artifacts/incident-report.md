# {{outputs.slug}} — incident report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}} · **Severity:** {{outputs.severity}} · **Ongoing when reported:** {{outputs.ongoing}}

**Summary:** {{outputs.summary}}

The account of the incident is in `postmortem.md` beside this report: what
happened, the cause, and the follow-ups. What was seen is in `evidence.md`,
the explanations tried in `hypotheses.md`, and the cause in `root-cause.md`.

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
