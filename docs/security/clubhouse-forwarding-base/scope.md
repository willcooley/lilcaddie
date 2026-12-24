# Clubhouse forwarding base — scope

## Target

The lilcaddie code that Clubhouse's first two features will be built on: F-1
(a linked checkout's record reaches a shared server and verifies there) and
F-2 (the owner of a repository chooses how much may leave the machine). Those
features are described in `docs/products/clubhouse-control-plane/scope.md` on
the branch `run/clubhouse-idea-2`; none of Clubhouse is written yet, so this
assessment reads the code it will reuse and models the design on top of it.

Commit `688f77c851c8bb92d0e5167fe3d62c9980852158`, branch
`run/clubhouse-security`.

Assessed code:

| Part                                  | Files                                                                                                                                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bundle export, parsing, verification  | `packages/core/src/engine/bundle.ts`, and the bundle methods of `packages/core/src/engine/engine.ts` (`exportBundle`, `verifyBundle`, `importBundle`, `heldBundle`)                |
| Signatures on a person's events       | `packages/core/src/engine/signing.ts`, `packages/core/src/engine/passkey.ts`                                                                                                       |
| The hash chain a bundle is checked by | `eventHash`, `ledgerTip` and `parsePayload` in `packages/core/src/store/ledger.ts`                                                                                                 |
| The bundle commands                   | `apps/cli/src/commands/bundle.ts`                                                                                                                                                  |
| Removal of secrets from recorded text | `packages/shared/src/redact.ts`, `packages/shared/src/env.ts`, and the places that call them before text is recorded                                                               |
| The viewer's server and JSON API      | `packages/viewer/src/server.ts`, `api.ts`, `key.ts`, `act.ts`, `documents.ts`, `visuals.ts`, `snapshot.ts`, `transcripts.ts`, `work.ts`, `fleet.ts`, `applications.ts`, `usage.ts` |
| What the viewer's page does with text | `packages/viewer/src/web/markdown.ts`, `markdown_view.tsx`, `client.ts`                                                                                                            |

Entry points an attacker could reach:

- **A bundle file.** `lilcaddie bundle verify <file>`, `bundle import` and the
  other bundle commands read a file somebody else may have written. In
  Clubhouse the same parser and verifier will read what a checkout sends over
  the network.
- **Recorded text.** Agent output, tool results, goals, evidence and notes are
  written by an agent, and partly by whatever the agent read. They enter the
  ledger, then a bundle, then a page.
- **The viewer's HTTP server**, on the loopback address: `GET /` with the key
  parameter, the static assets, and under the API prefix the routes for state,
  records, run, report, teach, changes, work, live runs, applications, usage,
  fleet, agents, sandbox, screenshot and document; and three `POST` routes
  (`act`, `sandbox plan`, `sandbox act`) that change something.
- **The request itself**: the `Host` header, the cookie that keeps the key,
  the query string, a request body, and paths that name a document or a
  screenshot on disk.
- **Command-line arguments** of the bundle commands: a run id and a file path.
- **Environment variables**, read to learn which values count as secrets.

## Assets

- **The record's integrity.** That a bundle which verifies says what happened:
  which checks ran, what they found, and that a named person approved. This is
  the thing Clubhouse sells; a forged or altered record that still verifies
  defeats the product.
- **A person's approval.** The signature on `approval.granted` and the other
  events only a person may make. An attacker wants to produce one, or to move
  one from the run it was given for to another.
- **Secrets that reached recorded text.** Tokens, keys and passwords in agent
  output or tool results. Once forwarded they sit on a server many people
  read.
- **The content of the record.** Prompts given to agents, goals, source
  excerpts, file paths, findings of security scans. `security.md` of the
  product idea names prompts as the most sensitive data held.
- **The viewer's key**, and through it the ability to read every checkout the
  viewer watches and to press its buttons.
- **The reader's browser session.** Agent-written text is shown in a page; in
  Clubhouse that page is behind a company sign-in.
- **Availability** of verification: one bundle must not be able to stop the
  server that checks it.

## Trust boundaries

- **TB-1 Agent to record.** Text written by an agent, or by a page or file the
  agent read, is stored as part of the record. Nothing about it is trusted.
- **TB-2 Record to bundle.** `exportBundle` copies events out of the store.
  What leaves is decided here; in Clubhouse this is where F-2's choice of how
  much may leave the machine must take effect.
- **TB-3 Bundle to verifier.** A bundle arrives as a file today and over the
  network in Clubhouse. The sender controls every byte. The verifier trusts
  only the list of approvers it was given.
- **TB-4 Approvers list to verifier.** Whoever can change the list of
  approvers a verifier uses decides whose signature counts.
- **TB-5 Browser to viewer server.** Any page open in the same browser, and
  any program on the machine, can send requests to the loopback port. The key
  and the `Host` check are what separate them from the owner.
- **TB-6 Viewer server to disk.** Routes that return a document or a
  screenshot turn part of a request into a path.
- **TB-7 Record to page.** Recorded text, including markdown, is drawn in the
  browser.
- **TB-8 Checkout to Clubhouse server (designed, not built).** A checkout
  proves which checkout it is, and sends its record. The server stores and
  shows it to people in the same company, and only to those on the project.

## ASVS level

**L2.** lilcaddie on one machine holds no accounts and little personal data,
which alone would be L1. It is held to L2 here because of what is to be built
on it: Clubhouse puts this code behind company sign-in, stores records that
name the people who approved work, and holds the prompts and source excerpts
of many teams on one server. That is personal data and accounts, which the
standard places at L2. It is not L3: a compromise exposes or falsifies a
company's engineering record, and does not directly endanger health, money or
safety.

## Out of scope

- **Clubhouse's own code**, because none exists. Its design is modelled in the
  threat model; each feature gets its own security phase when it is built.
- **The rest of lilcaddie**: the hub (`packages/core/src/hub`), the device
  approval server (`packages/core/src/device`), the A2A server, the sandbox,
  the hook adapters and the MCP server, except where the assessed code calls
  into them. They are not on the path of F-1 or F-2.
- **Sign-in, roles and the connection to another tracker** (F-3 to F-6): designed only.
- **Third-party packages**, beyond what the dependency scanner reports about
  the versions in the lockfile.
- **Any running system.** Nothing is deployed; no server but a viewer started
  on this machine for the assessment is touched.
- **The build and release workflow** under `.github/`.
