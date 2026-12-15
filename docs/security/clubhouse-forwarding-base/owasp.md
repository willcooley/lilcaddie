# Clubhouse forwarding base — OWASP review

## Method

Read by hand at commit `688f77c`, in this order: the bundle code
(`packages/core/src/engine/bundle.ts`, the bundle methods of `engine.ts`,
`apps/cli/src/commands/bundle.ts`), signatures
(`packages/core/src/engine/signing.ts`), hashing
(`packages/shared/src/hash.ts`, `eventHash` in `store/ledger.ts`), the removal
of secrets (`packages/shared/src/redact.ts`, `env.ts`, and each place that
calls `withoutSecrets`), then the viewer (`packages/viewer/src/server.ts`,
`act.ts`, `key.ts`, `documents.ts`, `visuals.ts`, `work.ts`,
`applications.ts`, `apps/cli/src/commands/view.ts`) and what its page does
with text (`web/markdown.ts`, `web/markdown_view.tsx`).

Checked against ASVS 5.0 level 2. The requirement numbers and their sense were
read on 2026-12-14 from the chapter files under
<https://github.com/OWASP/ASVS/tree/master/5.0/en>.

Two things were run, both on this machine and against no running system:

- `verifyBundle` and `parseBundle` from the built package, called on six
  bundles written by hand (a script kept outside the repository). The results
  are quoted in the notes below.
- No viewer was started. Everything said about the viewer is from reading.

What was not read: `packages/viewer/src/snapshot.ts`, `teach.ts`, `fleet.ts`,
`usage.ts`, `transcripts.ts` and the page's components other than the markdown
view were read only where the server calls into them, not line by line.

One statement in the threat model is corrected here: TM-34 says a symbolic
link inside a run's folder is followed. It is not: `isInside`
(`packages/shared/src/glob.ts:369-377`) compares real paths.

## Top 10 review

