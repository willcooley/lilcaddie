# Company sign-in: what its audit asked for — investigation

Paths: API is `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse`, APITEST the same under `src/test`, WEB is `apps/clubhouse-web/src/app`.

## How it works today

**A refusal on the page.** `WEB/clubhouse_api.ts` wraps a failed request as a `ServerProblem` whose text is the body's `reason` for 400, 403, 404 and 409 (`reasonOf`, lines 189-193). The pages call `problemText(error)` and show the text in a `role="alert"` paragraph inside the form (`projects_page.ts:114-116`, `project_page.ts:175-177`). A page cannot tell a 400 from a 409: `ServerProblem` is not exported. The three fields are checked in the browser only by `required` and a pattern against spaces alone; the forms have no `novalidate`, so an empty or blank value gets the browser's own bubble and no request, and a value too long is sent and the server's sentence is shown. The server also answers 400 for a project that already lists 200 repositories or 500 people (`API/project/ProjectStore.kt:32-39`), so the status alone cannot choose the lines of AC-1 to AC-3.

**Adding a person.** `ProjectStore.addPerson` (lines 153-177) asks whether the project names the address and, where it does, returns null, which the route answers with 204. The address arrives in lower case from `emailAddressIn` (`API/access/EmailAddress.kt`). Adding a repository already listed returns `REPOSITORY_TAKEN`, a 409 (`ProjectStore.kt:26-30`, `:120-122`). The page already shows any 409's reason beside the field and keeps what was typed.

**Remove.** The button calls `remove(part, item, heading)` (`project_page.ts:256-269`), which calls `change()` at once and then puts focus on the list's heading. No dialog, overlay or animations provider is used anywhere on the page; Angular Material 22.3.2 and its CDK are dependencies, and `@angular/material/dialog` with its test harness is installed. The only confirmation today is an inline group on the checkout page (`checkout_page.ts:143-173`).

**Making a project.** `make()` (`projects_page.ts:147-174`) discards the server's answer, empties the field and reloads the list. No status line exists; the project page has the pattern (`project_page.ts:154-158`).

**Try again.** On the sign-in page it calls `how.reload()` (`sign_in_page.ts:47`), on the projects page `list.reload()` (`projects_page.ts:52`). The branch holding the button is replaced, so focus falls to the body. `focusOn(heading)` is private to `project_page.ts` (lines 86-89), and `app.ts:132-135` does the same inline.

**Session limit.** `server.servlet.session.timeout: 8h` is a literal in `application.yaml:50`; only Spring's own property can change it. `SignInAge` (`API/access/SignInAge.kt`) separately ends a sign-in older than 8 hours by the server's clock. After a session is dropped a request has no caller and gets 401 (`AccessRules.kt:190`). No test shows an unused session ending: `SignInSettingsTest.kt:244-256` only compares the property with the constant.

**Recording a refused sign-in.** `refuse(…, recorded)` (`API/access/CompanySignIn.kt:213-220`) writes a row only where the request answers a sign-in the server took (`PendingSignIns.answersOne`). A return with no cookie, an unknown handle or a handle already used is not recorded. AC-13 and AC-14 describe this, and tests hold it already: `UseRecordTest.kt:44`, `:58`, `:114` (recorded) and `:70`, `:83`, `:98` (not recorded). AC-15 is held by `ProjectsTest.kt:365-390`.

## Relevant code

- `API/project/ProjectStore.kt` — `addPerson`: returns null for a person already named; to return a 409 as `addRepository` does. `Refusal`, `REPOSITORY_TAKEN` and `holds` are there to copy.
- `APITEST/project/ProjectsTest.kt` — line 209 fixes the 204 today.
- `WEB/projects_page.ts`, `projects_page.test.ts` — the Name form, `make()`, "Try again".
- `WEB/project_page.ts`, `project_page.test.ts` — the two forms, `add()`, `remove()`, `change()`, `focusOn`; about ten tests press Remove and expect the request at once.
- `WEB/sign_in_page.ts`, `sign_in_page.test.ts` — "Try again".
- `WEB/clubhouse_api.ts` — `problemText`, `NOT_SPACES_ALONE`; `ProjectMade` is what making a project answers.
- `apps/clubhouse-web/src/styles.scss` — `.danger`, `.problem`, the buttons' sizes; all styling lives here.
- `APITEST/testing/RunningServer.kt` — `RunningServerTest`, for a test on a real port.
- Already there to call: `Refusal`, `emailAddressIn`, `isName`, `problemText`, the status-line pattern, `MatDialog` and `MatDialogHarness`.

## Constraints

- (a) Source is grouped by the part it serves on the server (`API/project/`, `API/access/`), and flat by page on the page (`WEB/project_page.ts`, `WEB/sign_in_page.ts`).
- (b) A server test sits at the mirrored path under `src/test` (`APITEST/project/ProjectsTest.kt`); a page test sits beside its file (`WEB/project_page.test.ts`).
- (c) Kotlin files are PascalCase (`ProjectStore.kt`); page files are snake_case (`project_page.ts`, `clubhouse_api.ts`).
- (d) Shared server code lives in `API/http/` (`Names.kt`, `Refusal.kt`); the page has no shared folder: a shared thing is a file of its own beside the pages (`clubhouse_api.ts`).
- (e) Only `clubhouse_api.ts` calls the server; pages import it and never each other (`project_page.ts`, `projects_page.ts`).
- Refusal texts are private constants at the top of the file that uses them; the page's fixed texts are constants in the file that shows them, and tests repeat the words.
- The server builds with warnings as errors; the page's lint allows no inline switch-off. Tests are marked Arrange, Act, Assert, find elements by their words or role, and each page has an axe test.
- The server sends a content security policy with a nonce for styles and trusted types (`AccessRules.kt:42-56`).

## Unknowns

- Whether the dialog's overlay passes the server's content security policy in a real browser. It needs a look on a running server.
- Whether the dialog's focus trap and return of focus behave under jsdom, and the order between the dialog giving focus back to a Remove button that is then removed and the page's move of focus to the heading.
- The shortest session limit Tomcat honours: recalled as whole minutes, swept about once a minute, not checked. A test of AC-12 would then wait over a minute of real time.
- The server's 400 for an unseen character in a name or address would still show the server's sentence unless the page's check refuses it first.

Where documents and code disagree: the specification's assumption that the page "already has" a dialog is true only of the dependency. `ProjectStore.kt:152` says a person added twice "changes nothing, and is recorded as nothing", which AC-4 changes. Page tests invent server reasons the server never sends (`projects_page.test.ts:242`, `project_page.test.ts:251`, `:331`). The specification says a server "can be started with a short value" of the session limit: there is no Clubhouse setting for it, only Spring's property.
