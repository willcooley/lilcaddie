# One attention item when a run stops for a person — architecture

## Approach

Nothing new is stored. A held decision already holds the four parts of an
item, and a status view already holds the checks that last failed; `catchUp`
puts them into the item it builds, with the commands that answer it. The
answer travels the path an approval already takes: `HumanAction` gains a
choice, `resolveDecision` checks it, and `settleDecision` puts it into the
payload that `emitHuman` signs and into the row. The memory an approved
decision becomes then states what the person chose.

## Components

- `packages/core/src/engine/context.ts` — `HumanAction.chosen`. Changed.
- `packages/core/src/engine/records.ts` — the checks, the payload, the row, the memory, the refusal in `approveRun`. Changed. An approval without a choice goes through the same code and writes the same bytes.
- `packages/core/src/engine/catch_up.ts` — `NeedsYou` gains optional parts: `why`, `recommended`, `options`, `moreOptions`, `checks`, `choices`. `what` and `command` stay as they are. Changed.
- `apps/cli/src/commands/approval.ts` — `--choose`, `--option`, what is printed after. Changed.
- `apps/cli/src/commands/brief.ts` — the lines and the JSON fields. Changed.
- `apps/cli/src/cli_approve_choice.test.ts` — command-line tests of approving with a choice. New.
- The existing tests beside each, and the documents. Changed.

## File placement

- `apps/cli/src/cli_approve_choice.test.ts` — used by: the test run. Kind: test. Role: tests of one command through the command line. Copies: `apps/cli/src/cli_checkout.test.ts`.

## Data flow

Asking:

1. A person runs `lilcaddie brief`. `catchUp` reads the status view. For each held decision it reads the row's question, reason, recommendation and options. The options are outside data twice over: an agent wrote them, and they are read back from the store as JSON; the one place that checks them is a schema in `catch_up.ts` (a list of strings), and a row whose options do not parse is shown with none. At most 6 are kept, and the count of the rest.
2. Each item gets its choices: a label and a command. The command for the recommendation is `lilcaddie approve <id>`; for the nth option, `lilcaddie approve <id> --option <n>`; to reject, `lilcaddie reject <id>`. A command holds an id, which `parseId` shaped, and a number. No text an agent wrote goes into one.
3. For a stopped run with nothing held, the item gets at most 3 results from `lastResults` for which `blocks` is true, each message cut to 300 characters, and two choices: `lilcaddie approve <run-id>` and `lilcaddie abort`.
4. `brief` prints each item: its first line as today, then the reason, the recommendation, the options numbered, the checks, and one line per choice. Every agent-written text goes through `oneLine`; in JSON, through `agentText`.

Answering:

5. A person runs `lilcaddie approve <decision-id> --option 2` or `--choose "<their words>"`. The command line is the one place that judges the caller: `approve` is human-only and signs. `--option` is outside data: `whole` checks it is a whole number, and the command checks it against the options of that decision, read with `engine.decisions`, refusing a number the decision does not have. Both options together, or either without a decision's id, are refused there.
6. `resolveDecision` is the one place that checks the choice itself: not empty, at most 2,000 characters, only with an approval, only for a decision an agent recorded. It runs inside the transaction that reads the row, so a decision resolved by someone else in the meantime is refused as today, and the check and the write are one step.
7. `settleDecision` emits `decision.approved` with `{id, note, by, chosen, recommended}`, signed whole where the project has a signer, and sets the row's status, resolver and `chosen`. With no choice the payload is `{id, note, by}` as today.
8. `rememberDecision` writes the memory: the question, the person's choice, that a person chose it, and what the agent had recommended with its reason.
9. The command prints what was chosen and what had been recommended.

## Decisions

- **D-1** Use OPT-1: enrich the decision and let its approval carry a choice. Why: the four parts of an item and the signed answer both exist already; a second record of the same fact would need its own table and signing. Reversible: yes for the code; approvals recorded with a choice stay in the ledger, which an older version reads as approvals.
- **D-2** A command printed for a person holds no text an agent wrote; an option is chosen by number. Why: a catch-up's commands are copied into a shell, and an option is an agent's words. Reversible: yes, but it should not be reversed.
- **D-3** Two ways to give a choice: `--option <n>` for one the agent named, `--choose <text>` for the person's own words. Why: a number alone could not say something new, and text alone could not be printed safely for an option. Reversible: yes.
- **D-4** The person's choice replaces the recommendation in the decision's row, and the recommendation is kept in the approval's payload. Why: everything that reads the row afterwards, the memory and the listings, should see what was decided; the agent's view is still in the record, twice. Reversible: yes.
- **D-5** A choice answers one decision: refused when a whole run is approved, with a rejection, and for a lesson or a retirement. Why: one text cannot answer several questions, a rejection that names an alternative is an approval of the alternative, and the other two are yes-or-no. Reversible: yes.
- **D-6** The web viewer's Inbox is left alone. Why: it does not use `catchUp`, and a page is a different piece of work with its own checks. Reversible: yes.

## Alternatives rejected

- OPT-2, a separate attention record: rejected because it would duplicate what a decision and its approval already are, with a new table and new signed event kinds.
- OPT-3, free text only: rejected because it gives a phone nothing to tap and ties the words to no decision; `--choose` is its useful part.
- Printing an option's text inside the command: rejected under D-2.
- A new event kind for an answer: rejected because the approval is the answer, and a new human event kind would need its own place in what is signed and verified.
