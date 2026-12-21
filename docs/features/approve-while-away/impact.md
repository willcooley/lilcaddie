# Approve while away — impact

The owner chose OPT-2 of the research on 2026-12-20: a signing page on the
project's own website.

## Files and modules touched

| File or module                                                         | New, changed or removed                                              | What depends on it                                                             |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `packages/core/src/engine/phone.ts`                                    | new                                                                  | the engine's bindings, the command line                                        |
| `packages/core/src/engine/phone_code.ts`                               | new                                                                  | `phone.ts`, the device server's module, the command line                       |
| `packages/core/src/engine/records.ts`                                  | changed: recording an approval is split from asking who approves     | `engine.ts`; every caller of `approveRun`, `approveDecision`, `rejectDecision` |
| `packages/core/src/engine/engine.ts`                                   | changed: two operations bound                                        | the command line, the MCP server, the viewer                                   |
| `packages/core/src/engine/context.ts`, `status.ts`, `describe.ts`      | changed: the status names the phones that can answer                 | `status` in the command line, the MCP server, the hooks and the briefing       |
| `packages/core/src/index.ts`                                           | changed: exports                                                     | every package above the engine                                                 |
| `packages/core/src/device/page.ts`                                     | changed: its passkey helpers are shared                              | `packages/core/src/device/server.ts`                                           |
| `packages/core/src/device/signing_page.ts`                             | new                                                                  | the script that writes the site's page                                         |
| `packages/core/src/device/server.ts`                                   | changed: a passkey can be kept from a code                           | `device add`, `device confirm`                                                 |
| `packages/core/scripts/site_approve.mjs`, `packages/core/package.json` | new, changed                                                         | the person who changes the page                                                |
| `site/approve.html`, `site/approve.css`, `site/approve.js`             | new, generated                                                       | every enrolled phone, once published                                           |
| `apps/cli/src/commands/device.ts`                                      | changed: `device link`, `device answer`, two options of `device add` | the command line's help and guide                                              |
| `docs/`, `packages/viewer/src/docs/sections/`, `site/docs.html`        | changed                                                              | readers                                                                        |

## Behaviour that changes

- `lilcaddie device link` and `lilcaddie device answer` are new, and an agent
  may run both. `answer` records only with a proof by an enrolled phone.
- `lilcaddie device add` takes `--site` and `--code`. Without them it works as
  before.
- The status of a waiting run gains one paragraph, only in a repository with a
  phone enrolled on the website's page.
- An approval or a rejection given this way carries two more fields in its
  event, `asked` and `shown`. An event given any other way is unchanged.
- `approve`, `reject`, the viewer and `device approve` do what they did.

## Risks

| Risk                                                                                                                       | Likelihood | Effect                          | How it will be caught                                                                    |
| -------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------- | ---------------------------------------------------------------------------------------- |
| An agent records an answer with no proof, or one it made                                                                   | low        | the guarantee is lost           | tests of AC-12 to AC-15 with an agent's marker set, asserting an unchanged ledger        |
| An agent enrolls a key of its own by editing `approvers.json`, then answers                                                | medium     | the same                        | the command asks for trust, and the run's pins are compared first: a test edits the file |
| A phone enrolled on a page this computer serves is used through the new route, where an agent could have shown it anything | medium     | an approval of something unread | only a passkey made on the website's page counts here: a test                            |
| The page shows one thing and has another signed                                                                            | low        | the same                        | the page shows only what it parses from the text it signs: a test runs the page's script |
| Moving code in `records.ts` lets `approveRun` skip its question of who asks                                                | low        | an agent approves               | the existing refusal tests, and one for AC-20                                            |
| A long code is copied wrong                                                                                                | medium     | the owner tries again           | the code carries a check of itself, and the error says it was not whole                  |
| An agent hides text with characters that reverse or conceal it                                                             | low        | the owner misreads              | the page shows those characters as a visible mark: a test                                |
| Whoever publishes the website shows false text                                                                             | low        | an approval of something unread | not caught by code: written in `docs/THREAT_MODEL.md` as an open hole                    |
| The request goes stale because the record moved                                                                            | medium     | a second try                    | the answer says so, and a link for a run still going says so when it is made             |

## Data and migrations

No table changes and no migration. The payloads of `approval.granted`,
`decision.approved` and `decision.rejected` may hold `asked` and `shown`; what
reads those events picks named fields and ignores others. An enrolled phone is
an entry in `approvers.json` of the shape there is today.

## Rollback

Take the commands and the page out. Answers already recorded still verify,
because their check is the one that exists. Moving the page to another address
means each phone is enrolled again.
