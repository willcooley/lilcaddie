# Company sign-in — accessibility check

Checked against WCAG 2.2 level AA, in headless Chrome, against two running servers built from this change: one with company sign-in set, served by a stand-in identity provider on this machine, and one with keys only. A helper that wrote none of the page drove the browser; I read its report, its summary of the raw results and a sample of its pictures. No screen reader was run: "announced" below means the text sits in an alert or status region of the accessibility tree.

## Scope

38 states, each opened in the dark and the light scheme. Everything was typed and pressed by keyboard; the data is made up.

| Area                         | States                                                                                                                                                                                                    | How reached                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Sign-in page, company        | plain; `/?sign-in=refused`; `/?sign-in=no-verified-email`; the same reached for real through the provider with an unverified address; the server not answering; after signing out                         | The address; the provider; `/api/session` blocked in the browser |
| Header                       | name, Projects (an administrator only), Sign out                                                                                                                                                          | In every signed-in state                                         |
| Projects page, administrator | empty; empty name; a name too long; a project made; a name that exists (409); a list of three; the list not loading                                                                                       | The Projects link; the form by Enter and by Space                |
| Project page, administrator  | empty; a repository added; one already listed; an address the browser refuses; one the server refuses; a person added; a person already listed; a repository removed; full; a project that does not exist | A link in the list; `/projects/no-such-project`                  |
| Checkouts page               | an administrator with none and with rows; a member with their projects' three checkouts and not the fourth; a member whose project has no checkout; a person in no project                                | Signing in as each                                               |
| Not allowed (403)            | a member at `/projects` and at a project's address; a reader by key at `/projects`                                                                                                                        | The address                                                      |
| Keys server                  | sign-in plain and with a wrong key; checkouts as administrator and reader; projects empty and listed; a project                                                                                           | The key typed into the field                                     |

Twenty of these were also measured at 320 pixels wide, with Chrome's text size at 200%, and with both.

## Automated checks

| Tool                                                                | Command                                                                                             | Screens                                | Standard    | Exit code | Violations |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------- | ----------- | --------- | ---------- |
| axe-core (the page's own copy in `apps/clubhouse-web/node_modules`) | `node check.mjs` in the scratch folder, tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` | the 38 states, dark and light: 76 runs | WCAG 2.2 AA | 0         | none       |

axe left `color-contrast` undecided on the empty fields ("no value", "overlapped by another element"); those were measured by hand, below.

## Keyboard

| Screen                     | Reached everything | Order follows the screen | Focus always visible                               | No trap                                                                         | Result                    |
| -------------------------- | ------------------ | ------------------------ | -------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------- |
| Sign-in (company and keys) | yes                | yes                      | yes: 3px outline, 10.92 to 1 dark, 6.17 to 1 light | none; a refusal puts focus on the heading, a wrong key leaves it in the field   | pass, with A11Y-2         |
| Header                     | yes                | yes                      | yes                                                | none; Sign out lands on the heading "Sign in"                                   | pass                      |
| Projects                   | yes                | yes                      | yes                                                | none; making a project leaves focus where it was                                | pass, with A11Y-1, A11Y-2 |
| Project                    | yes                | yes                      | yes                                                | none; Remove puts focus on the section's heading; adding leaves it in the field | pass                      |
| Checkouts                  | yes                | yes                      | yes                                                | none                                                                            | pass                      |
| Not allowed                | yes                | yes                      | yes                                                | none; "Try again" keeps focus when it fails again                               | pass, with A11Y-3         |

Shift+Tab reversed the order in every state walked (35 of the 38); Enter and Space worked the buttons, Enter the links, Enter in a field sent the form.

## Names and structure

| Screen                 | What I read from the accessibility tree                                                                                                                                                                                   | Result                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Every page             | Language `en`; a title of its own ("Sign in – Clubhouse", "Checkouts – Clubhouse", "Projects – Clubhouse", "Project – Clubhouse"); one level-1 heading, then level 2 only; banner, main and a navigation named "Way back" | pass, with A11Y-6         |
| Sign-in                | Each refusal, the wrong key and "the server did not answer" are alerts; the Key field has its label and is required                                                                                                       | pass                      |
| Projects               | The table keeps its rows, column headers and cells, also as cards at 320; Name has its label, hint and is required; the server's refusals are alerts; a project made says nothing                                         | A11Y-1, A11Y-5            |
| Project                | Repositories and people are lists of items; each Remove button is named with what it removes; "… was added" and "… was removed" are statuses; refusals are alerts                                                         | pass, with A11Y-5         |
| Not allowed, not found | "You are signed in, but may not do this." and "No project is held under this id." are alerts                                                                                                                              | pass, with A11Y-3, A11Y-7 |

Every button's and link's name equals the words shown on it, in all 38 states.

Measured beside these: the lowest contrast of any text is 7.74 to 1 dark and 6.16 to 1 light; of a field's or outlined button's edge, 5.84 dark and 4.27 light. At 320 wide and at 200% text nothing scrolls sideways, is cut off or overlaps. Every new button is 40 high; the header and way-back links are 24 high; a project's name in the table is 21 high with 28 or more of room to itself, which the standard allows. Nothing is told by colour alone.

## Findings

| ID     | Severity | WCAG         | Where                                                         | Problem                                                                                                                             | Resolution                                                           |
| ------ | -------- | ------------ | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| A11Y-1 | Medium   | 4.1.3        | Projects page, "Make a project"                               | A project made adds a row and empties the field; no status says so and focus does not move, so a screen reader's user hears nothing | Open: a status line, as the project page has for adding and removing |
| A11Y-2 | Medium   | 2.4.3        | "Try again" on the sign-in page and the projects list         | Where the second try succeeds the button goes and focus falls to the body                                                           | Open: move focus to the page's heading                               |
| A11Y-3 | Low      | 4.1.3        | "Try again" on a missing project and on the not-allowed pages | The alert is the same element with the same words, so a second failure is not announced and nothing is seen to change               | Open                                                                 |
| A11Y-4 | Low      | 3.3.3        | The forms, on the server's 400                                | The words shown are the server's own, about a JSON object and bytes                                                                 | Open: say it in the field's terms                                    |
| A11Y-5 | Low      | 3.3.1, 1.3.1 | Name, Repository, Email address, Key                          | After the server refuses, the field is not marked invalid and not tied to the alert                                                 | Open                                                                 |
| A11Y-6 | Low      | 2.4.2        | Project page                                                  | The title is "Project – Clubhouse" for every project                                                                                | Open: put the project's name in it                                   |
| A11Y-7 | Low      | 3.3.3        | `/projects` as a member or a reader                           | "You are signed in, but may not do this." with a "Try again" that can only fail, and no word on who may                             | Open                                                                 |

Not checked: no screen reader was run; Chrome's own bubbles for an empty or malformed field do not show in a headless picture (their words and the focus were read instead); the notice that signing in needs HTTPS and the header's alert after a failed sign-out were not produced; zoom of the page at 200% (text size was), forced colours, reduced motion and hover were not measured; one browser only; the pages of a checkout and of a run were not opened, and this change does not alter them.

Seen and not a matter of accessibility: adding a person already listed, in other letter case, answers "… was added to this project." where a repository already listed gets an error. The verification phase looks at it.

## Verdict

pass: axe-core reports no violation in any of the 76 runs and exits 0, and no Critical or High finding is open; two Medium and five Low findings are open, all about what is said after an action.
