# A piece of work names where it came from — verification

## Functional checks

Everything below was done in this phase with this worktree's build
(`apps/cli/dist/lilcaddie.js`, `apps/mcp/dist/bin.js`,
`packages/core/dist/index.js`), in throwaway repositories outside the
checkout. A linked piece was added by a script that calls
`Engine.addLinkedWork`, because no command makes one. "Pieces 2 → 2" means
the count of pieces before and after the attempt.

| Criterion | What I did                                                                                                                                                                     | What happened                                                                                                                                                                                                                | Result |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC-1      | Ran `lilcaddie work add` in a store made by the installed 0.1.5 and opened it with the new build; read `work list --json` and the row in the store                             | `"source": "local"`, `"external": null`; the row holds `local`, no issue name, no seen hash                                                                                                                                  | pass   |
| AC-2      | Added a piece as `agent:claude` through the engine, and called the MCP server's `work_propose`; read `work list --json`                                                        | Both pieces: source `local`, external `null`                                                                                                                                                                                 | pass   |
| AC-3      | Made a store with the installed lilcaddie 0.1.5 (13 migrations, no `source` column), filed two pieces with it, then ran the new build's `work list --all` and `--json` there   | The new build added the three columns (14 migrations); both pieces listed as before, both `"source": "local"`                                                                                                                | pass   |
| AC-4      | In that same store, ran the new build's `conformance`, which reads each piece's 0.1.5 `work.added` event                                                                       | `C10 … 2 pieces agree with the ledger`, 10 of 10 checks pass: the old events read as `local`                                                                                                                                 | pass   |
| AC-5      | Added a piece with source `github`, `Acme/App#12` and a seen hash of 64 `a`; read it back                                                                                      | Kept: source `github`, external `acme/app#12` (lower case), and the seen hash in the row                                                                                                                                     | pass   |
| AC-6      | Ran `ledger query --kind work.added --json` after that                                                                                                                         | The event carries `"source": "github"`, `"external": "acme/app#12"`, `"seenHash": "aaaa…"` (64), `"status": "proposed"`                                                                                                      | pass   |
| AC-7      | Added a second piece naming `acme/app#12`, then one naming `Acme/App#12`                                                                                                       | Both refused, `E_INVALID_INPUT`: "Work w_… already names the issue acme/app#12: one issue has one piece of work."; pieces 2 → 2                                                                                              | pass   |
| AC-8      | Started four processes at once, each adding a piece naming `acme/app#12` to one new store. Also wrote a second row naming the issue straight into the table, past the check    | One added, three refused naming the piece that has it; `work list` shows one piece; conformance 10 of 10. SQLite refused the direct row: `UNIQUE constraint failed: work_items.external`                                     | pass   |
| AC-9      | Added a piece with source `gitlab`                                                                                                                                             | Refused, `E_INVALID_INPUT` "Invalid work link"; pieces 2 → 2                                                                                                                                                                 | pass   |
| AC-10     | Added a piece with source `github` and no issue name                                                                                                                           | Refused, `E_INVALID_INPUT`; pieces 2 → 2                                                                                                                                                                                     | pass   |
| AC-11     | Added a piece with source `github` and no seen hash                                                                                                                            | Refused, `E_INVALID_INPUT`; pieces 2 → 2                                                                                                                                                                                     | pass   |
| AC-12     | Added a piece with source `local` and an issue name; then one with source `local` and a seen hash                                                                              | Both refused, `E_INVALID_INPUT`; pieces 2 → 2                                                                                                                                                                                | pass   |
| AC-13     | Added pieces naming `acme/app` and `acme/app#0`; then a name of exactly 200 characters; then one of 201                                                                        | `acme/app` and `#0` refused; 200 characters added (pieces 2 → 3); 201 refused (3 → 3)                                                                                                                                        | pass   |
| AC-14     | Added pieces with a seen hash of 63 digits, and of 64 upper-case digits                                                                                                        | Both refused, `E_INVALID_INPUT`; pieces 3 → 3                                                                                                                                                                                | pass   |
| AC-15     | Ran `lilcaddie work list --all`                                                                                                                                                | `[w_…] proposed; waits for a person to accept it · from acme/app#12 — Fix the login form: …`                                                                                                                                 | pass   |
| AC-16     | Ran `lilcaddie work list --json`                                                                                                                                               | Every piece has `source` and `external`; the local piece has `"external": null`, the linked ones `"source": "github"` and the name                                                                                           | pass   |
| AC-17     | Started this build's MCP server on the repository and called `work_list` as an agent's harness does                                                                            | `- [w_…] proposed; waits for a person to accept it · from acme/app#12 — Fix the login form: …`                                                                                                                               | pass   |
| AC-18     | Opened the dashboard's Work page (`lilcaddie view --read-only`) in headless Chrome at five widths and both themes                                                              | Each linked piece shows a badge `from acme/app#12` beside the label "Proposed"; see the pictures. A name of 93 characters is cut at 320 and 640 pixels (V-1)                                                                 | pass   |
| AC-19     | Compared a local piece's line and card with 0.1.5's: ran 0.1.5 and the new build on one store                                                                                  | The line is the same in both, character for character: `[w_…] proposed by an agent; waits for a person to accept it — Add CSV export of orders`. The card has no badge and reads "Proposed by an agent"                      | pass   |
| AC-20     | Changed a linked piece's issue name in the store behind the record, then ran `conformance`                                                                                     | `✗ C10 … 1 of 3 pieces do not match the event that added them: w_…`; exit code 2. Before the change: 10 of 10                                                                                                                | pass   |
| AC-21     | Ran `conformance` on the store made by 0.1.5                                                                                                                                   | `✓ C10 … 2 pieces agree with the ledger`; 10 of 10                                                                                                                                                                           | pass   |
| AC-22     | Read the build's list of event kinds and parsed `work.synced` records with `changed`, `closed`, `reopened`                                                                     | The list includes `work.synced`; all three are read                                                                                                                                                                          | pass   |
| AC-23     | Parsed a `work.synced` record with `deleted`                                                                                                                                   | Not read as one                                                                                                                                                                                                              | pass   |
| AC-24     | Ran `work add "Fix it" --external acme/app#99` and `--source github`; read the MCP server's `work_propose` inputs and called it with `source`, `external` and `seenHash` added | The command refuses each option: "this command has no option --external. It takes --after, --help, --json, --loop." The tool takes `goal`, `loop`, `after` only; the call made a piece with source `local` and no issue name | pass   |

