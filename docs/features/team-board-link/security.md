# A piece of work names where it came from — security review

## Threat model

What an attacker could want: to get text of their own in front of an
agent as work to do, or to make the record say a piece came from
somewhere it did not. An issue's title and body can be written by anyone
who can open an issue, so a linked piece is the first piece of work whose
goal may be a stranger's.

What the change reads, and who controls it:

- **A link** (`source`, `external`, `seenHash`) given to
  `Engine.addLinkedWork`. In this step no command and no tool calls it,
  so only code in the engine's own process supplies one; the next step's
  sync will, from GitHub's answer. It is parsed by `workLinkSchema`
  before anything is written: a fixed source, a name of at most 200
  characters matching `owner/name#number`, a hash of 64 hexadecimal
  digits.
- **The `work.added` payload**, read back from the store by the
  conformance check. Whoever can write the store's file controls it. It
  is parsed by `workAddedSchema`, never cast, and a payload that does not
  parse counts as a piece that differs.
- **The three new columns**, read from the store by `work list`, the
  agent's `work_list` and the dashboard. The same writer controls them.
  The name is shown through `oneLine` in the two lines of text, and as a
  text node in React on the page; it is never made into a link, a path,
  a query or a command.
- **`work add` and `work_propose`**, which an agent can call. Their input
  schema is unchanged and strict at the command line; the tool drops keys
  it does not know. Neither can name an issue.

Boundaries crossed: process to store, both ways. No network, no other
program, no file path made from input. Nothing here reads GitHub.

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                            | Result                                                                                                                      |
| ----------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| A01 Broken Access Control                 | yes      | Who can add a linked piece, and whether it can be taken without a person. `addLinkedWork` has no caller outside the engine; `addWork` makes any piece with a link `proposed` whatever its caller says; claiming a proposed piece is refused; `work accept` is human-only. | Holds, with tests for each. That no command calls `addLinkedWork` is held by reading, not by a test.                        |
| A02 Security Misconfiguration             | no       | The change adds no setting, no flag, no file of configuration and no default that opens anything; the new column's default is `local`.                                                                                                                                    | Nothing to find.                                                                                                            |
| A03 Software Supply Chain Failures        | no       | `git diff` of every `package.json`, `pnpm-lock.yaml` and `pnpm-workspace.yaml`: unchanged. No dependency is added or upgraded.                                                                                                                                            | Nothing to find. Trivy reports none.                                                                                        |
| A04 Cryptographic Failures                | no       | The seen hash is a value kept and compared, checked only for its form. The change makes no hash, key, signature or random value.                                                                                                                                          | Nothing to find.                                                                                                            |
| A05 Injection                             | yes      | Every query the change adds is drizzle's builder with bound values (`eq`, `gt`, the insert). The name reaches a terminal line through `oneLine` and a page as a React text node. It reaches no shell, path, template or HTML string.                                      | Holds.                                                                                                                      |
| A06 Insecure Design                       | yes      | Limits and trust. The name is at most 200 characters; the conformance check reads 10,000 pieces at a time and keeps five ids; a linked piece waits for a person because its text may be a stranger's; `oneLine` keeps a goal on one line in what an agent reads.          | Holds. One issue, one piece is held for names in one case by `addWork`; the index compares the name as written (see SEC-2). |
| A07 Authentication Failures               | no       | The change adds no sign-in, session, token or identity, and touches none.                                                                                                                                                                                                 | Nothing to find.                                                                                                            |
| A08 Software or Data Integrity Failures   | yes      | The row and its event are written in one immediate transaction; the tenth conformance check compares each row's three columns and its id with its own event, counts a missing event as differing, and reads every piece.                                                  | Holds, with tests of a changed column, a row pointed at another piece's event, a missing event and the 10,001st piece.      |
| A09 Security Logging & Alerting Failures  | yes      | Adding a linked piece appends `work.added` with the actor, the source, the name and the hash. A refusal writes nothing and says which piece has the issue. No secret is in a message: the goal passes `withoutSecrets` as before.                                         | Holds.                                                                                                                      |
| A10 Mishandling of Exceptional Conditions | yes      | Every refusal is thrown before the event is appended; a failure inside the transaction rolls both writes back; a payload that will not parse fails the check and is not skipped; nothing is caught and ignored except a parse failure, which is counted as differing.     | Holds.                                                                                                                      |

## Scans

| Tool     | Command                                                                                            | Exit code | Findings                                                               |
| -------- | -------------------------------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------- |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none, after SEC-1; 8 before it, all in lines this change did not write |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none                                                                   |
| gitleaks | `gitleaks dir .`                                                                                   | 0         | none                                                                   |

## Findings

| ID    | Severity | OWASP | CWE | Where                                                                                                                               | Problem                                                                                                                                                                                                                                                                                          | Resolution                                                                                                                                                                                                                                                                                            |
| ----- | -------- | ----- | --- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Low      | A05   | —   | `packages/harness/src/hooks.ts:397` to `:412` (6), `site/index.html:23`, `site/docs.html` by `packages/viewer/src/docs/site.ts:363` | Semgrep's `detect-non-literal-regexp` on six patterns built from a name that is a constant of the code, and `missing-integrity` on two canonical links, from which a browser fetches nothing. All eight are in lines as they are on `develop`; none is this change's. They made the scan exit 1. | False positive. Suppressed on each line with `nosemgrep` and the reason beside it, in the words the branch `feat/edit-checks-waivers-detector` already has for the same lines, so the two merge as one text. These files are outside this step's plan; the owner should know they are in this change. |
| SEC-2 | Low      | A06   | —   | `packages/core/drizzle/0013_work_source.sql:4`                                                                                      | The unique index compares an issue's name as written. A writer that goes round `addWork` could store `Acme/App#12` beside `acme/app#12`. Such a writer already has the store's file, and the conformance check reports a row that differs from its event.                                        | Accepted, and said in both READMEs. `addWork` lower-cases the name itself.                                                                                                                                                                                                                            |

## Verdict

pass: no Critical or High finding is open, and semgrep, trivy and gitleaks each exit 0.
