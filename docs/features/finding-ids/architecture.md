# Review findings keep their ids — architecture

## Approach

A review document already numbers its findings. What is missing is memory: something that remembers the ids after the document is rewritten, and asks for each one. The memory is the ledger. A new shipped gate, `findings-answered`, reads the review document at every judging of a review phase and hands the engine a **kept review**: the verdict, whether it approves, the findings and the answers it could read. The engine writes that into the entry of the gate in the judging's `gates.evaluated` event, which it writes anyway. On a later visit the engine reads the kept reviews of the earlier visits back out of those events and gives the gate the earlier findings; the gate fails until each has an answer, and fails an approving verdict over a serious finding answered open. The same reading feeds the status text, the reviewer's instructions and the report.

The split follows what is already there: knowledge of a document's layout lives in gate scripts, and the ledger, visits and views live in the engine. The engine never reads the review document, and the gate never reads the ledger.

## Components

- `packages/core/src/loop/kept_review.ts` — `keptReviewSchema` and the types taken from it. New.
- `packages/core/src/loop/gates.ts` — a gate's outcome and result may carry `review`; `GateContext` gains the optional `earlierFindings()`. Changed.
- `packages/core/src/engine/review_findings.ts` — reads kept reviews from the ledger: `earlierFindings`, `findingEndings`. New.
- `packages/core/src/engine/advance.ts` — `gateContext` supplies `earlierFindings`; `recordGateResults` writes `review` into the event. Changed.
- `packages/core/src/engine/context.ts`, `status.ts`, `describe.ts` — the status view and text gain the earlier findings. Changed.
- `packages/core/src/engine/instructions.ts` — the reviewer's instructions are given the earlier findings as data. Changed.
- `packages/core/src/engine/run_artifacts.ts` — `runView` gains `findings`. Changed.
- `packages/harness/flows/shared/gates/findings-answered.mjs` — the gate. New.
- `packages/harness/scripts/flows/lib.cjs` — adds the gate to five review phases; words the skills, the instructions and the reports' tail. Changed. The sixteen files generated from it are rewritten by `flows:generate`.
- The READMEs of `packages/core/src/engine`, `packages/core/src/loop` and `packages/harness`, `docs/GUIDE.md`, the viewer's guide, `docs/ARCHITECTURE.md`. Changed. `site/docs.html` and `site/run-graph.js` are regenerated.

The kept review:

```ts
const SEVERITIES = ['Critical', 'Important', 'Minor'] as const;
const STATUSES = ['closed', 'open'] as const;

interface KeptFinding {
  readonly id: string; // "R-3": letters, a hyphen, digits; at most 20 characters
  readonly severity: (typeof SEVERITIES)[number];
  readonly problem: string; // one line, at most 300 characters
}
interface KeptAnswer {
  readonly id: string;
  readonly status: (typeof STATUSES)[number];
}
interface KeptReview {
  readonly verdict: string; // at most 40 characters; '' when none is set
  readonly approved: boolean;
  readonly findings: readonly KeptFinding[]; // at most 200
  readonly answers: readonly KeptAnswer[]; // at most 1,000
}
```

What the engine reads back:

```ts
/** Findings kept on visits before the current one: each id once, as first kept. */
function earlierFindings(conn, runId, phaseId): KeptFinding[];

interface FindingEnding extends KeptFinding {
  readonly phase: string;
  readonly ending: 'closed' | 'open' | 'not answered';
}
/** Each finding kept on a visit whose review did not approve, and how a later visit answered it. */
function findingEndings(conn, runId): FindingEnding[];
```

The gate's options: `area` and `doc` as the other document gates take them; `ids` (default `R`); `section` (default `Findings`); `answers` (default `Earlier findings`); `key` (default `review_verdict`) and `approve` (default `approve`); `max` (default 200).

## File placement

- `packages/core/src/loop/kept_review.ts` — used by: `packages/core/src/loop/gates.ts` and `packages/core/src/engine/review_findings.ts`. Kind: source. Role: the schema of what a gate may keep of a review, and its types. Copies: `packages/core/src/loop/waivers.ts`, beside it, which holds the shapes the waivers feature added to gates; its test `kept_review.test.ts` sits beside it as `waivers.test.ts` does.
- `packages/core/src/engine/review_findings.ts` — used by: `advance.ts`, `status.ts`, `instructions.ts` and `run_artifacts.ts` in the same folder. Kind: source. Role: reads what earlier judgings of a run kept, for an answer and a report. Copies: `packages/core/src/engine/residue.ts`, beside it, a module of the same kind; its test `review_findings.test.ts` sits beside it.
- `packages/harness/flows/shared/gates/findings-answered.mjs` — used by: the review phase of the five shipped flows, through their loop files. Kind: a shipped gate script. Role: reads the review document and applies the rules. Copies: `packages/harness/flows/shared/gates/spec-compliance.mjs`, beside it; shared gates are found by folder, so nothing registers it. Its test `packages/harness/src/gate_findings_answered.test.ts` sits where the other `gate_*.test.ts` files do.
- `site/docs.html`, `site/run-graph.js` and the sixteen files under `packages/harness/flows/` that the plan lists — exist; generated, never edited by hand.
- No file goes in `apps/`: no command or tool changes.

