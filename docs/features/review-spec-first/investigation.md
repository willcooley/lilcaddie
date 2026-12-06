# A code review asks first whether the change does what was asked — investigation

## How it works today

The code review of four flows is one function, `reviewLoop(g, back)` in `packages/harness/scripts/flows/lib.cjs` (line 1049). The feature loop uses it at line 962 (`reviewLoop(g, 'implement')`), the bug loop in `scripts/flows/bug-migration-debt.cjs` at line 803 (`reviewLoop(g, 'fix')`), and the migration and debt loops at line 1402 (`reviewLoop(g, cfg.changeId)`). Its gates are `g.doc('review', ['Scope', 'Findings', 'Verdict'])` and `g.equals('review_verdict', 'approve')`; its policy is `onFail: {retry: 1, then: {goto: back}}`.

`emit` in `lib.cjs` (line 558) then rewrites the review phase of each flow:

- `reworkRoute` finds the review phase by its `output-equals` gate on `review_verdict` (line 368) and sends a failure back to the phase where tests are written, not to `back`.
- At the review phase it adds the `evidence` gate of kind `review` and a trace gate `trace:R:review>plan`, which applies only when `review_verdict` is `changes` (lines 457 to 493).
- It adds "Record the review" to the skill's steps and a handoff (lines 597 to 610).

The skill the agent reads is `SPECS.review` in `scripts/flows/feature-specs.cjs` (line 782). Its steps are ten passes in one list: pass 1 is correctness against each acceptance criterion; passes 2 to 4 are edges, gaps in verification and fit; passes 5 to 10 come from `REVIEW_STEPS` in `scripts/flows/practices.cjs` (line 123). Every finding goes into one "Findings" table with `R-` ids, and a criterion not met is one kind of Critical finding. Nothing records, criterion by criterion, that each was checked, and no gate looks at the criteria during review.

The bug, migration and debt flows take the feature skill and adapt its words with `adapt(source, replacements)` (`lib.cjs` line 213). The bug flow maps `spec.md` to `bug.md` and "the spec" to "the bug report" (`bug-migration-debt.cjs` line 373). The migration and debt flows map `AC-` to `B-`, "acceptance criterion" to "behaviour to preserve", "criteria" to "behaviours" and `spec.md` to `scope.md` (line 872). Each flow's phase may also override `read` with `over` (lines 797 and 1396).

The criteria each flow is held to are already named by its trace gates: `g.trace('spec', 'AC', …)` in the feature loop (lines 889, 941, 954), `g.trace('bug', 'AC', …)` in the bug loop (lines 622, 774), and `g.trace('scope', 'B', …)` in the migration and debt loops (lines 1111, 1255, 1331, 1476).

Gates are hand-written files in `packages/harness/flows/shared/gates/`, copied into a project on install. They import only `./lib/work.mjs`: `readDoc` finds `docs/<area>/<slug>/<doc>.md` and refuses with "<rel> does not exist. Write it." (line 29); `sectionBody`, `withoutCode`, `idsIn` and `hasWord` read documents. `gatesFor(area)` in `lib.cjs` (line 239) builds the gate entries of a loop, putting `area` into every custom gate's options. `criteria-verifiable.mjs` is the nearest pattern: it reads one section, judges each id on its lines, names every refused id in one message, and caps the count at `MAX_CRITERIA` (200).

## Relevant code

- `packages/harness/scripts/flows/lib.cjs` — `reviewLoop`, `gatesFor`, `emit`, `reworkRoute`, `adapt`: the review phase of four flows is built here.
- `packages/harness/scripts/flows/feature-specs.cjs` — `SPECS.review`: the review skill, its template, steps, MUST and MUST NOT rules; `MAX_CRITERIA`.
- `packages/harness/scripts/flows/practices.cjs` — `REVIEW_STEPS` (passes 5 to 10) and `REVIEW_MUST`, shared with other flows' reviews.
- `packages/harness/scripts/flows/bug-migration-debt.cjs` — the bug, migration and debt loops, their replacements and their review phases.
- `packages/harness/flows/shared/gates/criteria-verifiable.mjs` and `lib/work.mjs` — the pattern for a gate that judges ids in a section.
- `packages/harness/src/flows.test.ts` — drives the feature (line 902), bug (line 1534) and migration (line 1658) flows end to end, writing `review.md` with `sections(['Scope', 'Findings', 'Verdict'])`; holds the installed-gates list and the return-visit tests (lines 1372 and 2039).
- `packages/harness/src/flows_trace.test.ts` — checks which phases name which gates and what the skills show.
- `packages/harness/src/gate_criteria_verifiable.test.ts` — how a gate file is tested on its own.
- `packages/harness/src/false_blocks.test.ts` and `fixtures/false-blocks/` — correct work a gate must not block.
- `docs/ARCHITECTURE.md` — the shared-gates table, near line 985.
- `packages/harness/src/flows_testing.test.ts`, `scripts/flows/security.cjs` — the testing and security flows have reviews of their own, not built by `reviewLoop`.

## Constraints

- Generated files (`flows/*/loops/*.json`, `flows/*/skills/*/SKILL.md`) are written by `pnpm --filter @lilcaddie/harness flows:generate` and checked by `flows:check`; never edited by hand.
- A gate file imports only from `./lib/work.mjs`, because it is copied into projects.
- One source of truth (R1): the list of criteria ids and the cap of 200 already exist (`trace` arguments, `MAX_CRITERIA`); the new gate takes them as options, not as copies.
- The word replacements change the skill text for the other flows: any heading or word the gate looks for must survive `adapt`, or be passed to the gate per flow.
- Test files are protected from `implement` onward: tests that drive the four flows have to change in the tests phase.
- Another session's work, on the reviewer's instructions (`run/review-prompt`), changes `reviewLoop`, the feature review skill and `flows.test.ts`. The second of the two to land will meet conflicts in those files.

## Unknowns

- Whether the reviewer-instructions work reads the required sections of `review.md` from the `doc-complete` gate. If it does, new sections reach its instructions on their own; finding out means reading that branch once it lands.
- How agents fill the two sections in practice: no run has written one yet. The first runs after this lands will show it.