| Category                                  | What I checked, and where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Result                                                                                                                                                                                                                                                                        |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01 Broken Access Control                 | Every route in `server.ts:578-828`. The `Host` check comes first (`:582-587`); every `/api/` read needs the key (`:632-635`); the three routes that act go through `askedToAct` (`:482-513`): key, own host, `Origin`, JSON type, size. A changed checkout id is resolved only among the started repository's checkouts and registered applications (`work.ts:52-66`). A changed document or screenshot name must equal one the server listed for that run (`documents.ts:171-176`, `visuals.ts:251-255`), and the path is checked by real path (`glob.ts:369-377`). Assets need no key (`server.ts:638-649`) and hold no data.                                         | Holds for one person on one machine. There is one key for everything: no user, no project, no role. For Clubhouse that is the whole of access control still to be built (N-9).                                                                                                |
| A02 Security Misconfiguration             | Headers on every answer (`server.ts:127-133`, `:193`): a content security policy with `script-src 'self'`, `frame-ancestors 'none'`, `base-uri 'none'`, `object-src 'none'`; `nosniff`; `no-referrer`; `no-store`. No CORS header is sent. Methods other than GET and the three POSTs are refused (`:608-615`). Listening address defaults to `127.0.0.1` (`:58`, `:848`). Errors: `problem` sends the whole chain of messages (`:210-217`).                                                                                                                                                                                                                            | Sound defaults. Two gaps: error answers carry internal messages and paths (N-8); `style-src` allows inline styles. `--listen` serves the key and the record over plain HTTP (N-10).                                                                                           |
| A03 Software Supply Chain Failures        | `pnpm-workspace.yaml`: a seven-day wait on new releases (`:67`), `trustPolicy: no-downgrade` (`:81`), install scripts allowed for `esbuild` only, two overrides with their reasons. CI installs with a frozen lockfile (`.github/workflows/ci.yml:31`, `:66`). Runtime dependencies of the assessed packages: `zod`, `drizzle-orm`, `better-sqlite3`; the viewer's page libraries are built in, not fetched. Trivy found no high or critical advisory in the lockfile.                                                                                                                                                                                                  | No problem found. Not checked: advisories rated below high, which the loop's command does not list.                                                                                                                                                                           |
| A04 Cryptographic Failures                | Hashing: SHA-256 (`hash.ts:8`). Signatures: Ed25519, or a passkey's P-256 (`signing.ts:371-384`, `:598-609`). Key at rest: scrypt with N=2^17 and AES-256-GCM (`signing.ts:150-157`). Viewer key: 32 bytes from `randomBytes` (`server.ts:464`, `key.ts:26`), compared in constant time over digests (`server.ts:81-85`), kept with mode `0600` (`key.ts:29`). Transport: plain HTTP on loopback; `Secure` on the cookie only for a named host without a port (`server.ts:623-627`).                                                                                                                                                                                    | Primitives are sound. The hash chain has no key, so by itself it proves consistency, not origin (N-1). A signing key may be left without a passphrase (`signing.ts`, not required). The viewer key travels in the address (N-10).                                             |
| A05 Injection                             | SQL: Drizzle query builder throughout `bundle.ts:77-91`. Shell: two child processes with fixed arguments and no shell (`worktrunk.ts:66-75`, `view.ts:28-49`); both carry a `nosemgrep` comment that is justified. Paths: see A01. HTML: no raw HTML sink in `packages/viewer/src/web` (searched for `dangerouslySetInnerHTML` and `innerHTML`); markdown becomes React text nodes (`markdown_view.tsx:20-42`); a link is made only for `http://` or `https://` (`markdown.ts:45`, `:199`). JSON: `parseBundle` holds input to a strict schema (`bundle.ts:39-63`, `:131`); a request to act is parsed then held to `actSchema` (`server.ts:509`, `:526`).              | No injection found. On Windows the browser is opened through `cmd /c start` with the viewer's own address, which holds only hexadecimal and a port. One oddity: a `__proto__` key added to a payload is dropped silently and the bundle still verifies (N-6).                 |
| A06 Insecure Design                       | Each threat of the threat model against the code. `verifyBundle` (`bundle.ts:144-219`): hashes are recomputed (`:157-167`); order is checked, and linkage only between consecutive numbers (`:171-180`); a person's events are checked against the approvers given (`:181-193`), and an unsigned one is a problem only if there is at least one approver (`:191`); the run's status is compared with its events (`:200-205`); the head only by number (`:206-209`). Redaction is applied where text is recorded, at named call sites, and not at export.                                                                                                                | The design is sound for its present purpose: checking a run exported from one's own checkout. It does not yet carry the claims Clubhouse will make. Six gaps: N-1 to N-5 and N-7.                                                                                             |
| A07 Authentication Failures               | The viewer's only authentication is its key: offered once in the address, exchanged for an `HttpOnly`, `SameSite=Strict` cookie and a redirect (`server.ts:616-631`), or sent as a bearer header (`:470-471`). A fresh key per start unless `--keep-key` (`:464-466`). Acting is refused when the viewer was started by an agent (`:463`), from a named host or `--listen` (`view.ts:124-131`). The signing passphrase, when asked for, is sent in the body of the request to act (`api.ts:83`, `act.ts:113-124`).                                                                                                                                                      | Holds on loopback. No limit on wrong keys, which 256 bits makes moot. Nothing ends a session but stopping the viewer; with `--keep-key` the cookie lasts 30 days and the key never changes (N-10). A program on the machine that learns the key can act as the person (N-11). |
| A08 Software or Data Integrity Failures   | The bundle is the data whose integrity matters. Tested by hand: a bundle built from nothing, with an unsigned approval, verifies when no approver is enrolled; a bundle with its failed-gate event removed verifies; a bundle whose run description was changed verifies. `importBundle` records a digest (`engine.ts:491-512`) and does not refuse a repeat. The approvers list is an ordinary file (`signing.ts:342-388`).                                                                                                                                                                                                                                            | Three confirmed gaps: N-1, N-2, N-3. One by reading: N-4.                                                                                                                                                                                                                     |
| A09 Security Logging & Alerting Failures  | What is recorded: every action through a button is a ledger event with the actor `viewer:<name>` (`act.ts:121-126`), signed where a key is used. What is not: `server.ts` writes no log at all. A wrong key (`:618-621`, `:632-635`), a refused request to act (`:494-505`), a refused host (`:582-587`) and a bundle that failed to verify leave no trace. Whether logs hold secrets: none are written; recorded text is cleaned at the call sites listed in N-5.                                                                                                                                                                                                      | Acceptable on one machine. Short of level 2 for a shared server: failed authentication and authorisation are not logged (N-12).                                                                                                                                               |
| A10 Mishandling of Exceptional Conditions | Every `catch` in the read files. `server.ts:830-841` catches anything a route throws and answers with a status; `answerLater` does the same for promises (`:563-576`). `withoutSecrets` on an exception records a fixed text rather than the unchecked one (`env.ts:54-60`): it fails closed. `readBody` drains an over-long body and refuses it (`server.ts:231-248`). `parseBundle` catches only the JSON parser (`bundle.ts:119-130`). Tested by hand: a payload nested 200,000 deep makes verification throw `RangeError: Maximum call stack size exceeded`, which is not a `LilCaddieError`. `safeDecode` returns the undecoded text on a bad escape (`:119-125`). | Fails closed everywhere read, with one exception in kind: a hostile bundle ends in an uncaught stack overflow instead of a refusal (N-6). In the command that is an ugly error; in a server that verifies what checkouts send, it must be a clean refusal.                    |

