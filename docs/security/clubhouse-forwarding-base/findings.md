# Clubhouse forwarding base — findings

## Summary

Thirteen findings: none Critical, none High, six Medium, seven Low. The
scanners reported nothing; every finding comes from the manual review, and
three were confirmed by calling the verifier on bundles written by hand.

The most serious is **SEC-1**: a bundle proves that its events agree with each
other, not that they are the events that happened. A bundle written from
nothing verifies where no approver is enrolled, and an event can be removed
from a real one without the verifier noticing (SEC-2). For lilcaddie today,
where a person checks a run exported from a checkout they trust, that is a
limit the documents already state. For Clubhouse it is the claim the product
is sold on, so SEC-1, SEC-2 and SEC-6 are what F-1 must settle before a proof
page can say "verified".

Severity is rated for lilcaddie as it runs today, on one person's machine.
Where a finding weighs more once the code sits on a shared server, the finding
says so.

Three Medium findings can be fixed in this run without changing what a record
is: SEC-3, SEC-4 and SEC-5. Three need a decision about the design of the
record or of export, and with it the owner's word on where they are fixed:
SEC-1, SEC-2 and SEC-6.

## Findings

- **SEC-1** Medium · A08 Software or Data Integrity Failures · CWE-345 ·
  `packages/core/src/engine/bundle.ts:181-193`
  A bundle with no signatures verifies. An unsigned event of a kind only a
  person may make counts as a problem only when the verifier has at least one
  approver enrolled. With none, a bundle written from nothing, holding an
  `approval.granted` in any name, returns `ok: true` with `unsigned: 1`. Event
  hashes need no key, so anyone can make a chain that is consistent. Weighs
  High on a shared server that shows the verdict to people who did not make
  the bundle.
  Source: manual review, confirmed by test. Fix: let the verdict say what was
  proved, not only that nothing was wrong: "consistent" apart from "approved
  by an enrolled key", and a way for a caller to require signatures. Bind a
  bundle to the checkout that made it (SEC-6). Threats: TM-10, TM-14, TM-15,
  TM-44.

- **SEC-2** Medium · A08 Software or Data Integrity Failures · CWE-345 ·
  `packages/core/src/engine/bundle.ts:171-180`
  An event can be left out of a bundle. Linkage is checked only between events
  whose numbers are consecutive, and a run's events seldom are, because other
  runs and activity share the ledger. Removing the event of a failed gate from
  an exported file left `ok: true`. Whoever handles the file between export
  and verification can do it; they need no access to the checkout.
  Source: manual review, confirmed by test. Fix: give a run's events a chain
  of their own, so that each names the run's event before it and a gap shows.
  That changes what an event holds, which is the owner's decision. Threats:
  TM-13.

- **SEC-3** Medium · A09 Security Logging & Alerting Failures · CWE-532 ·
  `packages/core/src/engine/records.ts:150-191` and `:208-232`
  Secrets are not removed from two kinds of recorded text. Evidence, goals,
  notes, memory, waiver reasons and prompts pass through `withoutSecrets`; a
  decision's question, choice, options and rationale, and an output's value,
  do not. An agent writes both, and both are in every bundle.
  Source: manual review. Fix: pass a decision's four text fields, and an
  output's value when it is a string, through `withoutSecrets` before the
  event is written, as `addEvidence` does at `records.ts:94-98`. Threats:
  TM-2.

- **SEC-4** Medium · A10 Mishandling of Exceptional Conditions · CWE-674 ·
  `packages/core/src/engine/bundle.ts:117-142`
  A hostile bundle is not refused cleanly. A payload nested 200,000 deep, far
  under the size limit, makes verification throw `RangeError: Maximum call
stack size exceeded` instead of an error that says the file is not a bundle.
  The 32 MiB limit is in the command (`apps/cli/src/commands/bundle.ts:50`),
  so any other caller of `parseBundle` has none. A `__proto__` key added to a
  payload is dropped without a word and the bundle verifies, so two different
  files have the same digest. Weighs more on a server that verifies what
  checkouts send.
  Source: manual review, confirmed by test. Fix: in `parseBundle`, refuse
  text over `MAX_BUNDLE_BYTES`, refuse a payload deeper than a small fixed
  depth or holding a `__proto__` key, and turn any other failure into
  `E_INVALID_INPUT`. Threats: TM-19, TM-20.

