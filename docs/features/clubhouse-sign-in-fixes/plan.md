# Company sign-in: what its audit asked for — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. AC-1 to AC-3 are checks in the two pages before a request is sent, because the server's 400 is also given for a full project; AC-4 is `ProjectStore.addPerson`; AC-5 follows from AC-4 and what the project page already does with a 409, with no change to the page; AC-6 to AC-9 are a new dialog and `remove()`; AC-10 and AC-11 are the projects and sign-in pages. AC-12 to AC-15 are held by the code as it is. No conflicts.
- spec.md against impact.md: each risk has a test or a check at verification named beside it. The risk that the dialog is refused by the content security policy can only be caught on a running server. `app.ts` is not touched, so the impact analysis's silence on it stands (F-2, F-12). No conflicts.
- research.md against investigation.md: the recommended option, OPT-2, uses a library the page already depends on. The page has the dependency, not a dialog in use. No conflicts.
- The specification names AC-35 of the earlier feature only to say that AC-13 and AC-14 here replace it; it is no criterion of this work.
- For the tests phase (F-4): AC-12 has no code task because the code already does it. Its test is a new `RunningServerTest` under `apps/clubhouse-api/src/test/kotlin/io/github/willcooley/clubhouse/access/`, with `server.servlet.session.timeout` set short, that signs in, waits past the limit and expects 401. If the server cannot honour a limit short enough for a steady test, the accepted evidence is the same thing done by hand on a running server at verification, and tests.md says so.
- Unknowns carried forward: whether jsdom runs the dialog's focus trap; whether the overlay passes the content security policy; the shortest session limit the server honours; and one the first plan dropped (F-5): a name or a repository of allowed length that holds an unseen character, such as a tab or a zero-width character, is still refused by the server with its own sentence. AC-1 and AC-2 do not cover it and this plan leaves it; the owner is told. An address is different: the page checks it with the server's own expression, which refuses such characters (F-1).
- Findings of the plan audit: F-1 by T-11 and the architecture's rule; F-2 by dropping the change to `app.ts` and by T-12; F-3 by T-15 to T-17; F-4 above and by T-4; F-5 above; F-6, F-10, F-13 and F-14 in the architecture; F-7 by T-3 reworded; F-8 by removing the task that asked for no change; F-9 by T-18 and T-2 reworded; F-11 and F-12 noted, with no decision resting on them.

- Findings of the code review: R-1, R-2, R-7, R-8, R-9 and R-10 by T-20 to T-25; R-3, R-4 and R-5 were weak tests, corrected in the tests phase (`project_page.test.ts`, `IdleSessionOnARunningServerTest.kt`), with two tests added for R-2; R-6 is left, the older test of a person added twice being kept under its name as the tests phase chose; R-11 is left, tests.md having accepted the 72 seconds the idle test takes.
- Findings of the second code review: R-12 by T-26; R-13 and R-14 were a weak test and a missing one, corrected in the tests phase (`project_page.test.ts`); R-15 by T-27; R-16 was a missing test, added in the tests phase (`projects_page.test.ts`).
- Findings of the third code review: R-17 by T-28; R-18 was four focus checks made exact in the tests phase (`projects_page.test.ts`, `sign_in_page.test.ts`); R-19 is left, architecture.md being closed to the phases that build, and the audit records it as a deviation; R-20 is left, the test guarding the dialog library being kept; R-21 is left, a test's name being kept as written.
- Findings of the fourth code review: R-22 by T-29, its test corrected in the tests phase (`project_page.test.ts`); R-23 by the doc comment T-29 writes beside the field it adds.
- Findings of the fifth code review: R-24 was a missing check, added in the tests phase (`project_page.test.ts`); R-25 by T-30, with its test added in the tests phase (`project_page.test.ts`).

## Approach

The server's unit and the focus helper depend on nothing and can be built at the same time. The three pages each depend only on the helper and share no file, so they can be built at the same time after it.

## Work units

### U-1 A person already named is refused

Files: `apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`, `apps/clubhouse-api/README.md`
Depends on: none

- [x] T-1 [AC-4] [AC-5] Return a 409 refusal, "This project names this person already. Nothing was changed.", from `addPerson` where the project names the address, as `addRepository` returns `REPOSITORY_TAKEN`, with its comment corrected (`apps/clubhouse-api/src/main/kotlin/io/github/willcooley/clubhouse/project/ProjectStore.kt`)
- [x] T-2 [AC-4] [AC-15] Say in the README that adding a person the project already names is refused with 409, beside where it says who may change a project (`apps/clubhouse-api/README.md`)
- [x] T-3 [AC-13] [AC-14] Read the README's account of which refused returns are recorded against the two criteria, changing only a sentence that differs from them (`apps/clubhouse-api/README.md`)
- [x] T-4 [AC-12] Name in the README the property that sets how long an unused session lasts (`apps/clubhouse-api/README.md`)
- [x] T-20 [R-1] Say that the server rounds a session's limit down to whole minutes, one at least (`apps/clubhouse-api/README.md`)
- [x] T-27 [R-15] Say that a session's limit of 0 or less means none (`apps/clubhouse-api/README.md`)

