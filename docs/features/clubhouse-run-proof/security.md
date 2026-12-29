# Fuller proof on the page of a run — security review

Read by the session that wrote the change: every line of its product code against f6e12f2.

## Threat model

An attacker could want to read what a run they may not see let through, to make a run look approved that nobody approved, to hide a waiver from a reader, or to keep the server busy with a record made for it.

| Input                                                       | Who controls it                            | What controlling it gains                                                       | What stands against it                                                                                                                                          |
| ----------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The events of a held record: kinds, times, actors, payloads | Whoever holds the key of a linked checkout | Names, reasons and approvals of their own choosing on the page of their own run | Read field by field (`textIn`, `parseWrittenTime`); what is of another kind is left out. The mark on the page says what is proved of the record and what is not |
| The size of those events                                    | The same                                   | A large answer, or much work at each visit                                      | A record has at most 20,000 events, read once. At most 200 acts, 2,000 characters a text, 300 a name and 20 paths an act are given                              |
| The checkout and the run in the address                     | Whoever is signed in                       | The acts of a run of somebody else's project                                    | `checkedFor` answers 404 before the record is read, as before                                                                                                   |
| The server's answer, as the page reads it                   | The server                                 | Text on the page                                                                | Parsed by the schema in `apps/clubhouse-web/src/app/clubhouse_api.ts`; written by React as text                                                                 |

Trust boundaries crossed: checkout to server, for what a record holds; server to browser, for what the answer holds. Neither has a new route.

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                          | Result         |
| ----------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| A01 Broken Access Control                 | yes      | No route is added. `acts` is a field of the answer of `GET /api/checkouts/{checkout}/runs/{run}`, made after `checkedFor` let the caller in; the same people already read the goal and the phases there | nothing found  |
| A02 Security Misconfiguration             | no       | No setting, header, port or container file is changed                                                                                                                                                   | not applicable |
| A03 Software Supply Chain Failures        | yes      | No manifest, lock file, Gradle file or workflow differs from f6e12f2                                                                                                                                    | nothing found  |
| A04 Cryptographic Failures                | yes      | How a record is sealed and marked is not touched. The change shows reasons and notes only of a record sent at the level `full`, since at `results` the checkout leaves them out                         | nothing found  |
| A05 Injection                             | yes      | No query, shell, file path or template takes a value of the record. The page uses no `innerHTML`, no `dangerouslySetInnerHTML` and makes no link from a value                                           | nothing found  |
| A06 Insecure Design                       | yes      | Every list and text has a limit, and the page says when it shows less than there is. A record that cannot be read gives `null` and the words "is not known", never an empty list                        | nothing found  |
| A07 Authentication Failures               | no       | Sign-in, sessions and keys are not touched, and nothing new is asked of them                                                                                                                            | not applicable |
| A08 Software or Data Integrity Failures   | yes      | The names beside an approval come from the record and not from the server                                                                                                                               | SEC-1          |
| A09 Security Logging & Alerting Failures  | no       | Nothing is logged by this change, and it adds no action that would need to be                                                                                                                           | not applicable |
| A10 Mishandling of Exceptional Conditions | yes      | A check that does not say whether it is required counts as required, so a failure is never softened by a missing field. A time that cannot be read is left out                                          | nothing found  |

## Scans

| Tool     | Command                                                                                            | Exit code | Findings          |
| -------- | -------------------------------------------------------------------------------------------------- | --------- | ----------------- |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none, 2,133 files |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none              |
| gitleaks | `gitleaks dir .`                                                                                   | 0         | none              |

Semgrep reads only files in git, and four new files of this change are not in it yet. Copied out and scanned with the same rules (`semgrep scan --config p/default --error --metrics=off --no-git-ignore`): exit 0, no findings, 4 files read.

## Findings

| ID    | Severity | OWASP | CWE      | Where                           | Problem                                                                                                                                                     | Resolution                                                                                                                                                            |
| ----- | -------- | ----- | -------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A08   | CWE-345  | `RunActs.kt`, `writerOf`        | The name beside an approval is the one the checkout wrote. Whoever holds the checkout's key can write any name, and the server matches it to nobody.        | Left as it is: the server has nothing to match it with. `apps/clubhouse-api/README.md` says so. The page says what "verified" proves, and does not say this of names. |
| SEC-2 | Low      | A05   | CWE-1007 | `run_acts.tsx`, `Circumstances` | A name with a character that turns the direction of writing could make the rest of its line read in another order. The goal of a run can do the same today. | Open. It changes how a line looks and runs nothing.                                                                                                                   |

## Verdict

pass: every scanner exits 0, and no Critical or High finding is open. SEC-1 and SEC-2 are Low.