- **SEC-5** Medium · A08 Software or Data Integrity Failures · CWE-345 ·
  `packages/core/src/engine/bundle.ts:52-60`, `:200-209`
  The run's description is not tied to its events. Of the run's fields only
  "completed" is compared with the events; changing the goal, the loop and the
  loop's hash in the file left `ok: true`. The hash of the ledger head named
  in the bundle is compared with nothing.
  Source: manual review, confirmed by test. Fix: compare the run's loop and
  goal with what its `run.started` event holds
  (`packages/core/src/engine/runs.ts:121-136`), its start time with that
  event's time, and report a difference as a problem. Threats: TM-17.

- **SEC-6** Medium · A06 Insecure Design · CWE-346 ·
  `packages/core/src/engine/bundle.ts:50-63`
  Nothing says where a bundle came from. It names a run, not a checkout, a
  repository or a sender, and a checkout has no key. A server that receives
  bundles cannot tell one checkout from another, cannot refuse a record sent
  in another's name, and neither side can later show that a record was sent or
  received. Not a defect in lilcaddie today; a requirement of F-1.
  Source: threat model. Fix: a key per checkout, made when it is linked, that
  signs what it sends; the list of approvers used to verify travels with, or
  is pinned beside, the repository it belongs to. Threats: TM-42, TM-46,
  TM-47.

- **SEC-7** Low · A06 Insecure Design · CWE-200 ·
  `packages/core/src/engine/bundle.ts:85-91`, `:104-113`
  Export has one level and cleans nothing. Every event of the run but activity
  is sent as it was recorded; a secret recorded before a pattern existed, or
  of a shape no pattern knows (`packages/shared/src/redact.ts:34-76`), leaves
  with it. `bundle export --out` writes with the default file mode
  (`apps/cli/src/commands/bundle.ts:246-248`). The first half is F-2.
  Source: manual review. Fix: run the secret patterns again over each payload
  at export; give export levels, and a way to see what would be sent; write
  the file readable by its owner only. Threats: TM-1, TM-3, TM-8, TM-9, TM-11,
  TM-45.

- **SEC-8** Low · A08 Software or Data Integrity Failures · CWE-294 ·
  `packages/core/src/engine/engine.ts:491-512`
  A bundle can be imported twice, and an older bundle of a run after a newer
  one. The digest is recorded; nothing looks for an earlier import of the same
  run. By reading; not tested.
  Source: manual review. Fix: refuse a second import of the same digest, and
  say so when a run already imported arrives with a different one. Threats:
  TM-18.

- **SEC-9** Low · A02 Security Misconfiguration · CWE-209 ·
  `packages/viewer/src/server.ts:210-217`
  Error answers carry internals. Any failure is answered with the whole chain
  of error messages, with status 500 for the unexpected; the bundle command
  names full paths (`apps/cli/src/commands/bundle.ts:44`, `:51`). Harmless to
  the one person on their own machine; a leak on a shared server.
  Source: manual review. Fix: for a failure that is not a `LilCaddieError`,
  answer with a fixed sentence and keep the detail on the server's side.
  Threats: TM-21, TM-32.

- **SEC-10** Low · A07 Authentication Failures · CWE-598 ·
  `packages/viewer/src/server.ts:616-631`, `:877-881`
  The viewer's key is in the address it is opened with, and outside loopback
  it crosses the network in clear text. On loopback the redirect and
  `no-referrer` limit it to browser history and the terminal. With `--listen`,
  or a named host with a port, key and record travel over HTTP; with
  `--keep-key` the key never changes and the cookie lasts 30 days. Buttons are
  off in all three cases (`apps/cli/src/commands/view.ts:124-131`), and a
  warning is printed.
  Source: manual review. Fix: none proposed for lilcaddie beyond what it
  warns of. Clubhouse must not reuse this scheme: sessions from sign-in, TLS
  only, nothing secret in an address. Threats: TM-26, TM-27.

