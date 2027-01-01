# Live run status in Clubhouse — impact

## Files and modules touched

| File or module                                                                                                                                                | New, changed or removed | What depends on it                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------- |
| `packages/core/src/forward/deliveries.ts`                                                                                                                     | changed                 | `engine/runs.ts`, `forward/send.ts`, bundle import            |
| `packages/core/src/forward/send.ts`                                                                                                                           | changed                 | `engine/advance.ts`, `engine/engine.ts`, `project/project.ts` |
| `packages/core/src/forward/link.ts`                                                                                                                           | changed                 | `forward/send.ts`, linking                                    |
| `packages/core/src/engine/runs.ts`                                                                                                                            | changed                 | `advance.ts`, `records.ts`, `routing.ts`, `engine.ts`         |
| `packages/core/src/engine/advance.ts`                                                                                                                         | changed                 | the MCP server, the CLI, the hooks                            |
| `packages/core/src/engine/routing.ts`                                                                                                                         | changed                 | the MCP server, the CLI, the hooks                            |
| `packages/core/src/engine/context.ts`, `engine.ts`                                                                                                            | changed                 | every caller of the engine                                    |
| `apps/cli/src/commands/run.ts`, `approval.ts`, `device.ts`                                                                                                    | changed                 | people at a terminal                                          |
| `apps/mcp/src/server.ts`                                                                                                                                      | changed                 | agents                                                        |
| `packages/viewer/src/act.ts`                                                                                                                                  | changed                 | the dashboard's buttons                                       |
| `apps/clubhouse-web/src/app/asked.ts`                                                                                                                         | changed                 | every Clubhouse page                                          |
| `apps/clubhouse-web/src/app/keep_up.ts`                                                                                                                       | new                     | the three pages that keep up                                  |
| `apps/clubhouse-web/src/app/run_parts.tsx`, `page_parts.tsx`                                                                                                  | changed                 | every page that shows a run                                   |
| `apps/clubhouse-web/src/app/board_page.tsx`, `board_card.tsx`, `needs_you_page.tsx`, `ticket_page.tsx`, `ticket_runs.tsx`, `ticket_panel.tsx`, `run_page.tsx` | changed                 | people in Clubhouse                                           |
| Five documents                                                                                                                                                | changed                 | readers                                                       |

## Behaviour that changes

- In a linked checkout whose level is not `off`, a record leaves at the start of a run and at each change, and not only at the end. **More leaves, and sooner**: a run a person aborts early has been seen by the server already. No field leaves that did not leave at the end.
- A start, an advance, an approval, a pause and a resumption can take up to 2 seconds longer while the server does not answer.
- The warning that records wait can come with any of those, where it came only with an end.
- An open ticket goes to "in progress" when its run starts, where it went when the run ended.
- The Board, Needs you and a ticket's page change by themselves.
- A checkout that is not linked, or whose level is `off`, sees no difference.

## Risks

| Risk                                                              | Likelihood | Effect                                          | How it will be caught                                                          |
| ----------------------------------------------------------------- | ---------- | ----------------------------------------------- | ------------------------------------------------------------------------------ |
| A slow server slows an agent at every phase                       | medium     | seconds lost on every change                    | test: an advance with a silent server ends within the 2-second limit           |
| Records pile up while the server is away                          | medium     | a long queue, slow sending later                | test: one waiting record of a run after several changes                        |
| A change made while a record is being sent is lost                | medium     | a page shows an old state until the next change | test: a run changed during a sending is sent again                             |
| A failure to send undoes or fails the change itself               | low        | an agent is blocked by Clubhouse                | tests for each point with a server that fails                                  |
| More records reach the server than it takes in a minute           | low        | some wait                                       | the server's test of its limit; a waiting record is one per run                |
| A page that brings itself up to date drops what a person is doing | medium     | lost focus, text or a card that jumps           | tests on focus, unsaved text, a dialog, a drag                                 |
| An answer from before a person's change puts the old state back   | medium     | a moved card jumps back                         | test: an answer asked for before a move is dropped                             |
| A page left open keeps asking for ever                            | high       | needless load                                   | test: nothing is asked while hidden                                            |
| A quiet run is called dead                                        | medium     | a person distrusts a live agent                 | wording "not heard from since", checked in review; test of the 4-hour boundary |

No new dependency is recommended, so there is no risk of one.

## Data and migrations

None: no table, column or event kind changes. `record_deliveries` gets rows sooner; the event `record.queued` is written at more points.

What has been sent cannot be taken back from a server: **one-way** for each record, as it is today. A person chose the level and trusted the settings; both still decide.

## Rollback

Reverting the change restores sending at the end only. Records that wait then are still sent, one by one, by the older code, which reads the same rows. The server and the older page read runs that are under way already.
