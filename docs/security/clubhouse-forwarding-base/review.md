# Clubhouse forwarding base — code review

## Scope

Fourth review. The uncommitted change in the worktree
`looprig.clubhouse-security` against commit `688f77c`, as it stands after the
fourth round, which added tests and corrected one sentence: `packages/core/src/engine/bundle.ts`, `engine.ts`,
`origin.ts` (new), `records.ts`, `signing.ts` and the folder's README;
`packages/core/src/project/trust.ts` and its README;
`packages/harness/src/sandbox.ts`; `apps/cli/src/commands/bundle.ts` and its
README; the guide's sections `commands.ts` and `security.ts`; `docs/GUIDE.md`;
`docs/ARCHITECTURE.md`; `docs/agent-instructions/lilcaddie/conventions.md`;
and the tests `bundle_proof.test.ts`, `records_secrets.test.ts`,
`origin.test.ts`, `cli_bundle.test.ts`, and the changed lines of
`engine_records.test.ts`, `trust.test.ts` and `sandbox_protect.test.ts`.
`site/docs.html` is generated and was not read line by line. Reviewed against
`findings.md`, `plan.md`, `docs/ENGINEERING.md` and the findings of the three
earlier reviews.

Made by a reviewer that wrote none of the change and made none of the earlier
reviews. It confirmed that only `origin.test.ts` and `docs/ARCHITECTURE.md`
changed since the third review, read the lines each earlier finding cites,
traced the four new tests against `origin.ts`, and ran typecheck, lint and the
core and command-line suites. The session that records it wrote the plan and
briefed the workers; it wrote none of the fixes.

By finding: SEC-1 to SEC-6 are each delivered, SEC-2 as the plan scoped it.

## Earlier findings

