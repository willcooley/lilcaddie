# Ticket hand-off — security review

Read by the session that wrote the change: every line of its product code against 3065dcb.

## Threat model

An attacker could want to read tickets of a project that is not theirs, to have an agent on somebody's machine do what a ticket says, to have a machine send its tickets or key to another server, or to keep the server busy.

| Input                                      | Who controls it                            | What controlling it gains                                            | What stands against it                                                                                                                                                                                                     |
| ------------------------------------------ | ------------------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The body of `POST /api/ticket-readings`    | Anyone who can reach the server            | Work for the server; a ticket's words, if the proof could be made up | 4 KiB at most, 60 a minute of an address that has not proved who it is, an Ed25519 signature of a linked checkout over the exact message, its own message type, the server's address and a time within 5 minutes           |
| The ticket's key in that message           | Whoever holds the key of a linked checkout | The words of a ticket of another project                             | The query joins the ticket's project, its repositories and the checkout's own, and leaves out a revoked checkout. Every other ticket is answered 404 in the words for one that does not exist                              |
| A message seen on its way                  | Whoever can read the traffic               | The same reading again, for 5 minutes                                | HTTPS, which an address off this machine must have. The answer would travel the same way                                                                                                                                   |
| The server's answer, as lilcaddie reads it | The linked server                          | Text that is kept and shown to an agent                              | Parsed, held to 200 and 10,000 characters and to the key asked for; secrets and unseen characters taken out; 5 seconds at most; the body has the limit that every answer of a server has                                   |
| The title and description                  | Whoever may write a ticket in the project  | An agent on another person's machine reads them                      | Every line is quoted under a sentence that they approve and permit nothing; no gate passes by them; the start names where they came from. What the agent does with them is held only by the harness and the sandbox: SEC-1 |

Trust boundaries crossed: checkout to server, for the new route; server to checkout, for the words; person to agent, for what the words say.

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                | Result        |
| ----------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| A01 Broken Access Control                 | yes      | The route is one of three open to checkouts, and gives nothing before the signature is verified. The ticket is found only through the checkout's own repository, in one query. Tried against the real server: another project's ticket, a revoked checkout, a wrong signature | nothing found |
| A02 Security Misconfiguration             | yes      | The level is `off` until a person chooses one, and at `off` nothing is asked. No setting, header or port is added. The route is without the CSRF check as the two beside it are: it takes no cookie as proof                                                                  | nothing found |
| A03 Software Supply Chain Failures        | yes      | No manifest, lock file, Gradle file or workflow differs from 3065dcb                                                                                                                                                                                                          | nothing found |
| A04 Cryptographic Failures                | yes      | The checkout's key signs a message of a type of its own, so one signed to link or to send is no reading, and a reading is neither. The key does not leave the machine                                                                                                         | nothing found |
| A05 Injection                             | yes      | The number and the checkout are bound parameters. The page writes the key as text. A text for the terminal has its control characters taken out                                                                                                                               | nothing found |
| A06 Insecure Design                       | yes      | Words written by people reach an agent, which is what was asked for                                                                                                                                                                                                           | SEC-1, SEC-2  |
| A07 Authentication Failures               | yes      | A failed proof counts against the address and is logged with it; the answers for no checkout, a revoked one and a wrong signature are the same                                                                                                                                | nothing found |
| A08 Software or Data Integrity Failures   | yes      | The words are kept in `run.started`, which the ledger's chain covers. They are read back through a schema, and words that cannot be read take nothing from the key                                                                                                            | nothing found |
| A09 Security Logging & Alerting Failures  | yes      | A refused reading is logged with the address and the reason, never the body                                                                                                                                                                                                   | nothing found |
| A10 Mishandling of Exceptional Conditions | yes      | Each way a reading can fail ends as "not read" with its reason; without a goal nothing is started. An error that is not lilcaddie's own is not swallowed                                                                                                                      | nothing found |

## Scans

| Tool     | Command                                                                                            | Exit code | Findings          |
| -------- | -------------------------------------------------------------------------------------------------- | --------- | ----------------- |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none, 2,152 files |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none              |
| gitleaks | `gitleaks dir .`                                                                                   | 0         | none              |

Semgrep reads only files in git, and five new code files of this change are not in it yet. Copied out and scanned with the same rules and `--no-git-ignore`: exit 0, no findings, 4 files read. The fifth, a Kotlin test, is left out by Semgrep's own list of what to skip.

## Findings

| ID    | Severity | OWASP | CWE      | Where                                                 | Problem                                                                                                                                                                                                               | Resolution                                                                                                                                                    |
| ----- | -------- | ----- | -------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Medium   | A06   | CWE-1427 | `packages/core/src/engine/describe.ts`, `ticketLines` | Whoever may write a ticket in a project that lists the repository writes text that an agent reads. Quoting it and saying that it approves nothing lowers the chance that the agent obeys it, and does not rule it out | Open, and part of what was asked for: the owner chose that the checkout reads the ticket. Said under "Known holes" in `docs/THREAT_MODEL.md` and in the guide |
| SEC-2 | Low      | A06   | CWE-1427 | `packages/core/src/engine/catch_up.ts`                | A ticket's title that became the goal is shown by `lilcaddie brief` as every goal is: on one line, and without the sentence that people wrote it. It is at most 200 characters                                        | Left as it is: a goal has always been somebody's words. With `--json` it is marked as not to be trusted                                                       |

## Verdict

pass: every scanner exits 0, and no Critical or High finding is open. SEC-1 is Medium and written down as a known hole.
