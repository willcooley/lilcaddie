# One attention item when a run stops for a person — impact

## Files and modules touched

| File or module                                                                                                                | New, changed or removed                                                                 | What depends on it                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `packages/core/src/engine/context.ts`                                                                                         | changed: `HumanAction` may carry a choice                                               | `records.ts`, `engine.ts`, the device-approval code and every caller that builds a `HumanAction` |
| `packages/core/src/engine/records.ts`                                                                                         | changed: an approval with a choice; the memory it becomes; the refusals                 | `engine.ts`, `retirement.ts` and `learning.ts`, which call `settleDecision`                      |
| `packages/core/src/engine/catch_up.ts`                                                                                        | changed: each item carries its parts; a stopped run carries its failing checks          | `apps/cli/src/commands/brief.ts`, `packages/core/src/project/watch.ts` if it reads a brief       |
| `packages/core/src/engine/engine_records.test.ts`, `packages/core/src/engine/catch_up.test.ts`                                | changed: new tests                                                                      | nothing                                                                                          |
| `packages/core/src/engine/README.md`                                                                                          | changed                                                                                 | readers                                                                                          |
| `apps/cli/src/commands/approval.ts`                                                                                           | changed: `approve` takes `--option <n>` and `--choose <text>`, and says what was chosen | `apps/cli/src/cli.test.ts`, the help, `lilcaddie ask`                                            |
| `apps/cli/src/commands/brief.ts`                                                                                              | changed: prints an item's parts and commands; the JSON form gives them separately       | `apps/cli/src/cli_brief.test.ts`; scripts that read `lilcaddie brief --json`                     |
| `apps/cli/src/cli_approve_choice.test.ts`                                                                                     | new                                                                                     | nothing                                                                                          |
| `apps/cli/src/cli_brief.test.ts`                                                                                              | changed: new tests                                                                      | nothing                                                                                          |
| `apps/cli/src/commands/README.md`                                                                                             | changed                                                                                 | readers                                                                                          |
| `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` | changed                                                                                 | the web page; `lilcaddie ask`                                                                    |

## Behaviour that changes

- `lilcaddie brief` prints more lines for a held decision and for a stopped
  run: the reason, the recommendation, the options with a command each, the
  failing checks. Its first line for each item, and the line with the
  command that approves, stay as they are, so a reader or a test that looks
  for today's sentences still finds them.
- `lilcaddie brief --json` gains fields on each item. It adds and removes
  nothing.
- `lilcaddie approve <decision-id>` gains two options. Without them it does
  what it does today, and the event it writes is byte for byte the same.
- A decision approved with a choice becomes a memory that states the
  person's choice, where today it would state the agent's.

## Risks

| Risk                                                                                             | Likelihood | Effect                                                          | How it will be caught                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------ | ---------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An agent's text ends up inside a command a person copies into a shell                            | medium     | a crafted option runs a command on the person's machine         | the commands a catch-up prints carry only ids and a number (`--option 2`), never an option's text; a test with an option containing quotes, `$(` and a backtick asserts no command line contains it |
| A choice is recorded but not covered by the signature                                            | low        | a signed approval could be edited to say something else         | the choice is in the payload `emitHuman` signs; a test that a bundle whose choice was changed no longer verifies                                                                                    |
| An approval with a choice changes what an approval without one writes                            | low        | old records and new differ needlessly; a signature check drifts | a test that the payload of an approval without a choice is exactly `{id, note, by}`                                                                                                                 |
| A choice slips through when a whole run is approved, answering every held decision with one text | low        | several questions answered with one answer                      | AC-9: refused; a test                                                                                                                                                                               |
| A long list of options or long texts floods a phone                                              | medium     | the item is unreadable                                          | six options, each on one line and bounded; three checks, 300 characters each; tests at the limits                                                                                                   |
| `settleDecision` is also called for a kept lesson and a memory's retirement                      | low        | a choice changes what those mean                                | a choice is refused for a decision whose source is not the agent; a test                                                                                                                            |

## Data and migrations

- **One more field in an existing event's payload**: `decision.approved` may carry `chosen` and `recommended`. The `events` table is not changed, and no event already written is touched.
- The `decisions` row's `chosen` holds the person's choice after such an approval; the agent's recommendation stays in the `decision.recorded` event and in the approval's payload.
- No table, no column, no setting.

## Rollback

Do not use the two options: an approval is then what it was. To take the
feature out, revert the code. Approvals already recorded with a choice stay
in the ledger; an older lilcaddie reads them as approvals and ignores the
extra field.