## ASVS checks

Level 2. A requirement that cannot arise is listed with the reason.

**V1 Encoding and Sanitization**

- 1.2.1, 1.2.2, 3.2.2 (output encoding, safe URL protocols, text drawn as
  text): pass. React text nodes; links only for `http(s)`
  (`markdown.ts:45`, `:199`).
- 1.2.4 (database injection): pass. Query builder only (`bundle.ts:77-91`).
- 1.2.5 (OS command injection): pass. Fixed arguments, no shell
  (`worktrunk.ts:66-75`).
- 1.3.2 (no dynamic code execution): pass. None in the read files; the policy
  forbids inline script.
- 1.3.5 (scriptable content such as Markdown is sanitised or disabled): pass.
  The splitter produces a fixed set of span kinds (`markdown.ts:1-8`); raw
  HTML in Markdown is shown as text.
- 1.5.2 (safe deserialisation): pass, with N-6. `JSON.parse` then a strict
  schema.
- 1.2.6 to 1.2.8, 1.3.6 to 1.3.11, 1.4.x, 1.5.1: cannot arise. No LDAP, XPath,
  LaTeX, outbound requests chosen by input, templates from input, mail, manual
  memory or XML in the target.

**V2 Validation and Business Logic**

- 2.2.1, 2.2.2 (validation at a trusted layer): pass. zod schemas on the
  server side (`bundle.ts:39-63`, `api.ts:79-90`).
- 2.2.3 (related data items are consistent with each other): fail. The run's
  description is not held to its events (N-3).
- 2.3.1 (steps cannot be skipped): fail for a bundle. An event can be left out
  (N-2).
- 2.4.1 (anti-automation): not met; no limit on requests or on bundles (N-12).

**V3 Web Frontend Security**

- 3.3.1 (`Secure` cookies and name prefix): fail by design on loopback HTTP.
  The cookie is `lilcaddie_viewer_<port>` without `Secure`
  (`server.ts:468`, `:627`).
- 3.3.2, 3.3.4 (`SameSite`, `HttpOnly`): pass (`server.ts:627`).
- 3.3.3 (`__Host-` prefix): fail; see 3.3.1.
- 3.4.1 (HSTS): cannot be met over plain HTTP on loopback; needed in Clubhouse.
- 3.4.2 (CORS): pass. No `Access-Control-Allow-Origin` is sent.
- 3.4.3, 3.4.4, 3.4.5, 3.4.6 (content security policy, `nosniff`, referrer
  policy, `frame-ancestors`): pass (`server.ts:127-133`).
- 3.5.1 to 3.5.3 (cross-site requests to sensitive functions): pass. POST
  only, `Origin` compared, JSON content type required (`server.ts:499-505`).
- 3.7.2 (redirects): pass. The one redirect is to `/` (`server.ts:626`).

**V4 API and Web Service**

- 4.1.1 (content type on every answer): pass (`server.ts:187-208`).
- 4.2.1 (message boundaries): pass by use of Node's HTTP server; no proxy in
  the target.
- 4.3.x, 4.4.x: cannot arise. No GraphQL and no WebSocket; changes are pushed
  by a server-sent event stream that needs the key (`server.ts:651-670`).

**V5 File Handling**

- 5.2.1, 5.2.2 (size and content match): pass. Documents under 512 KiB with a
  text extension and no zero byte (`documents.ts:18`, `:24`, `:187`);
  screenshots by their leading bytes (`visuals.ts:257-260`); bundles under
  32 MiB (`apps/cli/src/commands/bundle.ts:50`).
- 5.3.2 (paths from trusted data; no traversal): pass
  (`documents.ts:26-38`, `:171-176`; `glob.ts:369-377`).
- 5.2.3, 5.4.x: cannot arise. No archives, no downloads with a file name.

**V7 Session Management**

- 7.2.1 (verified on the server): pass (`server.ts:469-476`).
- 7.2.2 (sessions are not static secrets): fail with `--keep-key`, where the
  key is kept in a file and reused (`key.ts:11-35`); pass otherwise.