- **SEC-11** Low · A01 Broken Access Control · CWE-306 ·
  `packages/viewer/src/server.ts:482-513`
  A program on the same machine that learns the key can press the buttons. A
  request to act is told from the page's only by headers any program can send.
  Acting is switched off when an agent's environment marker is set
  (`packages/shared/src/env.ts:157-163`), which the code calls a heuristic. A
  signing key with a passphrase closes it, and is optional.
  Source: manual review. Fix: none proposed here; the passkey approval
  already built is the answer, and the dashboard could say so where a key has
  no passphrase. Threats: TM-24, TM-29.

- **SEC-12** Low · A09 Security Logging & Alerting Failures · CWE-778 ·
  `packages/viewer/src/server.ts:494-505`, `:582-587`, `:618-635`
  The viewer logs nothing and limits nothing. A wrong key, a refused host and
  a refused request to act leave no trace, and there is no limit on requests
  beyond 32 watchers and the time limits. Enough on one machine; short of
  ASVS level 2 (16.3.1 to 16.3.3, 2.4.1) on a shared server.
  Source: manual review. Fix: for Clubhouse, log failed sign-in, refused
  access and failed verification, and limit requests per caller. Threats:
  TM-31, TM-33, TM-48.

- **SEC-13** Low · A06 Insecure Design · CWE-451 ·
  `packages/viewer/src/web/markdown.ts:183-214`
  Agent-written text can imitate the product's own marks. Nothing sets apart
  "✓ passed", "Approved by …" or `[redacted:…]` when an agent wrote them, and a
  link to another site looks like any other link. Script cannot run, so this
  misleads a reader and does not attack the browser. Which components draw
  recorded text beside the page's own verdicts was not read one by one.
  Source: threat model and manual review. Fix: draw recorded text in a frame
  that names its author, never in the style of a verdict, and mark links that
  leave. A requirement of F-4. Threats: TM-6, TM-7, TM-38, TM-39.

## Threats

