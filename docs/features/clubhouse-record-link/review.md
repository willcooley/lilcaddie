# Clubhouse record link — code review

## Scope

Sixteenth visit. Everything uncommitted on `run/clubhouse-idea-2` above `15b5233`, read again after the rework of the
fifteenth visit's findings: `packages/core` (forward, engine, store, project), `packages/shared`, `packages/harness`,
`packages/viewer`, `packages/testing`, `apps/cli`, `apps/clubhouse-api` (Kotlin, migrations, settings, Gradle,
Dockerfile, compose), `apps/clubhouse-web`, `.github/workflows`, `turbo.json`, `mise.toml` and the documents.
`docs/products/` belongs to earlier work and was not reviewed.

Reviewed against `spec.md`, `plan.md`, `architecture.md`, `tests.md`, `docs/ENGINEERING.md` and the folders' READMEs, in
two parts read line by line by reviewers who wrote none of it, after confirming by content and file time that only
`send.test.ts`, two lines of the server's tests and one sentence of the server README changed this round: `send.ts`,
all of the server's main code and `packages/testing/records` are byte-identical to the fifteenth visit, and no other
source file changed. Each part checked the fifteenth visit's findings, then made all ten passes over what changed. Tried
and not only read: the seventeen mutants of the key reader and one more of the leak check (none survive); the
forty-one mutants of how a reason is rid of paths (only the no-op control survives), with `C:\` and `C:\a` confirmed
untouched before and after; the password bound as Spring binds it, on fifteen shapes. The forward tests (210 passed, 2
skipped), AccessKeysTest and SettingsTest pass; typecheck, lint and format are clean.

The fifteenth visit's findings all hold, R-357 only in part (R-359 below).

## Findings

| ID    | Severity | Where                                              | Problem                                                                                                                                                                                                                                                                                                                                   | Recommendation                                   |
| ----- | -------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| R-359 | Minor    | `apps/clubhouse-api/README.md:51-54`               | The account of what goes wrong with `${` in the password leaves out two cases the rule already covers: an escaped `\${` loses its backslash, and a `${…}` naming the password's own variable stops the start with a message that quotes the password, rather than leaving the server unable to connect (reproduced with Spring's binder). | Name both beside the rule, which stays as it is. |
| R-360 | Minor    | `packages/core/src/forward/send.test.ts:2813,2815` | The state folder `C:\a` is written twice in the new test, in the mock and in the expected message; were they to drift apart the test would fail, not pass.                                                                                                                                                                                | Name it once and build the message from it.      |

## Verdict

approve: no Critical or Important finding is open; the two Minor findings are a README sentence that could say more and a test value written twice.
