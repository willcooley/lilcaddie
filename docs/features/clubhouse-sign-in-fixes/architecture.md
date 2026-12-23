# Company sign-in: what its audit asked for — architecture

## Approach

Each fix goes where the thing already lives. The server's store refuses a person already named the way it refuses a repository already listed. The two pages check a field's value before sending, with the server's own limits, and show their own line; whatever the server still refuses is shown as before. Remove opens a small dialog of the component library the page is built from, and removes only on its confirming answer. The function that puts focus on a heading, private to the project page today, becomes one file the three pages share; `App` keeps its own, which differs by not scrolling, and is not touched. Recording of refused sign-ins and the session's limits are left as they are.

## Components

- `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt` — `addPerson` returns a 409 refusal where the project names the address. Changed. It still accepts every address it accepted; the one result that differs is for an address already named, where the caller got 204 and now gets 409. The page is its only known caller and already shows a 409's reason.
- `apps/clubhouse-api/README.md` — says the 409, what of a refused sign-in is recorded, and the session's limit and its property. Changed.
- `apps/clubhouse-web/src/app/heading_focus.ts` — `focusOn(heading)`. New.
- `apps/clubhouse-web/src/app/projects_page.ts` — the Name check and line, the status line, focus after "Try again". Changed.
- `apps/clubhouse-web/src/app/remove_dialog.ts` — the question before a removal. New.
- `apps/clubhouse-web/src/app/project_page.ts` — the two checks and lines; `remove()` asks first. Changed.
- `apps/clubhouse-web/src/app/sign_in_page.ts` — focus after "Try again". Changed.
- `apps/clubhouse-web/src/styles.scss` — a rule for the dialog only if it needs one. Changed or untouched.

## File placement

- `apps/clubhouse-web/src/app/heading_focus.ts` — used by: three pages of the one package. Kind: source. Role: a function several pages share. Copies: `apps/clubhouse-web/src/app/clubhouse_api.ts`, a shared file beside the pages, named in snake case for what it holds.
- `apps/clubhouse-web/src/app/remove_dialog.ts` — used by: the project page only. Kind: source. Role: a component. Copies: `apps/clubhouse-web/src/app/project_page.ts`, beside it: one standalone component a file, selector `clubhouse-…`, inline template, no styles of its own.

## Data flow

1. An administrator types into Name, Repository or Email address and sends the form. The value arrives from outside; the page checks it in the one function of that field's kind: trimmed length 1 to 100 for a project's name, 1 to 200 for a repository's, and for an address the server's own form (text, one @, text, no space) and at most 254 characters. The address rule is the server's own: the trimmed value, in lower case, `.length` at most 254, matching `/^[^@\p{Z}\p{C}]+@[^@\p{Z}\p{C}]+$/u`; lengths are `.length` of the value as the page trims it, and the few characters JavaScript and Kotlin trim differently are accepted as an edge, as is a character the browser's Unicode knows and the JDK's does not. A value that fails shows the field's line in the form's existing alert paragraph and no request is made. The forms are marked `novalidate`; `required` stays on the inputs for what it tells a screen reader, and the pattern against spaces alone goes, with its constant if nothing else uses it. The page's check is a courtesy: the server checks every value again at `ProjectRoutes` (`nameIn`, `addressIn`) and stays the judge, and `AccessRules` decides before that whether this caller may act.
2. The server receives `POST /api/projects/{id}/people`. `AccessRules` lets only an administrator through (403 otherwise). `ProjectRoutes` checks the body, at most 8192 bytes, and the address. `ProjectStore.addPerson`, in one transaction under the lock it already takes, reads whether the project names the address and either inserts or returns the 409; the read and the write are one step, as today.
3. The page shows a 409's reason beside the field, as it does for any refusal, and keeps what was typed.
4. An administrator presses Remove. `remove()` notes the visit and opens the dialog with the name of what would be removed; nothing is sent. The dialog is an alert dialog with focus on Cancel; the library keeps the keyboard inside it and closes it on Escape.
5. The page acts only after the dialog has closed, by which time the library has given focus back to the Remove button. Confirmed, and the visit noted is still the page's: `change()` sends the removal as today, the server judging the caller in `AccessRules` and the request in `ProjectRoutes`, and focus goes to the section's heading. Otherwise nothing is sent; where the button pressed is no longer there, focus goes to the section's heading. When the page is destroyed with the dialog open, as when a 401 sends the person to sign in, the page closes the dialog, which counts as declined.
6. An administrator makes a project. The page takes the name from the server's answer and shows "<name> was made." in a status region that is not inside the part redrawn when the list loads again; the line is cleared when the next project is asked for. What the server answers is checked by the schemas of `clubhouse_api.ts` before a page sees it, here as in steps 3 and 5; the page trusts its own server for the length of a name it shows.
7. A person presses "Try again" on the sign-in page or the projects page. The page notes that it was asked; when the resource next resolves, it puts focus on the heading and forgets the note. The project page's own "Try again" is outside AC-11 and is left.

Sizes: the projects page lists at most 200 projects and the project page at most 200 repositories and 500 people, as the server already limits them; nothing here reads without limit. The dialog waits for a person; nothing waits on a machine without a limit that did not before.

## Decisions

- **D-1** Use OPT-2, the dialog of Angular Material, for the question before a removal. Why: the page is built from this library, it is a dependency already, and it does by default what AC-8 and AC-9 ask. Reversible: yes, one small component and one call; OPT-3 is the way out if the content security policy refuses its overlay.
- **D-2** The dialog is an alert dialog with focus on Cancel. Why: the guidance for confirming something hard to undo is focus on the least destructive action. Reversible: yes.
- **D-3** The page checks the three fields itself before sending, and the forms are marked `novalidate`. Why: the server's 400 is also given for a full project, so its status cannot choose the line; and the browser's own bubble is not in the page's words nor in its tests. The server still checks everything. Reversible: yes.
- **D-4** A person already named is refused with 409 by the server, not smoothed over by the page. Why: the owner chose it; it matches a repository already listed, and the page then tells the truth. This changes what a caller gets for a second add, from 204 to 409. Reversible: yes, one return.
- **D-5** The 8-hour limit is not given a setting of its own, and the limit on a session left unused is tested on a running server with Spring's own property set short. Why: no criterion asks for a setting. Reversible: yes.
- **D-6** The code that records refused sign-ins is left as it is; AC-13 and AC-14 state it. Why: the owner chose it; recording a return that names no sign-in would let one request by anybody add a row. Reversible: yes.

## Alternatives rejected

- OPT-1, asking in the page itself as the checkout page does: rejected because AC-6, AC-8 and AC-9 ask for a dialog that keeps the keyboard in, and an inline group in each of up to 700 rows does not.
- OPT-3, the browser's own dialog element: rejected for now because the page's tests run in jsdom, whose support for `showModal()` is not confirmed, and the library's dialog comes with a test harness. It is kept as the way out named in D-1.
