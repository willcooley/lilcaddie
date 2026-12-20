# Clubhouse: a checkout's record reaches the organisation's server — impact

Dependents were counted with `lilcaddie map affected`, which stops at 100.

## Files and modules touched

| File or module                                                                                                                | New, changed or removed                                                | What depends on it                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `apps/clubhouse-api` (Kotlin, Spring Boot)                                                                                    | New                                                                    | Nothing in this repository                                                                            |
| `apps/clubhouse-web` (Angular)                                                                                                | New                                                                    | Nothing; its built page is served beside the server                                                   |
| `packages/core/src/forward` (choosing, reducing, sending)                                                                     | New                                                                    | The command line; the engine, by a function handed in                                                 |
| `packages/core/src/engine/bundle.ts`                                                                                          | Changed: a reduced record beside the whole one                         | `attach.ts`, `claims.ts`, `engine.ts`, `index.ts`, the harness's `queue_drive.ts`; 100 or more in all |
| `packages/core/src/engine/advance.ts`                                                                                         | Changed: calls what is handed in after a run ends                      | `engine.ts`; 100 or more in all                                                                       |
| `packages/core/src/engine/runs.ts`                                                                                            | Changed: the same for `abort`                                          | `advance.ts`, `engine.ts`, `observe.ts`, `records.ts`, `routing.ts`, `status.ts`                      |
| `packages/core/src/engine/context.ts`, `engine.ts`                                                                            | Changed: one more function on the context, one more line per operation | Nearly all of `core`                                                                                  |
| `packages/core/src/engine/describe.ts`                                                                                        | Changed: a line saying how many records wait                           | `briefing.ts`, the status every harness shows                                                         |
| `packages/core/src/project/project.ts`                                                                                        | Changed: reads the level, wires sending                                | Every command and the MCP server                                                                      |
| `packages/core/src/project/trust.ts`                                                                                          | Changed: the level's file joins what a person agrees to                | Every command that runs a gate                                                                        |
| `packages/core/src/store/schema.ts`, `packages/core/drizzle`                                                                  | Changed: one new table and its migration. `events` is not changed      | Every reader of the store                                                                             |
| `packages/core/src/store/ledger.ts`                                                                                           | Changed: new event kinds                                               | The viewer, the conformance checks, `ledger query`                                                    |
| `packages/harness/src/sandbox.ts`                                                                                             | Changed: the level's file joins the protected paths                    | `driver.ts`, `sandbox_disk.ts`, `sandbox_kept.ts`                                                     |
| `apps/cli/src/cli.ts`, a new file in `apps/cli/src/commands`                                                                  | Changed, new                                                           | `bin.ts`; the guide's test that every command is documented                                           |
| `mise.toml`, `packages/harness/src/mise.test.ts`                                                                              | Changed: names a JDK                                                   | `mise run setup` on every new clone                                                                   |
| `turbo.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.prettierignore`                                                      | Changed                                                                | Every build                                                                                           |
| `.github/workflows/ci.yml`                                                                                                    | Changed, if the owner agrees                                           | Every pull request                                                                                    |
| `docs/GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/README.md`, `AGENTS.md`, `packages/viewer/src/docs/sections`, `site/docs.html` | Changed                                                                | Readers; the test holding `site/docs.html` to the guide                                               |

## Behaviour that changes

- **For a repository that does not link to a server: nothing is sent and no
  run behaves differently.** With no level chosen the new code returns before
  it opens a connection.
- For a linked checkout, the command that ends a run can take up to 5 seconds
  longer while it sends.
- The store gains a table the first time a new lilcaddie opens it. An older
  lilcaddie opening it afterwards is a case to test.
- `lilcaddie trust` asks again in a repository once its level's file is added
  or changed.
- **For everyone who builds this repository:** `pnpm verify` would also build
  and test Kotlin, which needs a JDK that Node-only contributors do not have.
