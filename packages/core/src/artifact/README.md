# artifact

Files rendered from what is recorded: a run report, an ADR. The same records
give the same bytes, so an artifact can be checked, and a hand-edited one is
caught.

| Module        | Holds                                                                              |
| ------------- | ---------------------------------------------------------------------------------- |
| `template.ts` | `compileTemplate`: the template language                                           |
| `artifact.ts` | `parseArtifactTemplate`, `renderArtifact`: template + data → file content and path |

This folder imports nothing else from core. It does not read the store or
write files; `../engine/run_artifacts.ts` does both.

## From records to a file

```
.lilcaddie/artifacts/report.json   { "output": "docs/{{run.id}}.md", "template": "report.md" }
.lilcaddie/artifacts/report.md     the template body
   │  parseArtifactTemplate      both the path and the body are compiled at load,
   ▼                             so a template error cannot surface mid-run
ArtifactTemplate
   │
   │  artifactData(run)          run, loop, phases (with gate results),
   │                             decisions, evidence, outputs — from the store only
   ▼
renderArtifact(root, template, data)
   │  the path is rendered too, then checked: not empty, not absolute, inside the
   │  repository, and not somewhere lilcaddie or git depends on
   ▼
file written, then one artifact.rendered event carrying
   the output hash, the template hash, the data hash and the data itself
```

Because the event keeps the data, verification can re-render from the stored
snapshot and compare: that proves an artifact is both reproducible and
unedited (`lilcaddie artifact verify`, and the `artifact` gate).

A phase's declared artifacts are rendered just before its gates are judged,
and once more when the run ends. An agent that edits a report to say the work
passed has its edit overwritten before the gate reads the file.

## The template language

```
{{path.to.value}}             a value
{{value | json}}              filters: json, len, upper, lower, trim,
                              mark (truthy → "x"), passfail (PASS / FAIL)
{{#each list}}…{{else}}…{{/each}}   inside: an item's fields, {{this}}, {{@index}}, {{@number}}
{{#if x}}…{{else}}…{{/if}}
{{#unless x}}…{{/unless}}
```

It is small on purpose. There is no clock, no randomness and no I/O, because
any of them would make the output depend on something that is not recorded.

## Rules

- **Never add a filter or block that reads anything but its input.** No
  dates, no environment, no files.
- **Never write into** `.git`, into `state`, `loops`, `artifacts`, `gates`,
  `skills`, `commands` or `schema` under `.lilcaddie`, or directly into
  `.lilcaddie`. `isReservedPath` enforces
  it, without regard to case.
- **"Unedited" ignores line endings.** Artifacts are rendered with LF, and
  git on Windows checks them out as CRLF.

## Adding a filter

Add it to `FILTERS` in `template.ts` with a test. It must be a pure function
of its one argument. Unknown filters are already rejected when a template is
compiled, so nothing else needs to change.
