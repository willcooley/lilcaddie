# lilcaddie — audit

Checked on 2026-12-12 against `design.md`, `research.md` and `survey.md`:
`AGENTS.md`, `conventions.md`, `decision-trees.md`, the three files under
`templates/` and the two rows added to `docs/README.md`. `CLAUDE.md`,
`.editorconfig` and every source file are unchanged, as the design says
(`git status` shows only `AGENTS.md`, `docs/README.md` and this run's
folder).

The same session wrote and audited these files. The checks below are the
mechanical ones, each run rather than assumed: every rule id was counted in
each file, every path and link named in the written files was tested for
existence, and the code was searched where a rule makes a claim about it.

## Traceability

"In an instruction file" names where an agent meets the rule: `AGENTS.md`
with the id beside it, or `conventions.md`, which `AGENTS.md` links to in
its "Before your first edit" section. "Trees" means `decision-trees.md` also
ends a branch in it.

| Rule | In conventions.md | In an instruction file            | Source checked                                                                                        |
| ---- | ----------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| R-1  | yes               | AGENTS.md; trees                  | F-51: the `CLAUDE.md` block says exactly this                                                         |
| R-2  | yes               | AGENTS.md; trees                  | F-52: `docs/ENGINEERING.md` calls itself binding                                                      |
| R-3  | yes               | AGENTS.md (no id, see A-1); trees | F-50: the sentence was already in `AGENTS.md`                                                         |
| R-4  | yes               | AGENTS.md; trees                  | F-45, F-52: N2 and N3 say so                                                                          |
| R-5  | yes               | AGENTS.md; trees                  | F-16, SRC-24: Oxlint obeys inline comments, the second program refuses them                           |
| R-6  | yes               | conventions.md; trees             | F-61, F-52 (R2, N5); SRC-13 lists what Zod has built in                                               |
| R-7  | yes               | conventions.md; trees             | SRC-10, SRC-15, SRC-28 each name a newer documented major; F-3, F-10, F-11 the installed one          |
| R-8  | yes               | conventions.md                    | F-9, F-23, SRC-12: `z.infer` and `safeParse` as stated                                                |
| R-9  | yes               | conventions.md                    | SRC-13, SRC-14; the code already uses `z.strictObject` and `z.looseObject` and no Zod 3 form          |
| R-10 | yes               | conventions.md                    | SRC-15, SRC-39, F-10; the one `sql.raw` in the code is in a test, on a constant statement             |
| R-11 | yes               | conventions.md                    | SRC-17, F-38 (N4)                                                                                     |
| R-12 | yes               | AGENTS.md (rule 6)                | F-24, SRC-19: the driver commits at the first `await`                                                 |
| R-13 | yes               | conventions.md; trees             | F-29, SRC-20 (5000 ms), SRC-21 (`toThrow` with no argument)                                           |
| R-14 | yes               | conventions.md                    | F-11, SRC-28, SRC-29                                                                                  |
| R-15 | yes               | conventions.md                    | F-14, SRC-26, SRC-27; "use an existing component first" rests on R-6's order, not a source of its own |
| R-16 | yes               | conventions.md                    | F-30, SRC-11                                                                                          |
| R-17 | yes               | AGENTS.md (rule 4)                | F-23, F-36, SRC-36                                                                                    |
| R-18 | yes               | AGENTS.md (rule 5)                | F-52 (D2), SRC-35 (A10)                                                                               |
| R-19 | yes               | AGENTS.md (rule 10)               | F-22, SRC-35 (A10)                                                                                    |
| R-20 | yes               | conventions.md                    | F-52 (D1, D3), SRC-36: reject, do not continue with partly validated data                             |
| R-21 | yes               | conventions.md                    | F-28 (D12)                                                                                            |
| R-22 | yes               | conventions.md                    | F-52 (D10), SRC-8 (`timeout`), SRC-36 (size limits)                                                   |
| R-23 | yes               | AGENTS.md (rule 8)                | F-27, F-36, SRC-16                                                                                    |
| R-24 | yes               | AGENTS.md (rule 7)                | F-26 (D9)                                                                                             |
| R-25 | yes               | conventions.md                    | F-15, F-52 (G2, T1), SRC-5                                                                            |
| R-26 | yes               | AGENTS.md (rule 9)                | F-4, F-21, SRC-4 (extensions), SRC-5                                                                  |
| R-27 | yes               | conventions.md; trees             | F-31, F-34, F-62                                                                                      |
| R-28 | yes               | AGENTS.md; trees                  | F-39, F-41: each prefix named is in `git branch -a`                                                   |
| R-29 | yes               | AGENTS.md; trees                  | F-42, SRC-53, SRC-58                                                                                  |
| R-30 | yes               | AGENTS.md; trees                  | F-42, F-20, SRC-40; followed in this run: the install ran from the frozen lockfile                    |
| R-31 | yes               | AGENTS.md; trees                  | F-48, F-40, F-33                                                                                      |
| R-32 | yes               | AGENTS.md                         | F-39, F-43, SRC-59                                                                                    |
| R-33 | yes               | AGENTS.md                         | F-43: the example is a real commit subject                                                            |
| R-34 | yes               | AGENTS.md; trees                  | F-37, F-46, F-57, SRC-47; `start --worktree` is supported by `docs/GUIDE.md` only (A-3)               |
| R-35 | yes               | AGENTS.md; trees                  | F-51, F-61                                                                                            |
| R-36 | yes               | conventions.md                    | SRC-30 (read-only mode exists), F-40                                                                  |
| R-37 | yes               | conventions.md; trees             | SRC-31, SRC-32, SRC-47                                                                                |
| R-38 | yes               | conventions.md                    | SRC-44, F-36; `isInside` is in `packages/shared/src/glob.ts`                                          |
| R-39 | yes               | conventions.md                    | SRC-8, SRC-38, F-36                                                                                   |
| R-40 | yes               | AGENTS.md (rule 11)               | SRC-41, SRC-43, F-36                                                                                  |
| R-41 | yes               | AGENTS.md (rule 12)               | F-20, SRC-40, SRC-50                                                                                  |
| R-42 | yes               | AGENTS.md (rule 13)               | SRC-45, SRC-46, F-36                                                                                  |
| R-43 | yes               | conventions.md                    | F-33, F-37, SRC-35 (A01), SRC-47                                                                      |
| R-44 | yes               | conventions.md                    | F-44, F-46, SRC-48, SRC-49                                                                            |