- R-1 closed — the three matcher lines widen with `as unknown` (`packages/core/src/engine/engine_records.test.ts:934`, `:962`, `:970`); core lint passes and no rule is disabled.
- R-2 closed — one list with `waiver.recorded` (`packages/core/src/engine/signing.ts:587-597`), `emitHuman` typed from it (`signing.ts:603`), and a waiver counted unless `agent` is exactly `true` (`packages/core/src/engine/bundle.ts:300-305`).
- R-3 closed — `proved` is null where the bundle does not hold (`bundle.ts:393`), and the command prints it only where it is not (`apps/cli/src/commands/bundle.ts:147`).
- R-4 closed — the guide says what is not covered (`docs/GUIDE.md:2502-2513`); the behaviour is unchanged by decision and is the owner's.
- R-5 closed — the loop hash is held to `run.started` (`bundle.ts:42-46`, `:233`).
- R-6 closed — an output the check would change is refused before anything is written (`packages/core/src/engine/records.ts:191-197`).
- R-7 closed — `docs/ARCHITECTURE.md:155-157` says Windows ignores the mode.
- R-8 closed — the key is written whole to a temporary file and linked (`packages/core/src/engine/origin.ts:183-187`); the fallback gives that up only where no link can be made, and says so (`origin.ts:190`).
- R-9 closed — private-key text is refused (`origin.ts:325-330`), one public-key block alone is accepted (`:331-339`), and the key is stored exported again (`:363`).
- R-10 closed — `packages/harness/src/sandbox.ts:117`, with its test.
- R-11 closed — `apps/cli/src/cli_bundle.test.ts` covers the seal on export, both flags, `--json`, `origin` and `enroll`; it passes and typechecks.
- R-12 closed — `packages/core/src/engine/origin.test.ts` covers every case listed.
- R-13 closed — no such test was put back.
- R-14 closed — the start-time boundaries and an approval after activity are tested (`packages/core/src/engine/bundle_proof.test.ts:656-696`, `:360-431`).
- R-15 closed — `origin.ts` imports nothing from `project/` and takes the state folder (`origin.ts:233`, `:245`).
- R-16 closed — `signWithKey` (`signing.ts:254`) and `NOT_ED25519_PUBLIC_KEY` (`signing.ts:54`) are shared with `origin.ts:23-28`.
- R-17 closed — bytes are measured (`bundle.ts:200`) and a number that is not finite is refused (`bundle.ts:178`).
- R-18 closed — `runHistory(conn, runId)` (`signing.ts:537`).
- R-19 closed — one running digest (`signing.ts:516-527`, `bundle.ts:318`, `:361-367`).
- R-20 closed — `originStanding` (`origin.ts:384`) and `sealOf` (`bundle.ts:265`).
- R-21 closed — canonical base64 (`origin.ts:394`), names (`origin.ts:50-55`, `:63-69`, `:352`), and the labelled message (`origin.ts:228-230`).
- R-22 closed — `Engine.exportBundle(runId: RunId, …)` (`packages/core/src/engine/engine.ts:467-470`).
- R-23 closed — only a missing file reads as none (`origin.ts:274-284`).
- R-24 closed — the security section, the project README and the conventions (`docs/agent-instructions/lilcaddie/conventions.md:276`) carry them; `AGENTS.md` is left to the owner as recommended.
- R-25 closed — `apps/cli/src/commands/bundle.ts:357`.
- R-26 closed — no id of this run is in a `describe` or `it` title.
- R-27 closed — left for the design of F-1, as recommended (`engine.ts:542-555`).
- R-28 closed — `completedRun` returns the run's id as a `RunId` (`apps/cli/src/cli_bundle.test.ts:60`); typecheck passes in every package.
- R-29 closed — a link that fails for another reason falls back to an exclusive create (`origin.ts:188-192`, `:152-171`), tested with the link made to fail two ways (`origin.test.ts:159-175`).
- R-30 closed — a failed removal is `E_STORE` naming the file (`origin.ts:139-149`, `origin.test.ts:217-238`), and another process making the key first is tested (`origin.test.ts:177-197`).
- R-31 closed — both refusals over an in-memory store are tested (`bundle_proof.test.ts:847-875`; `engine.ts:502-514`).
- R-32 closed — the known checkouts are read only for a sealed bundle or where one is required (`engine.ts:482-487`), with four tests (`bundle_proof.test.ts:878-938`).
- R-33 closed — the refusal names the kind (`records.ts:251-273`); a digest, the word "token" and the over-long case are tested (`packages/core/src/engine/records_secrets.test.ts:86-148`).
- R-34 closed — a signature over the bare digest is not a valid seal (`origin.test.ts:420-435`).
- R-35 closed — a key passed with other line ends is stored as the checkout gives it (`origin.test.ts:451-466`).
- R-36 closed — `docs/ARCHITECTURE.md:135-137` says only `agent` is looked at.
- R-37 closed — the comment says what the code does (`signing.ts:582-586`).
- R-38 closed — left for F-1, as its recommendation said (`plan.md`); `cmd.exe` still cannot pass the key.
- R-39 closed — `packages/viewer/src/docs/sections/security.ts:101-104` and `docs/GUIDE.md:4444`.
- R-40 closed — `historyOf` is not exported (`signing.ts:530`); `HUMAN_EVENT_KINDS` from `bundle.ts:30` is the package's public name, since `packages/core/src/index.ts:18` exports `bundle.js` and not `signing.js`.
- R-41 closed — four tests of the fallback's failure paths (`packages/core/src/engine/origin.test.ts:240-326`): removing the clean-up of a part-written key file (`packages/core/src/engine/origin.ts:167`), the branch for a key made first (`origin.ts:157`) or the removal of the temporary file (`origin.ts:215`) each fails one.
- R-42 closed — left by recorded decision (`plan.md`): the remedy is an export from `packages/shared`, which no unit owns. The marker's form is still known in two places and "too long" is still decided by elimination (`packages/core/src/engine/records.ts:222`, `:263-268`); named for the owner at sign-off.
- R-43 closed — `docs/ARCHITECTURE.md:163-167` says a malformed list is `E_INVALID_DEFINITION`, one that cannot be read `E_STORE`, and a missing one no checkouts, as `loadOrigins` does (`origin.ts:274-313`).

## Findings

| ID   | Severity | Where                                                                                           | Problem                                                                                                                                                                                                                                                 | Recommendation                                               |
| ---- | -------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| R-44 | Minor    | `packages/core/src/engine/origin.test.ts:309-326`; `packages/core/src/engine/origin.ts:157-158` | The test of a key file that may not be created asserts the refusal and an empty folder, and not the cause: were every failed open read as another process having won, it would still pass, with only the cause lost. The behaviour is right as written. | Assert the cause in that test when the file is next changed. |

## Verdict

approve: no Critical or Important finding is open; one Minor note on a test's
strength stands.