Also tried, beyond the criteria:

- The installed 0.1.5 opened the store after the new build had migrated
  it and added a linked piece. It listed all three pieces, the linked
  one as "proposed by an agent" with no issue named, filed a fourth, and
  its own conformance passed (9 of 9). The new build then read all four,
  10 of 10. So going back to 0.1.5 loses the display, not the data. This
  is one trial on one store, not a promise for every older build.

Not verified, and why:

- A linked piece that is ready, taken or done on any surface: making one
  needs `work accept`, a person's command. Unit tests hold the words.
- Anything that reads GitHub: this step has none.
- AC-8 with real simultaneity inside one process: SQLite takes one
  writer at a time, so the four processes are the closest trial there is.

## Visual checks

All nine are of the dashboard's Work page, taken in this phase from this
worktree's build, with made-up data. axe-core 4.14.1 found 0 violations
on each. No view scrolls sideways.

- `screenshots/work-queue-linked-1280-dark.png` — the queue with a local piece ("Proposed by an agent") and two linked pieces ("Proposed", then `from acme/app#12`), dark, 1,280 wide. The long name fits. pass
- `screenshots/work-queue-linked-1280-light.png` — the same, light theme. pass
- `screenshots/work-queue-linked-768-light.png` — the same at 768 wide; the long name moves to its own line and is whole. pass
- `screenshots/work-queue-linked-320-light.png` — 320 wide, light. **fail**: V-1.
- `screenshots/work-queue-linked-320-dark.png` — 320 wide, dark. **fail**: V-1.
- `screenshots/work-queue-linked-200pc-640-dark.png` — 640 wide, which is 1,280 at 200%. **fail**: V-1.
- `screenshots/work-queue-linked-focus-1280-dark.png` — keyboard focus, reached with 18 presses of Tab, on the Copy button of the piece from `acme/app#12`: a 2-pixel ring, 6.8 to 1 against the button. pass
- `screenshots/work-queue-empty-1280-light.png` — a repository with no piece waiting: the page has no "Waiting to be done" section, as before this change. pass
- `screenshots/work-queue-empty-320-dark.png` — the same at 320 wide, dark. pass

Findings of the visual review:

| ID  | Severity  | Screenshot                                                                                                  | Where                                 | Rule and what was measured                                                                                                                                                                                                                                                          | Fix                                                                  |
| --- | --------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| V-1 | Important | `work-queue-linked-320-light.png`, `work-queue-linked-320-dark.png`, `work-queue-linked-200pc-640-dark.png` | The `from …` badge of the third piece | R9, R5: a name of 93 characters is shown as "from acme-with-a-long-organisation-n…": the text is 238 pixels wide at 320 and 534 at 640 and its content is wider, with no title and nothing to press, so a sighted reader cannot read the rest on the page. `acme/app#12` is not cut | Let the badge's text wrap, breaking anywhere, in place of cutting it |

Measured and passing: the badge's text is 11.25 pixels at 1,280 and 12
below 768 (R10, at least 11); its contrast is 10.4 to 1 dark and 11.5 to
1 light (R14); "Proposed" is about 8.6 to 1 dark and 6.4 to 1 light, by
my reading of a tinted background; where a piece came from is said in
words (R16); the badge matches the count and label badges beside it
(R3, by eye).

Not checked: R8 and R26, the page while loading, which this change does
not touch; R24, R25 and R28, since the change adds no form and no error
on screen; R29, since a piece is accepted from a terminal; R31, since
the change adds no movement and reduce-motion was not turned on.

## Integration tests

`pnpm run test`, run in this worktree after the last change to code,
with the installed launcher's folders taken off `PATH` (one existing
test reads the real `PATH`). Exit code 0; 13 of 13 tasks.

| Package | Passed | Failed | Skipped              |
| ------- | ------ | ------ | -------------------- |
| shared  | 101    | 0      | 0                    |
| core    | 1,416  | 0      | 1 (an existing skip) |
| harness | 1,162  | 0      | 0                    |
| mcp     | 93     | 0      | 0                    |
| cli     | 682    | 0      | 0                    |
| viewer  | 316    | 0      | 0                    |
