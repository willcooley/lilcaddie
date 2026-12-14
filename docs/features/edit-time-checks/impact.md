# Edit-time checks — impact

## Files and modules touched

| File or module                                | New, changed or removed | What depends on it                                                                                                    |
| --------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/loop/definition.ts`        | changed                 | 40 files import it (the code map lists them), among them `gates.ts`, `advance.ts`, `status.ts`, `project.ts`          |
| `packages/core/src/loop/gates.ts`             | changed                 | 27 files import it; `grepGate` is called only from `runGate` in the same file                                         |
| `packages/core/src/loop/quick_checks.ts`      | new                     | `packages/core/src/index.ts`, and through it `packages/harness/src/hooks.ts`                                          |
| `packages/core/src/loop/quick_checks.test.ts` | new                     | nothing                                                                                                               |
| `packages/core/src/index.ts`                  | changed                 | every package that imports `@lilcaddie/core`; one export is added                                                     |
| `packages/harness/src/hooks.ts`               | changed                 | `apps/cli` (the `hook` command), `packages/harness/src/hook_server.ts`, the OpenCode plugin; all through `handleHook` |
| `packages/harness/src/hooks_quick.test.ts`    | new                     | nothing                                                                                                               |
| `packages/core/src/loop/definition.test.ts`   | changed                 | nothing                                                                                                               |
| `packages/core/src/loop/gates.test.ts`        | changed                 | nothing                                                                                                               |
| `docs/GUIDE.md`                               | changed                 | `lilcaddie ask` searches it; `site/docs.html` is generated from the viewer's docs, which may need the same passage    |

## Behaviour that changes

- A loop definition may mark a `grep` gate with `absent: true` as a quick check. A definition that marks any other gate is refused when loaded. Definitions that mark nothing load exactly as before: the key is optional.
- After a file-changing tool call, in a live run whose phase has a quick check, the post-tool hook opens the project, which it did not do before. Where no phase gate is marked, the hook does what it did.
- An agent may receive added text after an edit. Nothing is refused, and the stop and advance paths are untouched.
- The run's activity gains a row when a quick check finds something or does not finish.

## Risks

| Risk                                                                                   | Likelihood | Effect                                         | How it will be caught                                                                                                                                            |
| -------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The hook becomes slow on every edit                                                    | medium     | every file tool call waits                     | the project is opened only when the tool call changed a file in the repository; a test asserts no check runs for a read tool; the 5-second deadline test (AC-12) |
| A failure inside quick checks fails or blocks the tool call                            | low        | an agent's edit appears to fail                | `hooks_quick.test.ts`: a check that throws leaves the reply without a finding (AC-13)                                                                            |
| A quick check is counted as a gate evaluation or an attempt                            | low        | attempts are used up, the thing this prevents  | `hooks_quick.test.ts` reads the attempt and the evaluation count before and after (AC-4, AC-5, AC-6)                                                             |
| A passing quick check is taken for the full gate                                       | low        | a phase passes on a partial check              | `hooks_quick.test.ts`: after a clean quick check, advancing still judges every gate (AC-8)                                                                       |
| Changing `grepGate` to share its matching changes what the full gate reports           | low        | a full `grep` gate passes or fails differently | the existing `grep` tests in `gates.test.ts` stay as they are and must pass                                                                                      |
| The added optional key changes the generated loop JSON schema that users' editors read | certain    | none: an added optional key                    | the schema test in `definition.test.ts`                                                                                                                          |
| Untrusted or changed definitions make `openProject` throw in the hook                  | medium     | no quick check runs; nothing else              | `handleHook` already catches; a test covers a project that cannot be opened                                                                                      |

## Data and migrations

None to stored data: no table or event changes. The loop definition format gains one optional key, `quick`, on `grep` gates; existing loop files need no change. The activity log gains rows under a new name.

## Rollback

Revert the change. A loop file that had been given `quick: true` would then be refused when loaded (the schema is strict), so the key must be taken out of any such file; no shipped loop has it. Activity rows already written stay and are harmless.
