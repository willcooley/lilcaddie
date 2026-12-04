# One attention item when a run stops for a person — plan

## Review of inputs

- spec.md against investigation.md: every criterion has a place in the code. The item is built in `catchUp` from what the decision's row and the status view already hold; the choice travels in `HumanAction` to `settleDecision`; the lines are printed by `brief`. No conflicts.
- spec.md against impact.md: every risk is covered by a criterion or a task. The impact analysis's first risk, an agent's text inside a command, led to three criteria added to the spec in this phase (AC-19 to AC-21), which name an option by its number and refuse a number or a kind of decision that does not fit.
- research.md against investigation.md: the recommended option (OPT-1, enrich the decision and its approval) fits: no new record, one field in a signed payload. No conflicts.
- Names: "held decision", "recommendation" and "choice" as the spec defines them. A choice is given as `--option <n>`, one of the decision's options by number, or `--choose <text>`, the person's own words.
- Unknowns carried forward: (1) an older lilcaddie reading a bundle with the extra field: `bundleSchema` takes any payload; T-9 tests that this version's bundle still verifies; (2) the web viewer's Inbox is out of scope and untouched.
- Review findings R-4, R-5 and R-6 (how `reject` refuses a choice, where a long message is cut, a choice for a decision of a run that is not live): Minor, left as the review recommends.

## Approach

The engine (U-1) comes first: the choice in an approval, and the item's
parts in a catch-up. The command line (U-2) needs both. The documents (U-3)
are last. Inside U-1 the approval is built before the catch-up, so that the
commands a catch-up prints exist when it names them.

## Work units

### U-1 The engine

Files: `packages/core/src/engine/context.ts`, `packages/core/src/engine/records.ts`, `packages/core/src/engine/catch_up.ts`, `packages/core/src/engine/engine_records.test.ts`, `packages/core/src/engine/catch_up.test.ts`, `packages/core/src/engine/README.md`
Depends on: none

- [x] T-1 [AC-4] Add `chosen` to `HumanAction`; its builders are the `approve` and `reject` commands and the device approval, none of which sets it today (`packages/core/src/engine/context.ts`)
- [x] T-2 [AC-7] [AC-10] [AC-21] In `resolveDecision`, refuse a choice that is empty or longer than 2,000 characters, a choice with a rejection, and a choice for a decision whose source is not the agent, each before anything is written (`packages/core/src/engine/records.ts`)
- [x] T-3 [AC-4] [AC-5] [AC-12] In `settleDecision`, when a choice is given, put `chosen` and `recommended` in the payload `emitHuman` signs, and set the row's `chosen`; its other callers, `approveRun`, `keepLearning` and `retireOnApproval`, pass none (`packages/core/src/engine/records.ts`)
- [x] T-4 [AC-11] Leave the payload of an approval without a choice exactly `{id, note, by}` (`packages/core/src/engine/records.ts`)
- [x] T-5 [AC-13] In `rememberDecision`, state the person's choice and that a person made it, with the agent's recommendation, when there was one (`packages/core/src/engine/records.ts`)
- [x] T-6 [AC-9] In `approveRun`, refuse an action that carries a choice (`packages/core/src/engine/records.ts`)
- [x] T-7 [AC-1] [AC-3] In `catchUp`, give a held decision's item its reason, recommendation and options, at most 6 with the count of the rest (`packages/core/src/engine/catch_up.ts`)
- [x] T-8 [AC-2] [AC-16] [AC-19] In `catchUp`, give each item its choices as a label and a command, the commands carrying ids and option numbers only (`packages/core/src/engine/catch_up.ts`)
- [x] T-9 [AC-15] In `catchUp`, give a stopped run's item at most 3 failing checks from the status view's `lastResults` through `blocks`, each message cut to 300 characters (`packages/core/src/engine/catch_up.ts`)
- [x] T-10 [AC-4] [AC-5] [AC-6] [AC-7] [AC-9] [AC-10] [AC-11] [AC-12] [AC-13] [AC-21] Test the approval: a choice recorded and signed, the recommendation kept, the memory, each refusal with nothing changed, the unchanged payload without a choice (`packages/core/src/engine/engine_records.test.ts`)
- [x] T-11 [AC-1] [AC-2] [AC-3] [AC-15] [AC-16] [AC-18] [AC-19] Test the catch-up: an item's parts, six and seven options, three and four failing checks, a message of 300 and 301 characters, an option that would be dangerous in a shell, nothing waiting (`packages/core/src/engine/catch_up.test.ts`)
- [x] T-12 [AC-4] Describe the choice and the item in the folder's README (`packages/core/src/engine/README.md`)
- [x] T-27 [R-1] Put `decisionInputSchema` back as it was, and let `DecisionInput` accept a read-only list of options by its type alone (`packages/core/src/engine/context.ts`)
- [x] T-28 [R-2] Build the hint about a choice's length from `MAX_CHOICE_CHARS` (`packages/core/src/engine/records.ts`)
- [x] T-29 [R-3] Export the labels of a choice once, as `NEEDS_YOU_LABELS` (`packages/core/src/engine/catch_up.ts`)