## Data flow

1. A review phase is judged. `gateContext` builds the context with `earlierFindings: () => earlierFindings(db, run.id, phase.id)`.
2. `findings-answered` reads the review document through `readDoc`. It takes the findings from the table rows of the findings section, and the answers from the lines of the "Earlier findings" section. A document it cannot read, two rows with one id, a row whose severity is not one of the three, or more than 200 findings fail the gate and keep nothing.
3. It asks the context for the earlier findings. Any without an answer fail the gate, with up to 20 ids, the total and the line to write. A serious one answered `open` under the approving verdict fails it too.
4. Pass or fail, it returns `review`. `customGate` parses it with `keptReviewSchema`; what does not fit is dropped, as an unreadable list of waivable findings is today.
5. `recordGateResults` adds `review` to that gate's entry in the `gates.evaluated` payload, inside the transaction that records the judging. The row in `gate_results` is unchanged.
6. On any later read, `review_findings.ts` selects the run's `gates.evaluated` and `phase.entered` events in order (at most 5,000), parses each payload with a schema, and groups the kept reviews by visit: a visit starts at a `phase.entered` for the phase, and is represented by the last review kept in it. `earlierFindings` takes every visit before the latest entry; `findingEndings` takes each visit whose review did not approve and looks for answers in the last review kept after it.
7. The status shows the earlier findings of the current phase (50 at most, with the total); `issueInstructions` puts the same list in the data of the instructions it renders; `runView` gives the report the endings.

## Decisions

- **D-1** Use OPT-1: a gate script reads the document, with the helpers the other gates use. Why: the layout of a review document belongs to the flows, as the layout of every other document does, and a parser would be the scripts' first dependency.
- **D-2** The kept review travels in the `gates.evaluated` event, on the entry of the gate that kept it. Why: a later visit is judged by it, so it must be where the ledger's chain holds it; the row's evidence can be edited and is cut at 16,000 characters. A field on an existing kind needs no migration and no new sentence in the viewer, and an older event reads as keeping nothing (AC-25).
- **D-3** The engine reads kept reviews from events, never from `gate_results`. Why: the same reason; and the review of the previous feature found exactly this fault in a report that read a row.
- **D-4** A visit counts as its last kept review. Why: the stop hook judges a phase while the document is half written; what the reviewer left when the visit ended is what the review said (AC-4).
- **D-5** An earlier finding keeps the severity and problem it was first kept with. Why: otherwise a later document could turn an Important finding into a Minor one and answer it open (AC-17).
- **D-6** Every earlier visit's findings are asked for on every later visit, answered before or not. Why: the work has changed again, and a finding closed on the second visit can be opened by the third change (AC-18).
- **D-7** The gate keeps a review even when it fails. Why: the first visit's verdict is `changes`, and that judging is the one whose findings matter.
- **D-8** The gate says with the kept review whether the verdict approves. Why: the report must tell a visit that sent the work back from one that passed, and only the gate's options know which word approves.
- **D-9** `earlierFindings` is an optional member of `GateContext`. Why: five other callers build a context with no run behind it (`gate test`, rehearsal, CI, routing checks), and `waivers` set the pattern; a gate reads its absence as "none".
- **D-10** The earlier findings are printed in the reviewer's instructions as well as the status. Why: in the feature flow the review is written by a fresh session that reads the instructions and not the status. They are marked there as material from an earlier review to check, not as instructions, inside a tag that carries the fingerprint like the specification and the change. They are not part of the fingerprint, which stays the specification and the change.
- **D-11** Only table rows of the findings section are findings. Why: every review skill and the reviewer's instructions prescribe that table, and reading loose lines would turn a sentence that mentions `R-3` into a finding.

## Alternatives rejected

- OPT-2, a Markdown parser (`remark-gfm`): rejected because gate scripts are copied into each repository and run with no packages of their own; it would mean a dependency in core and the document's layout known there. To be looked at again if review documents turn up that the row reader misreads.
- OPT-3, findings recorded by tool calls: rejected because the review document, which a person reads and the plan is traced against, would become a second copy that nothing holds to the first.
- A table of findings with its own event kind: rejected for now because it needs a migration and the owner's agreement to a new kind, and nothing here queries findings across runs.
- Refusing the review's evidence record instead of failing a gate: rejected because recording evidence reads no file today, and a gate's message already reaches the agent as "why you are not done yet".
- Comparing a later finding's text with the earlier one to catch a reused id: rejected because a reviewer may reword a finding; the id and its first severity are what is held (the specification's last non-goal).
