# Company sign-in: what its audit asked for — impact

## Files and modules touched

| File or module                                                                              | New, changed or removed                                                        | What depends on it                                                                                              |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt` | changed: a person already named is refused                                     | `ProjectRoutes.kt` calls `addPerson` and answers whatever refusal it returns; the project page shows the reason |
| `apps/clubhouse-api/README.md`                                                              | changed, where it describes adding a person                                    | readers                                                                                                         |
| `apps/clubhouse-web/src/app/heading_focus.ts`                                               | new: the one function that puts focus on a heading                             | the three pages below                                                                                           |
| `apps/clubhouse-web/src/app/projects_page.ts`                                               | changed: the Name check and its line, the status line, focus after "Try again" | the route `/projects` in `app.ts`                                                                               |
| `apps/clubhouse-web/src/app/remove_dialog.ts`                                               | new: the question before a removal                                             | `project_page.ts`                                                                                               |
| `apps/clubhouse-web/src/app/project_page.ts`                                                | changed: the two checks and their lines, Remove asks first                     | the route `/projects/:id`                                                                                       |
| `apps/clubhouse-web/src/app/sign_in_page.ts`                                                | changed: focus after "Try again"                                               | `app.ts` shows it to anybody not signed in                                                                      |
| `apps/clubhouse-web/src/styles.scss`                                                        | changed only if the dialog needs a rule                                        | every page                                                                                                      |

## Behaviour that changes

- An administrator who adds a person already in the project gets a 409 and a line beside the field, where today the answer is 204 and the page says the person was added. A script that adds people and treats anything but 204 as a failure would now fail on a second add.
- A press on Remove opens a question; nothing is removed until it is confirmed.
- An empty, blank or too-long name, repository or address is answered by the page's own line beside the field, with no request sent, where today the browser shows its bubble or the server's sentence appears.
- A project made is said in a status line; after a "Try again" that succeeds on the sign-in page or the projects page, keyboard focus is on the heading.
- Nothing changes for a member, for signing in, or in what the server records.

## Risks

| Risk                                                                                                                                             | Likelihood | Effect                                                                        | How it will be caught                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The dialog's overlay or its styles are refused by the server's content security policy, so the question does not show and nothing can be removed | medium     | high: removal is blocked                                                      | Opening the dialog on a running server in Chrome at verification, reading the console for policy refusals; the research names the browser's own dialog as the way out   |
| The page's check refuses a value the server would take, or lets through one the server refuses                                                   | medium     | medium: a valid address cannot be added, or the server's sentence still shows | Page tests at each edge (100 and 101, 200 and 201, 254 and 255 characters; the same address forms `ProjectsTest.kt` uses), and the same values sent on a running server |
| Focus is lost after a confirmed removal, because the dialog gives focus back to a button that is then gone                                       | medium     | medium: the fix of the earlier review is undone                               | A page test that focus is on the section's heading after a confirmed removal; the keyboard walked in Chrome at verification                                             |
| The ten existing tests that press Remove are changed carelessly and stop proving what they proved                                                | medium     | medium                                                                        | Each keeps its assertions and gains only the confirming press; the code review reads their diff                                                                         |
| A caller relied on 204 for a person added twice                                                                                                  | low        | low: the page is the only caller known                                        | The server test of AC-4; the README says it                                                                                                                             |
| The test of the unused-session limit waits more than a minute, or the limit is rounded by the server in a way that makes it flaky                | medium     | low: a slow or unsteady test                                                  | It is run several times before it is kept; if it cannot be made steady it is dropped and the limit is observed by hand at verification, and said so                     |

## Data and migrations

None: no table, row or setting changes. The 409 is decided from a row the store already reads.

## Rollback

Reverting the change restores the earlier behaviour; nothing stored needs undoing. Nothing here is one-way.