The design lists R-1 to R-5, R-17 to R-19, R-23, R-24, R-26, R-28 to R-35
and R-40 to R-42 for `AGENTS.md`. All are there with their ids except R-3
(A-1). R-12 is there as well, because the existing rule 6 is that rule; the
design did not list it, and nothing was added to state it.

The other direction: `AGENTS.md` was read line by line for a rule that is
not in the design. Every added line carries an `R-` id except one phrase in
the layout (A-2). Lines that were there before this run are unchanged in
wording; rules 9 and 10 gained a clause each, from R-26 and R-19.

## OWASP coverage

| Research finding                         | Rule that enforces it        | Where it is written                          |
| ---------------------------------------- | ---------------------------- | -------------------------------------------- |
| SRC-35 A01 Broken Access Control         | R-34, R-38, R-43             | AGENTS.md (R-34); conventions.md "Security"  |
| SRC-35 A02 Security Misconfiguration     | R-5, R-44                    | AGENTS.md rule 1; conventions.md             |
| SRC-35 A03 Software Supply Chain         | R-30, R-31, R-41, R-44       | AGENTS.md rule 12, "Branches and worktrees"  |
| SRC-35 A04 Cryptographic Failures        | R-24, R-43                   | AGENTS.md rule 7; conventions.md             |
| SRC-35 A05 Injection                     | R-10, R-22, R-39             | conventions.md                               |
| SRC-35 A06 Insecure Design               | R-21                         | conventions.md                               |
| SRC-35 A07 Authentication Failures       | R-40, R-43                   | AGENTS.md rule 11; conventions.md            |
| SRC-35 A08 Integrity Failures            | R-11, R-12, R-17             | AGENTS.md rules 4 and 6; conventions.md      |
| SRC-35 A09 Logging and Alerting Failures | R-12, R-40                   | AGENTS.md rules 6 and 11                     |
| SRC-35 A10 Exceptional Conditions        | R-18, R-19, R-20, R-21       | AGENTS.md rules 5 and 10; conventions.md     |
| SRC-36 input validation                  | R-8, R-9, R-17, R-20, R-22   | AGENTS.md rule 4; conventions.md             |
| SRC-37 Node.js                           | R-17, R-19, R-22, R-39, R-40 | conventions.md                               |
| SRC-38 OS command injection              | R-39                         | conventions.md                               |
| SRC-39 query parameterization            | R-10                         | conventions.md                               |
| SRC-40 npm                               | R-30, R-34, R-41             | AGENTS.md rule 12                            |
| SRC-41 secrets                           | R-40                         | AGENTS.md rule 11                            |
| SRC-42 deserialization                   | R-17                         | AGENTS.md rule 4                             |
| SRC-43 logging                           | R-22, R-40                   | AGENTS.md rule 11; conventions.md            |
| SRC-44 path traversal                    | R-38                         | conventions.md                               |
| SRC-45, SRC-46 LLM01 Prompt Injection    | R-42, R-31                   | AGENTS.md rule 13                            |
| SRC-47 LLM06 Excessive Agency            | R-34, R-37, R-43             | AGENTS.md (R-34); conventions.md             |
| SRC-48 GitHub Actions                    | R-44                         | conventions.md                               |
| SRC-49 trusted publishing                | R-44, R-34                   | conventions.md; AGENTS.md (release branches) |
| SRC-50 pnpm supply chain                 | R-41, R-30                   | AGENTS.md rule 12                            |

