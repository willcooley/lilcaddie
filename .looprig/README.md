# .looprig — this repository's own looprig project

looprig's changes are run through looprig. This folder is a working example
of a project: what each file is for, and what gets committed.

```
.looprig/
  loops/change.json            the loop for a change: implement and verify, then report
  loops/onboard.json           the `onboard` flow's loop: survey, write, confirm
  gates/*.mjs                  the custom gates installed with the `onboard` flow
  skills/<name>/SKILL.md       the `onboard` flow's skills, one per phase
  commands/<name>.md           slash commands, written out per harness by `looprig sync`
  sync.lock.json               what `looprig sync` wrote (committed)
  artifacts/change-report.json where the report goes, and which template renders it
  artifacts/change-report.md   the report template
  reports/<run-id>.md          rendered reports, one per run (committed)
  schema/*.schema.json         JSON Schemas the definitions name, for editors
  state/looprig.db             the store: ledger, runs, memory (NOT committed)
```

## The `change` loop

| Phase       | The agent must                                  | Gate                                 |
| ----------- | ----------------------------------------------- | ------------------------------------ |
| `implement` | Make the change, test it, set `summary`         | `pnpm verify` exits 0; `summary` set |
| `report`    | Nothing: the report is rendered from the record | `change-report` rendered, unedited   |

There is no `orchestrator.json`, so nothing routes between runs: a run is
started by name.

## Using it

From an agent connected to the MCP server (see `.mcp.json` at the root):
`loop_start` with loop `change`, do the work, `output_set` the summary,
`loop_advance` twice.

From a terminal, after `pnpm build`:

```sh
node apps/cli/dist/looprig.js start change --goal "What this change is for"
node apps/cli/dist/looprig.js status
node apps/cli/dist/looprig.js output set summary "One sentence: what changed."
node apps/cli/dist/looprig.js advance        # runs pnpm verify; exit 2 means not yet
node apps/cli/dist/looprig.js advance        # renders the report and completes
```

## What to commit

Commit the definitions and the rendered reports. Do not commit `state/`: it
is local history, and `.gitignore` excludes it. A fresh clone therefore starts
with an empty ledger, and `artifact verify` there has nothing to check the
committed reports against.

Never edit a file in `reports/` by hand. It is rendered from the ledger, and
an edited report fails its gate. Record what is missing, then render again.

The file formats are described in the root `README.md`.