### U-2 Focus on a heading, in one place

Files: `apps/clubhouse-web/src/app/heading_focus.ts`
Depends on: none

- [x] T-5 [AC-11] Add the exported `focusOn(heading)`, which makes a heading focusable by script and puts focus on it, as the private one of `project_page.ts` does (`apps/clubhouse-web/src/app/heading_focus.ts`)

### U-3 The projects page

Files: `apps/clubhouse-web/src/app/projects_page.ts`
Depends on: U-2

- [x] T-6 [AC-1] Check the name before sending, showing "A name has 1 to 100 characters." in the form's alert with what was typed kept, the form marked `novalidate` (`apps/clubhouse-web/src/app/projects_page.ts`)
- [x] T-7 [AC-10] Show "<name> was made." in a status region outside the part redrawn when the list loads, from the server's answer to `makeProject`, cleared when the next project is asked for (`apps/clubhouse-web/src/app/projects_page.ts`)
- [x] T-8 [AC-11] Put focus on the heading with `focusOn` when the list loads after "Try again" (`apps/clubhouse-web/src/app/projects_page.ts`)
- [x] T-21 [R-8] Name the name's limit and its line `LONGEST_PROJECT_NAME` and `NOT_A_PROJECT_NAME`, as the project page names its own (`apps/clubhouse-web/src/app/projects_page.ts`)

### U-4 The project page

Files: `apps/clubhouse-web/src/app/remove_dialog.ts`, `apps/clubhouse-web/src/app/project_page.ts`, `apps/clubhouse-web/src/styles.scss`
Depends on: U-2

- [x] T-9 [AC-2] Check a repository's name before sending, showing "A repository's name has 1 to 200 characters." in the form's alert, the form marked `novalidate` (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-10 [AC-3] Show "An email address is text, one @, text, with no space, and at most 254 characters." in the form's alert where the address fails the page's check (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-11 [AC-3] Check an address before sending by the server's own rule: the trimmed value in lower case, at most 254 in length, matching the server's expression (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-12 [AC-11] Delete the private `focusOn`, importing the shared one (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-13 [AC-6] [AC-9] Add the dialog that names what would be removed, with Cancel and Remove, as an alert dialog with focus on Cancel (`apps/clubhouse-web/src/app/remove_dialog.ts`)
- [x] T-14 [AC-6] Open the dialog from `remove()`, changing nothing yet (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-15 [AC-7] Remove what was named once the dialog has closed confirmed, only where the visit noted before opening is still the page's, with focus then on the section's heading (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-16 [AC-8] Remove nothing when the dialog closes otherwise, with focus on the Remove button pressed, or on the section's heading where that button is gone (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-17 [AC-8] Close an open dialog as declined when the page is destroyed (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-18 [AC-6] Look at the dialog in the page's two colour schemes, adding a rule for it or recording in the build's summary that none is needed (`apps/clubhouse-web/src/styles.scss`)
- [x] T-22 [R-2] Leave the focus where it is while the dialog asks, moving it to the page's heading once the dialog has closed, where loading the project again failed meanwhile (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-23 [R-7] Rename `taken` and `notTaken` to `fits` and `doesNotFit` (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-24 [R-9] Correct the comment on where the dialog gives the focus back (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-25 [R-10] Tie the dialog's sentence to it as its description (`apps/clubhouse-web/src/app/remove_dialog.ts`)
- [x] T-26 [R-12] Send no removal where the dialog is confirmed after loading the project again failed while it asked (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-28 [R-17] Draw the alert that loading failed again once the dialog has closed, where it failed while the dialog asked (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-29 [R-22] Say in the status line that an item was not removed where Remove is confirmed after loading the project again failed while the dialog asked (`apps/clubhouse-web/src/app/project_page.ts`)
- [x] T-30 [R-25] Clear the line that an item was not removed in one place, once the project loads again (`apps/clubhouse-web/src/app/project_page.ts`)

### U-5 The sign-in page

Files: `apps/clubhouse-web/src/app/sign_in_page.ts`
Depends on: U-2

- [x] T-19 [AC-11] Put focus on the heading with `focusOn` when the way of signing in loads after "Try again" (`apps/clubhouse-web/src/app/sign_in_page.ts`)
