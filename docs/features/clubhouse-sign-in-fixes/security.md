# Clubhouse sign-in fixes — security review

Read from the bodies of the files this change touches: `project/ProjectStore.kt` (`PERSON_NAMED`, `addPerson`), `access/AccessRules.kt` (who may reach `/api/projects/**`, unchanged), `README.md`, and the page's `heading_focus.ts`, `remove_dialog.ts`, `project_page.ts`, `projects_page.ts` and `sign_in_page.ts`. The tests added were read for what they show of refusals. Nothing in the sign-in itself, its cookies or its sessions was changed; their review is in `docs/features/clubhouse-company-sign-in/security.md`.

## Threat model

What an attacker could want from this change: to learn who is in a project, to change a project's people or repositories without being allowed to, to get markup or script into the page through a name shown in the new dialog or status lines, or to make an administrator remove something they did not mean to.

| Input                                                                            | Who controls it                                                                                      | What controlling it gains                                                                                                                                                                    |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/projects/{id}/people` with an address already named                   | A signed-in administrator only (`AccessRules.kt:182`); anyone else gets 403 before the store is read | A 409 saying the person is named. An administrator can see the project's people already, so nothing new is learned                                                                           |
| A project name, repository or address typed in the page                          | The person at the page                                                                               | What the page says before sending. The server checks every value again and refuses with 400, so the page's checks can be skipped without gaining anything                                    |
| An item's name shown in the dialog's title and sentence, and in the status lines | Whoever added it: an administrator                                                                   | Text only. Angular writes it by interpolation (`remove_dialog.ts:34, 37`, `project_page.ts`), which escapes it. No `innerHTML`, `bypassSecurityTrust…` or `DomSanitizer` is used in the page |
| The dialog's answer                                                              | The person at the page                                                                               | Remove is sent only on an explicit confirmation, for the project that was shown when it was asked, and not where loading the project failed while it asked                                   |
| `server.servlet.session.timeout`                                                 | The operator                                                                                         | How long an idle session lasts. The README now says what Spring does with it: whole minutes, one at least, 0 or less meaning none                                                            |

Trust boundaries crossed: browser to server, for the project routes, which take the session cookie and the page's token as before. No new route, setting, cookie, stored column or dependency was added.

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                                                                                       | Result         |
| ----------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| A01 Broken Access Control                 | yes      | `/api/projects` and `/api/projects/**` need the administrator's authority (`AccessRules.kt:182`), checked before `ProjectStore` is called. The new 409 is reached only by an administrator. Tests: `ProjectsTest` refuses a member with 403 and changes nothing                                                                                      | pass           |
| A02 Security Misconfiguration             | yes      | No setting was added or changed. The README's sentence on the session limit was checked against Spring Boot's rounding (`Math.max(timeout.toMinutes(), 1)`, 0 or less meaning none)                                                                                                                                                                  | pass           |
| A03 Software Supply Chain Failures        | no       | No dependency, version or lock file was changed by this run; `MatDialog` comes from `@angular/material`, already a dependency at its locked version                                                                                                                                                                                                  | not applicable |
| A04 Cryptographic Failures                | no       | No secret, key, token or random value is made, kept or compared by this change                                                                                                                                                                                                                                                                       | not applicable |
| A05 Injection                             | yes      | The duplicate check passes the project and the address as named parameters (`ProjectStore.kt:163-168`). Names reach the page only through Angular interpolation; a search found no raw HTML writes                                                                                                                                                   | pass           |
| A06 Insecure Design                       | yes      | Remove asks first, in an alert dialog whose first focus is Cancel; nothing is sent on Cancel, Escape, the page being left, another project being shown, or the project failing to load while it asked. The limits of 200 projects, 200 repositories and 500 people are unchanged, and the duplicate is refused before the count, under the same lock | pass           |
| A07 Authentication Failures               | yes      | The idle limit of a session was observed on a running server (`IdleSessionOnARunningServerTest`): a caller idle past the limit gets 401. No part of signing in changed. The limit of rate on beginning and returning a sign-in is out of scope (SEC-1 of the earlier review)                                                                         | pass           |
| A08 Software or Data Integrity Failures   | yes      | Adding a person is one transaction: the check, the count, the insert and the row in the record of use. A refused add writes nothing (tests compare the record of use and the project exactly)                                                                                                                                                        | pass           |
| A09 Security Logging & Alerting Failures  | yes      | A refused duplicate writes no row in the record of use, as a refused repository already listed writes none. The wording of the criterion on a refused sign-in was changed; the code was left as it is                                                                                                                                                | pass           |
| A10 Mishandling of Exceptional Conditions | yes      | A failed add or removal shows its refusal and keeps what was typed. A project that fails to load while the dialog asks sends nothing, draws the alert again once the dialog has closed so it is read, and says that the item was not removed                                                                                                         | pass           |

## Scans

| Tool     | Command                                                                                            | Exit code | Findings                                   |
| -------- | -------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------ |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none: 291 rules on 1,566 files, 0 findings |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none at HIGH or CRITICAL                   |
| gitleaks | `gitleaks dir .`                                                                                   | 0         | none: about 110 MB scanned, no leaks found |

The gate's first run of Trivy failed while mine was running: both tried to replace Trivy's database file at the same moment, and Windows refused the one whose file was open. That was not a finding; Trivy run alone exits 0.

## Findings

| ID    | Severity | OWASP    | CWE     | Where                    | Problem                                                                                                                            | Resolution                |
| ----- | -------- | -------- | ------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| SEC-1 | Medium   | A06, A07 | CWE-770 | `access/` sign-in routes | Beginning and returning a sign-in have no limit of rate; this was found by the earlier review and is out of scope here by the goal | Left for a run of its own |

No finding was introduced by this change.

## Verdict

pass: no Critical or High finding is open, and every scanner exits 0.
