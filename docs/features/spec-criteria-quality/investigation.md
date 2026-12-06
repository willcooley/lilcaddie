# A specification is held to the quality of its acceptance criteria — investigation

## How it works today

The feature loop's `spec` phase has one custom gate and one output. In
`packages/harness/scripts/flows/lib.cjs` (lines 816-836) the phase is declared
with `g.doc('spec', ['Summary', 'Acceptance criteria', 'Non-goals', 'Open questions'], {ids: 'AC', forbid: ['NEEDS CLARIFICATION']})`,
where `g.doc` (`gatesFor`, lines 230-238) builds
`{type: 'custom', name: 'doc-complete', options: {area, doc, sections, ...}}`.
The generator writes that into
`packages/harness/flows/feature/loops/feature.json` (lines 38-66).

`packages/harness/flows/shared/gates/doc-complete.mjs` is the gate. Its
default export takes `(context, gate)`, reads the document with `readDoc`,
and collects problems: a named section missing or empty (`sectionBody`), no
id with the given prefix (`idsIn` over `withoutCode`), too few diagrams or
links, a name not mentioned (`hasWord`), a forbidden marker present. It
returns `{pass, message, evidence}`. It never reads what a criterion says.

Run against a specification whose two criteria are "be fast and easy to use"
and "be thread-safe", with the feature loop's own options, it answers
`pass: true, 'docs/features/csv-export/spec.md is complete.'` (recorded as
evidence of kind `investigation`).

The skill's text comes from `packages/harness/scripts/flows/feature-specs.cjs`
(`skill('spec', ...)`, lines 63-128): the template, the steps, the MUST and
MUST NOT lists and the "Done when" list. It already tells the agent not to
write a criterion "that cannot be tested", and to make each "observable from
outside the code"; nothing holds it to either. `lib.cjs` `renderSkill` (line 62) turns the object into `SKILL.md`; `§` stands for a backtick.

Everything under `packages/harness/flows/` except `flows/shared/gates/` is
generated (`HAND_WRITTEN = ['shared/gates']` in
`packages/harness/scripts/flows/generate.cjs`, line 8). The gates are
hand-written `.mjs` files that are copied into a project's
`.lilcaddie/gates/`, so a gate can import only from `./lib/` beside it.

## Relevant code

- `packages/harness/flows/shared/gates/doc-complete.mjs` — today's only gate on spec.md; the shape a new gate follows.
- `packages/harness/flows/shared/gates/lib/work.mjs` — `readDoc`, `sectionBody`, `withoutCode`, `hasWord`, `idsIn`, `labelled`, `notApplicable`: to call, not write again. `hasWord` is case-sensitive; `labelled(line, label)` reads a `Label: value` line.
- `packages/harness/flows/shared/gates/` — where a new gate file goes.
- `packages/harness/scripts/flows/lib.cjs` — `gatesFor` and the feature loop's `spec` phase: where the gate is added to the loop.
- `packages/harness/scripts/flows/feature-specs.cjs` — the `spec` skill's template, rules and "Done when".
- `packages/harness/scripts/flows/practices.cjs` — `SPEC_MUST`, spread into the spec skill's MUST list; not opened beyond that name.
- `packages/harness/flows/feature/loops/feature.json`, `packages/harness/flows/feature/skills/lilcaddie-feature-spec/SKILL.md` — generated; rewritten by `flows:generate`, never by hand.
- `packages/harness/src/gates_still_catch.test.ts` — `judge(name, options, files)` imports a gate and runs it on fixture files: how a gate's refusals are tested.
- `packages/harness/src/false_blocks.test.ts` and `packages/harness/fixtures/false-blocks/` — one JSON case per piece of correct work a gate must not block, named `<gate>--<what>.json`.
- `packages/harness/src/flows_trace.test.ts` — "its skills say what its gates check": for `doc-complete`, the skill must name the document and each section.
- `packages/harness/src/flows.test.ts` — line 342 lists every installed gate by name (a new one must be added); `SPEC` at line 767 is the specification the feature flow is driven with end to end, and has no verification lines.
- `packages/harness/src/flows_generated.test.ts` — fails when a generated file has drifted from the scripts.
- `packages/harness/README.md` — lines 60-93 describe the flows and the gates.

## Constraints

- (a) Source is grouped by package and then by role: `packages/harness/src/hooks.ts`, `packages/harness/flows/shared/gates/doc-complete.mjs`.
- (b) A test sits beside the code in `src/`, also for gates that live elsewhere: `packages/harness/src/gates_still_catch.test.ts`, `packages/harness/src/gate_pr_ready.test.ts`.
- (c) Gates are kebab-case `.mjs` (`ids-traced.mjs`, `tasks-done.mjs`); TypeScript files are snake_case with `.test.ts` for tests (`flows_trace.test.ts`, `false_blocks.test.ts`); generator scripts are kebab-case `.cjs` (`feature-specs.cjs`).
- (d) Code shared by gates lives in `packages/harness/flows/shared/gates/lib/work.mjs`; code shared by generator scripts in `packages/harness/scripts/flows/lib.cjs`.
- (e) A gate imports only `node:` modules and `./lib/`; `lib.cjs` requires `feature-specs.cjs`, never the reverse; tests in `src/` import `@lilcaddie/core` and `@lilcaddie/testing`.
- A list the skill shows and the gate uses must have one source (ENGINEERING R1). The gate cannot import the scripts, so the list has to reach it through the gate's options in the loop file, written by the generator.
- Generated files are never edited; `pnpm --filter @lilcaddie/harness flows:generate` writes them.
- No check may be switched off, and `pnpm verify` must exit 0 (AGENTS.md).
- A gate's message is a prompt: it says what to do next.

## Unknowns

- Whether another flow reuses the feature `spec` skill or phase. A search for `base: 'spec'` in `packages/harness/scripts/flows/` found none, but the other flow scripts were not read.
- Whether documents outside `packages/harness` count or list the gates (the guide, the site, the viewer's docs) and would need the new one added. Not searched.
- Whether a test counts the lines or sections of the spec skill. Running the suite after the change will show it.
- Whether this repository's own installed copy in `.lilcaddie/` is refreshed by anything other than a person's install; it is untracked, so the run in progress keeps the gates it started with.
- The worktree has no `node_modules`; nothing has been built or tested in it yet.
- The branch `run/spec-quality` was cut from `fix/kept-run-review-findings` (7e9fca2), not from `develop`.