- Angular 22 narrows the Node a build may use to 22.22.3 or newer, or 24.15 or
  newer. `package.json` says 22.18. What is published to npm is not affected.

## Risks

| Risk                                                                                                     | Likelihood              | Effect                                                                      | How it will be caught                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| More leaves the machine than the owner chose                                                             | Medium                  | High: private text on a shared server, which cannot be called back. One-way | A test that puts a marker text in every field an agent or person can write, sends at `results`, and looks for the marker in the bytes sent; the reduced form lists what is kept, so a new field is left out until someone adds it |
| A new event kind is sent before anyone decided what of it may leave                                      | High over time          | High                                                                        | A test that fails when a kind in `EVENT_KINDS` has no entry in the list of what is kept                                                                                                                                           |
| Kotlin and lilcaddie disagree on a hash, so real records are refused                                     | Medium                  | High: the product does not work                                             | A shared file of examples made by lilcaddie and checked by both suites; whole records among them                                                                                                                                  |
| An event removed beside a break in the numbers goes unnoticed                                            | High with today's check | High: the page says `verified` of a record with a piece missing             | A test that removes each event of a record in turn and expects a refusal                                                                                                                                                          |
| Sending slows or fails a run                                                                             | Medium                  | High: lilcaddie's own users lose work                                       | Tests with a server that refuses, hangs, answers slowly and answers nonsense; the run's outcome is the same in each                                                                                                               |
| Text written by an agent runs in a reader's browser                                                      | Low: Angular escapes it | High                                                                        | A browser test with a set of known payloads; a strict content security policy with Trusted Types; a check that no template binds `innerHTML`                                                                                      |
| The administrator or reader key is guessed, logged or put in an address                                  | Medium                  | High                                                                        | Keys of 32 characters or more, compared in constant time; a test that searches the log for a key after refused and accepted requests                                                                                              |
| A record made by an agent using its developer's checkout key is taken as proof of more than it is        | High                    | Medium                                                                      | The sentence beside each mark (AC-37), checked in review                                                                                                                                                                          |
| The security work this rests on is not landed, or lands changed                                          | Medium                  | High: no seal to check                                                      | The plan's first task is blocked until that branch is merged here; the owner decides when                                                                                                                                         |
| Adding a JDK breaks the build for people and CI without one                                              | High                    | Medium                                                                      | CI on both systems; `mise run setup` run on a clean clone                                                                                                                                                                         |
| Database tests cannot run where Linux containers cannot, such as the Windows runner                      | High                    | Medium: the suite fails or is passed over there                             | Decided in the architecture; no test is skipped in silence                                                                                                                                                                        |
| Depending on Spring Boot, Flyway, PostgreSQL's driver and Angular: an advisory, or a compromised release | Medium                  | High                                                                        | Versions that Spring Boot pins, held by a lock file; a seven-day wait kept by review, as Gradle has no such setting that research found; Trivy over both applications in the security phase                                       |
| The document and this build disagree: the document says NestJS, Drizzle and one language                 | Certain                 | Low: a reader is misled                                                     | Put to the owner; the document is his                                                                                                                                                                                             |

## Data and migrations

- **On a checkout:** one new table in lilcaddie's SQLite store, added by a
  Drizzle migration. It only adds. The `events` table is untouched, so every
  existing hash still holds. New event kinds are rows, not a change of shape.
- **In a repository:** one new file holding the level, kept in git.
- **On the server:** a new PostgreSQL database of its own, made by migration
  scripts that run before the server starts. Records are added and never
  changed.
- **One-way:** what has been sent cannot be called back by lilcaddie; the format
  of a reduced record, once a server elsewhere accepts it, has to go on being
  accepted or be given a new version.

## Rollback

- Setting the level to `off`, or revoking the checkout, stops sending at once.
- The two applications are new folders and can be removed without touching the
  rest. The server's database is its own and can be dropped.
- The change to `core` can be reverted. The added table then stays in stores
  that have opened the new version, unused.
- What was already received stays on the server until its administrator deletes
  it.