Every security finding in `research.md` has a rule. Two are thin and are
said to be so in the design: A04 and A07 have no rule that adds anything of
their own, only rules that forbid weakening what exists; a change to
signing, tokens or the viewer's key is left to the owner as a design change.

## Contradictions

Pairs that speak about the same thing were compared across `AGENTS.md`,
`CLAUDE.md`, `docs/ENGINEERING.md`, `CONTRIBUTING.md`, `conventions.md` and
`decision-trees.md`.

- **Searching for existing code.** `docs/ENGINEERING.md` R2 says
  `rg "export function" packages/shared/src`; R-6 and R-35 say to ask the
  code map first. An agent can follow both (map first, search where the map
  is not there), and `conventions.md` says so under R-6. The owner approved
  leaving the binding document as it is (design, open question 5). Kept as
  A-6, Minor.
- **Asking first.** `AGENTS.md` "Ask the user first", `CONTRIBUTING.md`
  "Ask first" and R-31 agree; R-31 adds pull requests, which neither older
  list forbids or allows. No contradiction.
- **A person's commands.** The older bullet in `AGENTS.md` names four; the
  new bullet under it adds the rest. They do not conflict. `lilcaddie start
--worktree` is forbidden by R-34 and offered by nothing else.
- **Merging.** R-32 forbids squashing `develop` into `main` and says
  nothing of feature branches; no other file states a merge method.
- **Zod forms.** R-9 forbids the Zod 3 forms; the code uses none of them,
  so the rule does not contradict the code it governs.
- **Examples.** The write skill asks for a do and a don't example under
  each rule; the approved design says `conventions.md` copies no example
  and points to `docs/ENGINEERING.md` and to files instead. The design was
  followed. Recorded as A-5, Minor, because the two instructions differ.

None found that an agent cannot follow.

## Framework first

For each built-in feature in `research.md`, no written rule or template
tells an agent to write its own:

- Zod (SRC-12 to SRC-14): R-8, R-9 and `templates/boundary_parser.md` use
  `z.object`, `z.infer`, `safeParse`, `z.strictObject`, `z.enum`. All exist
  in Zod 4, the major installed (4.6.7).
