# Parallel runs, seen in one place — impact

## Files and modules touched

| File or module                                | New, changed or removed | What depends on it                                                                                                  |
| --------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `packages/viewer/src/api.ts`                  | changed                 | Every server module and the page (`snapshot.ts`, `server.ts`, `web/client.ts`, the tests of each)                   |
| `packages/viewer/src/applications.ts`         | changed or read only    | `server.ts`, `fleet.ts`, `usage.ts`, `work.ts`, `index.ts`, and through it `apps/cli` (`view.ts`, `away.ts`)        |
| a new server module for the list of live runs | new                     | `server.ts`; its own test                                                                                           |
| `packages/viewer/src/server.ts`               | changed                 | `view.ts` in `apps/cli`; `server.test.ts`, `agents.test.ts`, `teach.test.ts`                                        |
| `packages/viewer/src/web/client.ts`           | changed                 | `web/app.tsx`                                                                                                       |
| `packages/viewer/src/web/overview.tsx`        | changed                 | `web/app.tsx`, `web/pages.tsx`                                                                                      |
| `packages/viewer/src/web/app.tsx`             | changed                 | `web/main.tsx`                                                                                                      |
| `packages/viewer/src/web/apps_page.tsx`       | read, perhaps changed   | `web/app.tsx`; what it exports for drawing a run elsewhere would be shared                                          |
| `packages/core/src/orchestrator/worktree.ts`  | changed                 | `engine.ts`, `runs.ts`, `advance.ts`, `git_copy.ts`, `codemap.ts`, `index.ts` and all that import `@lilcaddie/core` |
| `packages/core/src/engine/engine.ts`          | changed                 | Every command and tool                                                                                              |
| `packages/core/src/project/trust.ts`          | read only               | `tune.ts`, the CLI                                                                                                  |
| `apps/cli/src/commands/run.ts`                | changed                 | `cli.ts`, and so every CLI test                                                                                     |
| `docs/GUIDE.md`, `packages/viewer/README.md`  | changed                 | `apps/cli/src/docs.test.ts` checks the guide's commands against the command line                                    |
| `packages/viewer/src/docs/sections/*.ts`      | changed                 | `site/docs.html`, generated from them                                                                               |
| `site/docs.html`, `site/index.html`           | changed (generated)     | The project's web page                                                                                              |

## Behaviour that changes

- The first page gains a list of live runs in other checkouts. What it
  shows of the checkout being looked at stays.
- The server reads the newest record entry of more checkouts than one
  while a page is open.
- A new way to start a run: in a checkout of its own. `lilcaddie start`
  typed as today does what it does today.
- Nothing is removed, and no shape already sent to the page loses a field.
  How this is known: the plan adds a shape and a route and changes none.

## Risks

| Risk                                                                                                              | Likelihood | Effect                                                   | How it will be caught                                                                                         |
| ----------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Reading every checkout's record each second slows the viewer where there are many                                 | medium     | A sluggish page; more disk reads                         | A test that counts what the watcher opens for N checkouts; a bound on how many are watched, named in the code |
| A checkout whose record cannot be read breaks the whole list                                                      | medium     | The first page shows nothing                             | A test with one unreadable record among readable ones (AC-10, AC-11)                                          |
| The list leaks another repository's run to a request without the key                                              | low        | Prompts and goals shown to someone else on the machine   | A server test asking the new route with no key, expecting 401 and no run in the body (AC-14, AC-15)           |
| The new command leaves a half-made checkout or a stray branch when a later step fails                             | medium     | A folder and branch the person has to remove by hand     | A test that makes the start fail after the checkout is made and checks neither is left (D2, T3)               |
| An agent uses the new command to make checkouts and branches                                                      | low        | Work a person did not ask for, in folders beside theirs  | `humanOnly` on the command and `assertHuman` in the engine; a test under an agent's environment (AC-21)       |
| Definitions copied into the new checkout differ from the trusted ones, so its run needs trust or runs other gates | low        | A run under definitions nobody agreed to                 | A test comparing the two digests with `readDefinitions`; the trust check refusing first (AC-22)               |
| The first page crowds at a phone's width                                                                          | medium     | A list that cannot be read on the device it is meant for | The visual check at a narrow width, in the verification phase                                                 |
| `site/docs.html` falls out of step with its source                                                                | medium     | The docs test fails                                      | `pnpm verify`; regenerating with `pnpm --filter @lilcaddie/viewer docs:site`                                  |

No new dependency: the research recommends OPT-1.

## Data and migrations

None. No table, event kind or stored setting changes. The list is read
from records as they are. The new checkout is made by git, and its record
is created by the run that starts in it, as any record is.

## Rollback

Revert the commit. A checkout made with the new command stays on disk with
its branch, as one made by `lilcaddie work start` does: `git worktree
remove <folder>` and `git branch -d <branch>` undo it. Nothing is one-way.