| Threat | Answered by                                                                                                                                                                 |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TM-1   | SEC-7                                                                                                                                                                       |
| TM-2   | SEC-3                                                                                                                                                                       |
| TM-3   | SEC-7. No pattern can stop a secret that was deliberately disguised; said in the finding                                                                                    |
| TM-4   | Mitigated: every repeat in a pattern is bounded and at most 200,000 characters are scanned, `packages/shared/src/redact.ts:23-26`, `:34-76`                                 |
| TM-5   | Mitigated: text past the limit is dropped, not kept, `packages/shared/src/redact.ts:86-89`                                                                                  |
| TM-6   | SEC-13                                                                                                                                                                      |
| TM-7   | SEC-13 for how it is shown. That a check passed is decided by gates, outside the target                                                                                     |
| TM-8   | SEC-7                                                                                                                                                                       |
| TM-9   | SEC-7                                                                                                                                                                       |
| TM-10  | SEC-1                                                                                                                                                                       |
| TM-11  | SEC-7                                                                                                                                                                       |
| TM-12  | Mitigated: every event's hash is recomputed from its content, `packages/core/src/engine/bundle.ts:157-167`                                                                  |
| TM-13  | SEC-2                                                                                                                                                                       |
| TM-14  | SEC-1                                                                                                                                                                       |
| TM-15  | SEC-1                                                                                                                                                                       |
| TM-16  | Mitigated: the signed message holds the run and the hash it follows, and both are checked, `packages/core/src/engine/signing.ts:469-476`, `:575-580`                        |
| TM-17  | SEC-5                                                                                                                                                                       |
| TM-18  | SEC-8                                                                                                                                                                       |
| TM-19  | SEC-4                                                                                                                                                                       |
| TM-20  | SEC-4                                                                                                                                                                       |
| TM-21  | SEC-9                                                                                                                                                                       |
| TM-22  | Partly mitigated: enrolling refuses an agent, `packages/core/src/engine/signing.ts:394`, `:428`. The file is in the repository, so a change to it is seen in review         |
| TM-23  | Mitigated for an honest record: a signature dated before the approver's enrolment is refused, `packages/core/src/engine/signing.ts:571-573`. The date is the event's own    |
| TM-24  | SEC-11                                                                                                                                                                      |
| TM-25  | Mitigated: `Host` allow-list, key on every `/api/` request, `SameSite=Strict`, `packages/viewer/src/server.ts:582-587`, `:632-635`, `:627`                                  |
| TM-26  | SEC-10                                                                                                                                                                      |
| TM-27  | SEC-10                                                                                                                                                                      |
| TM-28  | Mitigated: key, own host, `Origin`, JSON type, size and schema, `packages/viewer/src/server.ts:482-513`, `:526`                                                             |
| TM-29  | SEC-11                                                                                                                                                                      |
| TM-30  | Mitigated: 32 random bytes compared in constant time, `packages/viewer/src/server.ts:81-85`, `:464`                                                                         |
| TM-31  | SEC-12                                                                                                                                                                      |
| TM-32  | SEC-9                                                                                                                                                                       |
| TM-33  | SEC-12. An action that succeeds is recorded with the actor `viewer:<name>`, `packages/viewer/src/act.ts:121-126`                                                            |
| TM-34  | Mitigated: the name must be one the server listed for the run, and the real path must be inside the checkout, `packages/viewer/src/documents.ts:171-176`, `glob.ts:369-377` |
| TM-35  | Mitigated: a rendered artifact's path comes from the loop's definition, not from the agent, `packages/core/src/engine/run_artifacts.ts:100-112`, `:142`                     |
| TM-36  | Mitigated: the id must be a checkout of the started repository or a registered application, `packages/viewer/src/work.ts:52-66`                                             |
| TM-37  | Mitigated: text nodes only and `script-src 'self'`, `packages/viewer/src/web/markdown_view.tsx:20-42`, `packages/viewer/src/server.ts:131-132`                              |
| TM-38  | SEC-13                                                                                                                                                                      |
| TM-39  | SEC-13                                                                                                                                                                      |
| TM-40  | Mitigated: images from `'self'` and `data:` only, `packages/viewer/src/server.ts:131-132`; Markdown images are not drawn, `packages/viewer/src/web/markdown.ts:1-8`         |
| TM-41  | Not established: the patterns hold no nested repeats, `packages/viewer/src/web/markdown.ts:36-44`, and were not measured. Carried to the re-scan as an open question        |
| TM-42  | SEC-6                                                                                                                                                                       |
| TM-43  | SEC-11 for today's single key. Projects and roles do not exist yet: F-3                                                                                                     |
| TM-44  | SEC-1                                                                                                                                                                       |
| TM-45  | SEC-7                                                                                                                                                                       |
| TM-46  | SEC-6                                                                                                                                                                       |
| TM-47  | SEC-6                                                                                                                                                                       |
| TM-48  | SEC-12                                                                                                                                                                      |

## False positives

No scanner reported a finding, so none was dismissed.

Three findings that Semgrep would report are suppressed in the source by a
`nosemgrep` comment, and were read:

- semgrep, `javascript.lang.security.detect-child-process`,
  `packages/viewer/src/worktrunk.ts:69`: a program from a fixed list, fixed
  arguments, no shell. Not real.
- semgrep, `javascript.lang.security.detect-child-process`,
  `apps/cli/src/commands/view.ts:36`: opens the viewer's own address in the
  browser; the address holds a port and hexadecimal only. Not real.
- semgrep, `html.security.audit.missing-integrity`,
  `packages/viewer/src/web/index.html:14`: the icon is in the page itself, so
  there is no file to check. Not real.

## Accepted risks

None. The owner has accepted nothing yet.

Asked of the owner on 2026-12-14: whether SEC-1, SEC-2 and SEC-6, whose fixes
change what a record or a bundle holds, are fixed in this run or carried into
the feature runs for F-1 and F-2 as requirements. The answer is recorded here
when given.
