# {{outputs.slug}} — tune report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}}

**Summary:** {{outputs.summary}}

The scores are in the gate lines below: with the text as it stood under
"Baseline", and each candidate's under "Propose". The change that won is the
one file under `candidate/`, beside this report, set against the file of the
same path under `.lilcaddie/`; the cases are in `tune.json`. A person puts
the change in place with `lilcaddie tune apply {{outputs.slug}}`.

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