### U-2 The command line

Files: `apps/cli/src/commands/approval.ts`, `apps/cli/src/commands/brief.ts`, `apps/cli/src/cli_approve_choice.test.ts`, `apps/cli/src/cli_brief.test.ts`, `apps/cli/src/commands/README.md`
Depends on: U-1

- [x] T-13 [AC-4] [AC-6] Add `--choose <text>` to `approve`, passing the text as the choice (`apps/cli/src/commands/approval.ts`)
- [x] T-14 [AC-4] [AC-20] Add `--option <n>` to `approve`, read with `whole`, taking the decision's nth option from `engine.decisions` as the choice and refusing a number it does not have (`apps/cli/src/commands/approval.ts`)
- [x] T-15 [AC-9] Refuse `--choose` and `--option` together, and either with a run's id or no id (`apps/cli/src/commands/approval.ts`)
- [x] T-16 [AC-14] After an approval with a choice, print what was chosen and what the agent had recommended, each through `oneLine` (`apps/cli/src/commands/approval.ts`)
- [x] T-17 [AC-1] [AC-2] [AC-15] [AC-16] In `brief`, print an item's reason, recommendation, options, checks and commands under its first line (`apps/cli/src/commands/brief.ts`)
- [x] T-18 [AC-17] In `brief --json`, give each part separately, every text an agent wrote through `agentText` (`apps/cli/src/commands/brief.ts`)
- [x] T-19 [AC-4] [AC-6] [AC-8] [AC-9] [AC-10] [AC-14] [AC-20] Test `approve` with each option through the command line, an agent refused, a rejection with a choice refused (`apps/cli/src/cli_approve_choice.test.ts`)
- [x] T-20 [AC-1] [AC-2] [AC-15] [AC-16] [AC-17] [AC-18] [AC-19] Test the catch-up's lines and its JSON form (`apps/cli/src/cli_brief.test.ts`)
- [x] T-21 [AC-4] Add the options to the folder's README (`apps/cli/src/commands/README.md`)
- [x] T-30 [R-3] Key the brief's phrases by `NEEDS_YOU_LABELS` (`apps/cli/src/commands/brief.ts`)

### U-3 The documents

Files: `docs/GUIDE.md`, `packages/viewer/src/docs/sections/commands.ts`, `site/docs.html`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`
Depends on: U-2

- [x] T-22 [AC-1] [AC-4] Describe the item and the two ways to choose in the guide (`docs/GUIDE.md`)
- [x] T-23 [AC-4] Add the options to the viewer's guide (`packages/viewer/src/docs/sections/commands.ts`)
- [x] T-24 [AC-4] Regenerate the web guide (`site/docs.html`)
- [x] T-25 [AC-12] Describe the choice in a signed approval in the design (`docs/ARCHITECTURE.md`)
- [x] T-26 [AC-1] Record what is built and what is not: the viewer's Inbox, an answer from a phone (`docs/ROADMAP.md`)