- Drizzle (SRC-15 to SRC-17): R-10 and R-11 name `sql`, `$inferSelect` and
  `drizzle-kit generate --custom`, which exist in 0.45.4 and 0.31.11 and are
  in use.
- better-sqlite3 (SRC-19): R-12 follows the driver's rule on asynchronous
  callbacks.
- Vitest (SRC-20, SRC-21): R-13 uses the default timeout and
  `allowLongTests`, which exists in `packages/testing/src/slow.ts`.
- pnpm (SRC-9 to SRC-11): R-16 and R-41 name `catalog:`,
  `minimumReleaseAge`, `trustPolicy` and `onlyBuiltDependencies`, all
  present in `pnpm-workspace.yaml` and valid for pnpm 10.
- Two built-ins are deliberately not used, and the design says so:
  Zod's `.brand()` and `.readonly()`. The project brands ids in
  `packages/shared` (`parseId` exists in `packages/shared/src/ids.ts`) and
  marks `readonly` in interfaces. This is the project's consistent
  convention, kept on purpose, not custom code preferred by accident.

Every path named in `AGENTS.md`, `conventions.md`, `decision-trees.md` and
the templates exists, and every relative link resolves (checked by script).
Every command named is one `app_context` lists or a script of
`packages/core/package.json` (`db:generate`). The code in the three
templates is taken from `packages/core/src/store/store.ts` and
`store.test.ts`; the test name quoted in `templates/resource_function.md` is
at `store.test.ts:128`.

## Findings

- A-1 [Minor] `AGENTS.md`: R-3 is stated (the sentence about the status
  table in `docs/GUIDE.md`, there before this run) but carries no `R-3`
  mark, while the design lists R-3 for `AGENTS.md`. Add "(R-3)" after the
  sentence.
- A-2 [Minor] `AGENTS.md` layout, line for `.github/`: "ask before changing
  a workflow". The design has this only as a branch of the "Before writing
  code" tree; R-31's list does not include workflow files. Either add
  workflow files to R-31 in a later run or drop the phrase.
- A-3 [Minor] R-34 lists `lilcaddie start --worktree`. `docs/GUIDE.md` says
  "only a person may make one", but no `F-` item in `survey.md` records
  that; F-57 does not name it. The rule is right; its support is one step
  outside the survey.
- A-4 [Minor] `conventions.md`, "MCP servers": the table has three rows;
  the design's has a fourth, the Drizzle Kit MCP server, marked "not
  recommended yet". Nothing tells an agent to use it, so no rule is lost.
- A-5 [Minor] `conventions.md` points to examples instead of giving a do
  and a don't under each rule. This follows the approved design and not the
  write skill's step 1.
- A-6 [Minor] `docs/ENGINEERING.md` R2 still says to search with `rg`,
  beside R-6 and R-35. Left by the owner's approval of the design.

No Critical or Important finding.

After the run was approved and completed, the owner asked for A-1 to A-4
to be fixed, outside the run: `AGENTS.md` now marks R-3; R-31 in
`design.md`, `conventions.md` and `AGENTS.md` now includes changing a
workflow file under `.github/`; `survey.md` has F-63 for
`start --worktree`, which R-34 now cites; and the conventions table has the
Drizzle Kit MCP row. A-5 and A-6 stay as the design chose. No gate of the
run checked these four edits.

Not a finding about the instructions, but met while following R-4: on this
machine `pnpm run verify` passed only when its tasks had first been run one
at a time (`turbo run … --concurrency=1`, as CI does) and with the folders
that hold a `lilcaddie` command taken off the `PATH`. Run all at once
beside other sessions, three to five MCP tests timed out at five seconds,
different ones each time; with `lilcaddie` on the `PATH`,
`apps/cli/src/cli_install.test.ts` fails one doctor test. Neither is
touched by this run, which changes no source.

## Verdict

`pass`. All 44 rules are in `conventions.md`, each reaches an agent through
`AGENTS.md` or the file it links to, each cited source says what the rule
claims, every OWASP item has a rule, and no two instructions conflict. Six
Minor findings are open, for the owner to see at approval; none stops an
agent from following the instructions as written.
