# The run's record travels with its commits — security review

## Threat model

The change lets a commit name a run, keeps a run's record in git, and lets
anyone check the record of the commits in a range. An attacker would want
one of three things from it: a commit shown as `verified` whose run never
passed its gates; a command of their own run on the machine that commits or
checks; or a write to the repository they could not otherwise make.

What the change reads, and who controls it:

- **The record under `refs/lilcaddie/runs/<run-id>`.** Anyone who can push
  to the repository, or whom the checker fetches from, controls it. It is
  the main untrusted input. It is read only after its size is asked (32
  megabytes at most), parsed by `parseBundle` (a schema, no cast), verified
  by `verifyBundle` against the approvers this repository enrolls, and its
  run id compared with the id claimed.
- **Commit messages in the range.** Whoever wrote the commits controls
  them. Only lines that are exactly `LilCaddie-Run: <a run id>` are taken,
  and the id goes through `isIdOf` before it is used to name a ref.
- **The range given to `bundle check`.** The person or the CI job. It is
  passed to git as one argument after `--end-of-options`, with no shell, and
  at most 1,000 commits are read.
- **The message file given to `claim add`.** git, when it runs the step. It
  must be inside the git folder and at most one megabyte, or nothing is
  done.
- **`--command` of `claim on`.** The person at the terminal; the command is
  human-only. It is written into a shell script that git runs at every
  commit.
- **A `prepare-commit-msg` already in the repository.** Whoever set the
  repository up. It is moved aside, kept, and run first.

Trust boundaries crossed: from a remote repository to the local one (the
record and the messages), and from lilcaddie to git's own hooks folder (the
first time lilcaddie writes there).

## OWASP Top 10

| Category                                  | Applies? | What I checked                                                                                                                                                                                                                                                                                                                                                        | Result                    |
| ----------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| A01 Broken Access Control                 | yes      | `claim on`, `claim off` and `bundle attach` are marked `humanOnly` in `claim.ts` and `bundle.ts`, so an agent's session is refused; `writeRecord` also refuses behind the sandbox's runner (`assertRecordsWritable`), tested. `claim add` and `bundle check` write nothing but the one message file git names.                                                        | No gap found              |
| A02 Security Misconfiguration             | yes      | Nothing is on until a person runs `claim on`; `bundle check` fails only on missing or invalid records unless `--strict` is given. The step is written with mode 0755 inside the git folder only; a hooks folder in the working tree is refused, tested.                                                                                                               | No gap found              |
| A03 Software Supply Chain Failures        | no       | No dependency is added or changed; `pnpm-lock.yaml` is untouched. Trivy finds nothing.                                                                                                                                                                                                                                                                                | Does not arise            |
| A04 Cryptographic Failures                | yes      | No new cryptography: the record is the existing bundle, and its hashes and signatures are checked by the existing `verifyBundle`. A record in which no person acted carries no signature, and is `verified` on its hashes alone.                                                                                                                                      | SEC-1                     |
| A05 Injection                             | yes      | Every git command is a list of arguments with no shell (`runGit`, `gitIn`); the range follows `--end-of-options` (a test gives `--output=OWNED` and no file appears); the ref name is built only from a parsed run id (a test gives `../heads/main`). Reasons printed to a terminal have control characters taken out. `--command` goes into a shell script unquoted. | SEC-2, SEC-3              |
| A06 Insecure Design                       | yes      | A claim is tied to its record by the commits the record names (`run.attached`); a commit the record does not name is `unnamed`, never `verified`. A record of another run under the claimed ref is `invalid`, tested.                                                                                                                                                 | No gap found beyond SEC-1 |
| A07 Authentication Failures               | no       | Nobody signs in; who approved is decided by the existing signatures.                                                                                                                                                                                                                                                                                                  | Does not arise            |
| A08 Software or Data Integrity Failures   | yes      | The record is parsed through a schema and verified before any field is believed; a changed event payload is `invalid`, tested. The ledger gets one new event kind and no change to the `events` table.                                                                                                                                                                | No gap found beyond SEC-1 |
| A09 Security Logging & Alerting Failures  | yes      | Attaching appends `run.attached` to the ledger in one transaction with nothing else changed. `claim add` is silent on purpose, so a commit is never held up; a claim that was not added is seen by `bundle check` as a commit that claims no run.                                                                                                                     | No gap found              |
| A10 Mishandling of Exceptional Conditions | yes      | A missing ref, a ref that is not a text, a record too large, one that does not parse and a range git cannot resolve each have an outcome and a test. `claim add` catches every failure and exits 0. If writing the step fails after the old one was moved, the old one is put back; no test brings that about.                                                        | No gap found              |

## Scans

| Tool     | Command                                                                                            | Exit code | Findings |
| -------- | -------------------------------------------------------------------------------------------------- | --------- | -------- |
| gitleaks | `gitleaks dir .`                                                                                   | 0         | none     |
| trivy    | `trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .` | 0         | none     |
| semgrep  | `semgrep scan --config p/default --error --metrics=off .`                                          | 0         | none     |
| semgrep  | the same with `--no-git-ignore`, on the 11 new source files git does not track yet, by name        | 0         | none     |

Semgrep reads only the files git tracks, so the second run covers the files
this change adds.

## Findings

| ID    | Severity | OWASP | CWE     | Where                                                | Problem                                                                                                                                                                                             | Resolution                                                                                                                                                                                                             |
| ----- | -------- | ----- | ------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-1 | Medium   | A04   | CWE-345 | `packages/core/src/engine/claims.ts` (`judgeRecord`) | A record in which no person acted has nothing signed, and anyone who can push a ref can write one whose hashes agree and which names any commits. `bundle check` shows those commits as `verified`. | Accepted, and said in the guide ("is `verified` on its hashes alone"). It is the existing meaning of a bundle that verifies. A repository that wants more gives its loops an approval gate. The owner should see this. |
| SEC-2 | Low      | A05   | CWE-78  | `packages/harness/src/git_claim.ts` (`claimLine`)    | The text given as `--command` is written into the step as it is, so shell characters in it are run by git at every commit.                                                                          | Accepted: only a person at a terminal can give it, on their own machine, and it is meant to be a command line. An agent's session cannot run `claim on`.                                                               |
| SEC-3 | Low      | A05   | CWE-150 | `packages/core/src/engine/claims.ts` (`invalid`)     | Control characters are taken out of a reason before it is shown; format characters that turn the direction of text are not, so a record could make one reason read oddly in a terminal.             | Accepted: they cannot move the cursor or clear the screen, and the outcome word beside the reason is lilcaddie's own.                                                                                                  |

## Verdict

pass: no finding is High or Critical, the scanners find nothing, and the three findings are accepted with their reasons; SEC-1 is the one the owner should read.