- 7.2.3 (128 bits from a secure generator): pass, 256 bits (`server.ts:464`).
- 7.3.1, 7.3.2, 7.4.4 (timeouts, sign-out): not met. A session lasts as long
  as the viewer runs, or 30 days with `--keep-key` (`server.ts:71`, `:466`)
  (N-10).

**V8 Authorization**

- 8.2.1, 8.2.2 (function and data access by explicit permission): met only in
  the sense that there is one consumer. Not met for more than one (N-9).
- 8.4.1 (tenants kept apart): not met; nothing in the target knows of a
  tenant (N-9).

**V11 Cryptography**

- 11.2.1, 11.2.3, 11.3.2, 11.3.3, 11.4.1, 11.4.3, 11.4.4, 11.5.1, 11.6.1:
  pass. Node's own implementations; SHA-256, Ed25519, P-256, AES-256-GCM,
  scrypt, `randomBytes` (`signing.ts:150-157`, `:598-609`; `hash.ts:8`).
- 11.1.1, 11.1.2 (key management policy and inventory): not found in the read
  files; whether `docs/` holds one was not checked.

**V12 Secure Communication**

- 12.2.1, 12.3.1 (TLS for all connections): fail outside loopback. `--listen`
  and a named host with a port serve plain HTTP (`server.ts:848`, `:878-881`;
  warning printed at `view.ts:163-167`) (N-10).

**V13 Configuration**

- 13.3.1 (no secrets in source): pass. Gitleaks and Trivy found none.
- 13.4.2 to 13.4.5 (no debug mode, listing, TRACE or exposed documentation):
  pass. Unknown methods get 405 (`server.ts:608-615`); assets are a fixed list
  (`:98-117`).

**V14 Data Protection**

- 14.1.1, 14.1.2 (data classified, with requirements per class): not met in
  the code. `security.md` of the product idea begins it.
- 14.2.1 (nothing sensitive in the address): fail. The viewer's key is in the
  address it is opened with (`server.ts:616`, `:877`) (N-10).
- 14.2.4 (controls per class): fail for secrets in recorded text; coverage is
  partial (N-5).
- 14.3.2 (`no-store`): pass (`server.ts:128`).
- 14.3.3 (browser storage): not checked; the page's own code was not read for
  it.

**V15 Secure Coding and Architecture**

- 15.2.2 (defences for costly functions): partly. Sizes are bounded
  (`bundle.ts:24-25`); depth is not (N-6).
- 15.3.1 (only needed fields returned): not checked field by field for the
  JSON API.
- 15.3.5 (strict equality, explicit types): pass in the read files.
- 15.3.6 (prototype pollution): pass. `canonicalJson` builds objects with
  `Object.defineProperty` (`hash.ts:50-62`); asset lookup uses `Object.hasOwn`
  (`server.ts:638`). See N-6 for a dropped key.

**V16 Security Logging and Error Handling**

- 16.3.1, 16.3.2, 16.3.3 (failed authentication, failed authorisation and
  bypass attempts logged): fail. Nothing is logged (N-12).
- 16.5.1 (generic message for unexpected errors): fail
  (`server.ts:210-217`) (N-8).
- 16.5.3 (fails closed): pass, except N-6.

**V6, V9, V10, V17**: cannot arise. The target has no passwords for sign-in,
no self-contained tokens, no OAuth and no WebRTC. They arise in Clubhouse's
F-3.

## Notes for triage

- **N-1 A bundle with no signatures verifies.** `bundle.ts:181-193`: an
  unsigned event of a person's kind is a problem only when the verifier has at
  least one approver. With none, a bundle written from nothing, holding an
  `approval.granted` by any name, comes back `ok: true, signed: 0,
unsigned: 1`. The count is reported, and the command prints it; the verdict
  is still "holds". Hashes need no key, so any chain can be made. (TM-10,
  TM-14, TM-15)
- **N-2 An event can be left out of a bundle.** `bundle.ts:171-180` checks
  that an event follows the one before it only when their numbers are
  consecutive. A run's events seldom are, because other runs and activity
  share the ledger. Removing the event of a failed gate from an exported file
  left `ok: true`. (TM-13)
- **N-3 The run's description is not tied to its events.** `bundle.ts:52-60`
  and `:200-205`: only "completed" is compared. Changing the goal, the loop
  and the loop's hash left `ok: true`. The head's hash is not compared with
  anything (`:206-209`). (TM-17, TM-14)
- **N-4 A bundle can be imported twice, and an older one after a newer.**
  `engine.ts:491-512` records the digest and does not look for an earlier
  import of the same run. By reading; not tested. (TM-18)
