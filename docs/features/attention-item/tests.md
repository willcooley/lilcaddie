# One attention item when a run stops for a person — tests

## Unit

The engine on a real store.

- AC-4, AC-5 `packages/core/src/engine/engine_records.test.ts` — "is recorded as approved with the person’s choice, the recommendation kept beside it"
- AC-11 `packages/core/src/engine/engine_records.test.ts` — "writes an approval without a choice exactly as before, beside one with a choice"
- AC-13 `packages/core/src/engine/engine_records.test.ts` — "becomes a memory that states the person’s choice and that a person made it"
- AC-6, AC-7 `packages/core/src/engine/engine_records.test.ts` — "accepts a choice that is not one of the options, and one of exactly 2,000 characters"; "is refused for a choice that is %s, naming the limit, with nothing changed" (empty, only spaces, 2,001 characters)
- AC-10 `packages/core/src/engine/engine_records.test.ts` — "is refused with a rejection, with nothing changed"
- AC-9 `packages/core/src/engine/engine_records.test.ts` — "is refused when a whole run is approved, with nothing changed"
- AC-21 `packages/core/src/engine/engine_records.test.ts` — "is refused for a request to retire a memory, which an agent did not decide"
- AC-12 `packages/core/src/engine/engine_records.test.ts` — "is inside what is signed where the project has a signer"
- AC-1, AC-2 `packages/core/src/engine/catch_up.test.ts` — "shows a held decision with its reason, its recommendation, its options and a command for each choice"
- AC-3 `packages/core/src/engine/catch_up.test.ts` — "shows six options whole, and the first six of seven with one more counted"
- AC-19 `packages/core/src/engine/catch_up.test.ts` — "puts no text an agent wrote into a command"
- AC-15, AC-16 `packages/core/src/engine/catch_up.test.ts` — "shows a stopped run with the checks that failed, what each said, and the commands that continue or end it"; "shows three failing checks whole, and the first three of four"; "keeps a check’s message of 300 characters whole, and the first 300 of a longer one"
- AC-18 `packages/core/src/engine/catch_up.test.ts` — the existing "finds nothing in a repository where nothing has happened", unchanged, which compares the whole result

## Integration

The command line in a temporary project.

- AC-4, AC-14 `apps/cli/src/cli_approve_choice.test.ts` — "approves with one of the options by its number, and says what was chosen and what had been recommended"
- AC-6, AC-14 `apps/cli/src/cli_approve_choice.test.ts` — "approves with the person’s own words, which need not be an option"
- AC-20 `apps/cli/src/cli_approve_choice.test.ts` — "refuses option %s of three, naming how many there are, with nothing changed" (0, 4)
- AC-9 `apps/cli/src/cli_approve_choice.test.ts` — "refuses a number and words together, with nothing changed"; "refuses a choice where no decision is named, with nothing changed"
- AC-10 `apps/cli/src/cli_approve_choice.test.ts` — "refuses a choice with a rejection, with nothing changed"
- AC-8 `apps/cli/src/cli_approve_choice.test.ts` — "refuses an agent that approves with a choice, and leaves the decision for a person to answer"
- AC-1, AC-2, AC-19 `apps/cli/src/cli_brief.test.ts` — "shows a held decision with its reason, its options by number, and a command for each choice that holds no option’s text"
- AC-17 `apps/cli/src/cli_brief.test.ts` — "gives a script each part of an item separately, with an agent’s words marked"
- AC-15, AC-16 `apps/cli/src/cli_brief.test.ts` — "shows a stopped run with the check that failed and the commands that continue or end it"

Risks from the impact analysis that a test catches: an agent's text in a
command, by a test at each level with text that would run in a shell; the
signature, by the test that reads what the signer was given; the unchanged
payload; the choice with a whole run; the limits on options, checks and
lengths; the other callers of `settleDecision`, by the retirement test.

## End to end

None: an approval is one command and a catch-up another; the integration
tests run both as a person would. A signed approval with a real key is not
exercised here; the unit test stands in for the signer and reads what it
was asked to sign.

On the return from the build: three lines of `engine_records.test.ts` passed a function written without braces, which this repository's lint refuses. They were given braces; what they test is unchanged. The lint and typecheck had not been run on the new tests before the phase was left, which is how this was missed.

On the return from the code review (verdict: changes), one test was added, for finding R-1:

- AC-11 `packages/core/src/engine/engine_records.test.ts` — "says options is a list of strings an agent sends, not one it only reads". It fails on the code as reviewed, where the schema marked the list read-only.