- **N-5 Secrets are removed from some recorded text and not from other.**
  Cleaned: evidence (`records.ts:94`, `:98`), goals (`runs.ts:99`,
  `work.ts:193`), notes, memory, waiver reasons, prompts (`hooks.ts:1246`).
  Not cleaned: a decision's question, choice, options and rationale
  (`records.ts:208-232`), and an output's value (`records.ts:150-191`). Both
  are written by an agent and both are in a bundle. Cleaning happens when text
  is recorded and never at export (`bundle.ts:104-113`), so a record made
  before a pattern existed is exported as it stands. Patterns miss any secret
  of a shape not listed (`redact.ts:34-76`). (TM-1, TM-2, TM-3, TM-9)
- **N-6 A hostile bundle is not refused cleanly.** A payload nested 200,000
  deep, well under 32 MiB, makes verification throw `RangeError: Maximum call
stack size exceeded`. `parseBundle` catches only the JSON parser
  (`bundle.ts:119-130`). The size limit is in the command
  (`apps/cli/src/commands/bundle.ts:50`), not in `parseBundle`, so another
  caller gets no limit. A `__proto__` key added to a payload after export is
  dropped and the bundle verifies, so two different files give the same
  digest. (TM-19, TM-20)
- **N-7 Export has one level.** `bundle.ts:85-91` leaves out
  `activity.recorded` and nothing else. There is no way to send less, and none
  to see beforehand what will be sent. This is F-2, not a defect in what
  exists. `bundle export --out` writes with the default file mode
  (`apps/cli/src/commands/bundle.ts:246-248`). (TM-8, TM-11, TM-45)
- **N-8 Error answers carry internals.** `server.ts:210-217` sends
  `errorChain(error)` for any failure, with status 500 for the unexpected.
  `readBundleFile` names the full path (`apps/cli/src/commands/bundle.ts:44`,
  `:51`), and `parseBundle` returns zod's description of the fault. (TM-21,
  TM-32)
- **N-9 One key, no users.** `server.ts:469-476`, `work.ts:52-66`: whoever
  holds the key reads every checkout the viewer can reach. Right for one
  person; nothing here can be reused as Clubhouse's access control. (TM-43)
- **N-10 The key is in the address, and may cross a network in clear text.**
  `server.ts:616`, `:877-881`. Mitigated on loopback by the immediate redirect
  and `no-referrer`. With `--listen`, or a named host with a port, the key and
  the record travel over HTTP; with `--keep-key` the key never changes and the
  cookie lasts 30 days (`server.ts:71`). Acting is off in all three cases
  (`view.ts:124-131`). (TM-26, TM-27)
- **N-11 A local program that learns the key can press the buttons.**
  `askedToAct` (`server.ts:482-513`) cannot tell the page from another program
  sending the same headers. Acting is switched off when an agent's environment
  marker is present (`server.ts:463`, `env.ts:157-163`), which the code itself
  calls a heuristic. With a signing key protected by a passphrase the program
  would also need the passphrase. (TM-29)
- **N-12 The viewer logs nothing and limits nothing.** No record of a wrong
  key, a refused host or a refused request to act; no limit on requests beyond
  32 watchers (`server.ts:62`, `:653`) and the time limits (`:842-843`).
  (TM-31, TM-33)
- **N-13 Nothing says where a bundle came from.** A bundle names a run, not a
  checkout, a repository or a sender, and a checkout has no key
  (`bundle.ts:50-63`). (TM-42, TM-46, TM-47)
- **N-14 Agent-written text can imitate the product's own marks, including the
  marker a removed secret leaves.** Nothing escapes or flags `[redacted:…]`,
  "✓" or "Approved by" inside recorded text. Where such text is drawn beside
  the page's own verdicts was not read component by component. (TM-6, TM-38,
  TM-39)
- **Checked and found sound:** path handling for documents and screenshots
  (TM-34, TM-35: a rendered artifact's path comes from the loop's own
  definition, `run_artifacts.ts:100-112`, `:142`, and the name asked for must
  be on the server's list); the checkout parameter (TM-36); script in recorded
  text (TM-37, TM-40); cross-site requests to act (TM-28); DNS rebinding
  (TM-25); a signature moved to another run (TM-16); slow patterns in
  redaction, whose repeats are all bounded (TM-4, TM-5).
- **Not established:** whether the markdown patterns (`markdown.ts:36-44`) can
  be made slow by a long hostile line (TM-41); they hold no nested repeats on
  inspection, but this was not measured.
