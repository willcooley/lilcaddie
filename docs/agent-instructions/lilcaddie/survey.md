# lilcaddie — survey

Read from the repository at commit `d2388e8` (branch `run/agent-instructions`,
cut from `develop`) on 2026-12-12. Nothing was installed: the worktree has no
`node_modules`, so every version below is the one `pnpm-lock.yaml` resolves,
not one that was run.

## Languages and runtimes

- F-1 TypeScript 6.0.3, from the `catalog` in `pnpm-workspace.yaml`
  (`typescript: ~6.0.3`) and `pnpm-lock.yaml` (`typescript@6.0.3`). It is the
  only language of the source: 492 `.ts` and 39 `.tsx` files (`app_context`).
- F-2 Node.js `>=22.18` is what every package's `engines` asks for
  (`package.json`); the build is pinned to Node 22.23.5 in `mise.toml`, and
  `.github/workflows/ci.yml` installs `node-version: 22`. There is no
  `.nvmrc` or `.tool-versions`.
- F-3 pnpm 10.34.9, from `packageManager` in `package.json` and `pnpm` in
  `mise.toml`; `packages/harness/src/mise.test.ts` holds the two files to
  each other. The lockfile is `lockfileVersion: '9.0'`.
- F-4 Every package is an ES module (`"type": "module"`) compiled with
  `module` and `moduleResolution` `NodeNext`, `target` ES2023, and
  `verbatimModuleSyntax`, from `packages/typescript-config/base.json`.
  Imports therefore carry a `.js` extension (`./schema.js` in
  `packages/core/src/store/store.ts`).
- F-5 The compiler is strict beyond `strict`: `noUncheckedIndexedAccess`,
  `noPropertyAccessFromIndexSignature`, `noImplicitOverride`,
  `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`,
  `noUnusedParameters`, `useUnknownInCatchVariables`, from
  `packages/typescript-config/base.json`.
- F-6 `@types/node` 24.19.4 (`pnpm-lock.yaml`), newer than the Node 22 the
  code runs on, from the `catalog` range `^24.0.0` in `pnpm-workspace.yaml`.
- F-7 The remaining code is build and tool scripts in plain JavaScript
  (`.mjs`, `.cjs`, `.js`): `apps/cli/scripts/bundle.mjs`,
  `packages/harness/scripts/flows/generate.cjs`,
  `packages/oxlint-config/index.js`; and four HTML files under `site/`.

## Frameworks and libraries

Versions are the ones `pnpm-lock.yaml` resolves.

- F-8 Turborepo (`turbo`) 2.11.13 runs every task across the workspace;
  `turbo.json` makes `test` depend on `build` and `typecheck`/`lint` on the
  dependencies' builds.
- F-9 zod 4.6.7 validates outside data; types are taken from schemas with
  `z.infer` (`sandboxMarkerSchema` in `packages/core/src/store/store.ts`).
  69 non-test source files call `.safeParse(`.
- F-10 better-sqlite3 13.2.0 is the SQLite driver, with drizzle-orm 0.45.4
  over it and drizzle-kit 0.31.11 generating migrations
  (`packages/core/src/store/store.ts`, `packages/core/package.json` script
  `db:generate`). better-sqlite3 is installed from its prebuilt binaries,
  with its install script deliberately not allowed (`pnpm-workspace.yaml`).
- F-11 `@modelcontextprotocol/sdk` 1.32.2 is the MCP server
  (`apps/mcp/src/server.ts` imports `@modelcontextprotocol/sdk/server/mcp.js`
  and registers tools with zod schemas).
- F-12 `@a2a-js/sdk` 1.3.0 serves the Agent2Agent protocol
  (`packages/core/package.json`, export `./a2a` →
  `packages/core/src/a2a/server.ts`), and `@agentclientprotocol/sdk` 2.9.1
  drives a harness over ACP (`packages/harness/src/acp.ts`).
- F-13 web-tree-sitter 0.27.2 with nine grammar packages builds the code
  map (`packages/core/src/codemap/`); only each grammar's prebuilt `.wasm`
  is read, never its native addon (`pnpm-workspace.yaml`,
  `ignoredBuiltDependencies`).
- F-14 The viewer's page is React 19.3.1 with `@base-ui/react` 1.9.0,
  Tailwind CSS 4.3.5 (`@tailwindcss/cli`), `@xyflow/react` 13.0.3,
  `lucide-react` 1.83.0 and mermaid 12.3.0, all `devDependencies` bundled by
  esbuild (`packages/viewer/package.json`, `scripts/bundle_web.mjs`).
  axe-core 4.14.1 is there for accessibility tests.
- F-15 Vitest 5.1.1 is the test runner (`"test": "vitest run"` in each
  package); 226 test files sit beside the code as `*.test.ts(x)`. The
  lockfile also holds a vitest 5.1.2 entry.
- F-16 Oxlint 1.94.0 with `oxlint-tsgolint` 7.0.2008 (type-aware rules) is
  the linter. One shared configuration, `packages/oxlint-config/index.js`,
  with a local plugin of two rules (`plugin.js`) and a second program,
  `lilcaddie-no-inline-config` (`no_inline_config.js`), that every `lint`
  script runs to refuse inline disable comments.
- F-17 Prettier 3.10.1 owns formatting, with gts's settings
  (`.prettierrc.json`: single quotes, no bracket spacing, `es5` trailing
  commas, width 80). `.editorconfig` and `.gitattributes` fix LF line ends.
- F-18 esbuild 0.28.2 bundles the two published programs
  (`apps/cli/scripts/bundle.mjs`, `apps/mcp/scripts/bundle.mjs`); a second
  copy, 0.25.12, is held by an `overrides` entry for drizzle-kit
  (`pnpm-workspace.yaml`).
- F-19 smol-toml 1.9.1 reads `agents.toml` and harness configuration
  (`packages/harness/src/agents_toml.ts`).
- F-20 Supply-chain settings are part of the build: a seven-day
  `minimumReleaseAge`, `trustPolicy: no-downgrade`, `blockExoticSubdeps`,
  and an explicit list of packages allowed to run install scripts (only
  `esbuild`), all in `pnpm-workspace.yaml`. Two dated exceptions to the
  release age (`vite`, `cross-spawn`) say they should have been removed by
  2026-12-04 and 2026-12-06 and are still there.

## Design paradigm

- F-21 Functional and procedural, with almost no classes: 982 exported
  functions against four exported classes in non-test source
  (`LilCaddieError` in `packages/shared/src/errors.ts`, `UsageError` in
  `apps/cli/src/command.ts`, `Engine` in `packages/core/src/engine/engine.ts`,
  `Bus` in `packages/core/src/hub/bus.ts`). Exports are named only
  (`docs/ENGINEERING.md` G1, lint).
- F-22 Errors are one class, `LilCaddieError`, carrying a `code` from the
  `ErrorCode` union and a `hint` that says what to do next; callers branch
  on the code with `isLilCaddieError` and show `errorChain(error)`
  (`packages/shared/src/errors.ts`; used with `E_HUMAN_ONLY` in
  `apps/cli/src/cli.ts`).
- F-23 Outside data is `unknown` until a zod schema has parsed it, at the
  boundary; `JSON.parse(x) as T` fails lint (`docs/ENGINEERING.md` D1;
  `sandboxMarkerSchema` and `schemaObjectSchema` in
  `packages/core/src/store/store.ts`).
- F-24 State changes by event sourcing: every mutation is one synchronous
  `store.write(tx => …)` that appends a ledger event and updates its
  projection table; `appendEvent` takes a `Tx`, so it cannot be called
  outside one (`docs/ENGINEERING.md` D8;
  `packages/core/src/store/ledger.ts`; 16 non-test files call
  `store.write(`).
- F-25 Dependencies are passed as arguments: a function takes the `Store`,
  `Tx` or an `io` object it needs (`CliIo` in `apps/cli/src/command.ts`;
  `openStore(file, journal)` in `packages/core/src/store/store.ts`). No
  container or decorator is used.
- F-26 Determinism has one source each: time from `nowIso()`, ids from
  `newId()`, hashed bytes from `canonicalJson()`, text on disk through
  `lf()`; `Date.now`, `new Date()` and `Math.random` fail lint
  (`docs/ENGINEERING.md` D9; `packages/oxlint-config/index.js`).
- F-27 Closed sets are an `as const` tuple with the union derived from it,
  and table row types are derived from the Drizzle schema
  (`docs/ENGINEERING.md` G4, R1; `packages/core/src/store/schema.ts`).
- F-28 Each component states which way it fails: gates closed, lifecycle
  hooks open, the store closed (`docs/ENGINEERING.md` D12;
  `packages/core/src/loop/gates.ts`, `packages/harness/src/hooks.ts`).
- F-29 Tests use a real SQLite store in a temporary folder, never a mock,
  and must pass on Windows and Linux (`docs/ENGINEERING.md` T4, T5;
  `packages/core/src/store/store.test.ts`; the CI matrix in
  `.github/workflows/ci.yml`).

## System design

- F-30 A pnpm workspace of ten packages (`pnpm-workspace.yaml`,
  `app_context`): two that run (`apps/cli`, `apps/mcp`), five libraries
  (`packages/shared`, `core`, `harness`, `viewer`, `testing`) and two that
  are configuration (`packages/typescript-config`, `packages/oxlint-config`).
- F-31 Imports point one way: `shared` ← `core` ← `harness`, `viewer` ←
  `apps/cli`, `apps/mcp`. `app_context`'s import counts agree with the
  diagram in `docs/ENGINEERING.md` R2: nothing imports an app, and `shared`
  imports no workspace package but the lint configuration.
- F-32 Three entry points sit over one engine and none holds state: the
  command line (`apps/cli/src/bin.ts` → `cli.ts`), the MCP server over
  stdio (`apps/mcp/src/bin.ts` → `createMcpServer` in `server.ts`) and the
  harness lifecycle hooks (`packages/harness/src/hooks.ts`). Each call
  opens the project, does one thing and closes it (`docs/GUIDE.md`, "How it
  works").
- F-33 The record is one SQLite file, `.lilcaddie/state/lilcaddie.db`: an
  append-only, hash-chained `events` table, which triggers protect from
  `UPDATE` and `DELETE`, plus projection tables
  (`packages/core/src/store/schema.ts`, `store.ts`). The `events` table is
  the one thing the owner must be asked about before it changes
  (`AGENTS.md`).
- F-34 The engine is split by folder, each with a README:
  `packages/core/src/{store,loop,engine,orchestrator,memory,work,guard,device,codemap,profile,artifact,activity,agent,hub,a2a,project}`
  (`docs/README.md`).
- F-35 Only two packages are published, at one version: `lilcaddie`
  (`apps/cli`) and `@lilcaddie/mcp` (`apps/mcp`), both 0.1.5, each a single
  esbuild bundle; every other package is `private`. `SERVER_VERSION` in
  `apps/mcp/src/server.ts` repeats the version and
  `.github/workflows/release.yml` refuses a release where the three differ.
- F-36 Trust boundaries, each parsed where it enters (`docs/ENGINEERING.md`
  D1): command-line arguments and environment variables (`ENV` in
  `packages/shared/src/env.ts` is the only reader of `process.env`); MCP
  tool arguments (`apps/mcp/src/server.ts`); hook stdin from a harness
  (`packages/harness/src/hooks.ts`); project files under `.lilcaddie/` and
  `agents.toml`, which are not run until a person has run `lilcaddie trust`
  (`SECURITY.md`); JSON read back from the store; gate commands and git
  started as subprocesses; HTTP for the viewer on `127.0.0.1`, the A2A
  server and the device-approval server (`packages/viewer`,
  `packages/core/src/a2a`, `packages/core/src/device`); and a Docker
  sandbox with an egress proxy (`packages/harness/src/sandbox.ts`,
  `egress_proxy.ts`).
- F-37 A person and an agent are told apart in code: a command marked
  `humanOnly` or `signs` is refused with `E_HUMAN_ONLY` when an agent's
  environment marker is present (`isHumanOnly` in `apps/cli/src/command.ts`,
  `agentEnvMarker` in `packages/shared/src/env.ts`, `apps/cli/src/cli.ts`).
- F-38 Some files are generated and never edited by hand: migrations under
  `packages/core/drizzle/`, `pnpm-lock.yaml`, `dist/`, `site/docs.html` and
  `site/run-graph.js` (`docs/ENGINEERING.md` N4, `AGENTS.md` layout), and
  the flows written by `packages/harness/scripts/flows/generate.cjs`
  (script `flows:check`).

## Worktree and workflow

- F-39 `develop` is the default branch and where pull requests go
  (`origin/HEAD -> origin/develop`). `main` takes pull requests only from
  `develop` of this repository: `.github/workflows/main-source.yml` fails
  any other.
- F-40 Every change needs the owner's review: `.github/CODEOWNERS` gives
  `*` to `@willcooley`, and its comment says the ruleset on `develop`
  requires a code owner's review.
- F-41 Branch names in use, from `git branch -a`: `feature/<name>`,
  `fix/<name>`, `idea/<name>`, `docs/<name>`, `ci/<name>`, `chore/<name>`,
  `run/<name>` (a lilcaddie run started with `--worktree`), `work/<work-id>`
  (`lilcaddie work start`, `docs/GUIDE.md`), `release-prep/<version>` and
  `release/v<version>`. No document lists them as a rule.
- F-42 Worktrees are the normal way to work: `git worktree list` shows 37,
  in three places: beside the repository as `looprig.<name>` (what
  `lilcaddie start --worktree <name>` makes, on branch `run/<name>`), under
  `looprig-worktrees/<name>`, and under `.claude/worktrees/` in the main
  checkout. A new worktree has no `node_modules` and no `.lilcaddie/`
  unless lilcaddie made it (`docs/GUIDE.md`, "Runs beside each other").
- F-43 Merges: feature branches reached `develop` by merge commit up to
  pull request #31 and by squash since (#32, #34, #37, #39 are single
  commits named for the pull request); `develop` reaches `main` through a
  pull request (`git log --first-parent`). Commit subjects are a plain
  sentence stating what is now true ("Agents sharing a repository cannot
  take over each other's work"), with no type prefix.
- F-44 CI (`.github/workflows/ci.yml`) runs on pushes to `main` and
  `develop` and on every pull request, on Ubuntu and Windows: build,
  typecheck, lint; tests one file at a time; the Prettier check; a trial of
  `lilcaddie ci`; `mise run setup` from nothing; and
  `pnpm audit --audit-level=high`. Actions are pinned to commit hashes.
- F-45 `pnpm verify` (build, typecheck, lint, test, then
  `prettier --check .`) must exit 0, run after the last edit, before work
  is called done (`package.json`, `docs/ENGINEERING.md` N2, `AGENTS.md`).
- F-46 A release is staged, never published, by CI: set one version in
  `apps/cli/package.json`, `apps/mcp/package.json` and `SERVER_VERSION`,
  bring it to `main` through `develop`, then push `release/v<version>` cut
  from `main`; the owner approves the staged version on npm with a
  two-factor code (`.github/workflows/release.yml`).
- F-47 Dependabot opens pull requests for security updates and GitHub
  Actions only; an ordinary new version of a dependency is a person's
  decision (`.github/dependabot.yml`, `docs/ENGINEERING.md` N5).
- F-48 Committing, pushing and publishing are the owner's to allow
  (`AGENTS.md`, "Ask the user first"; `CONTRIBUTING.md`, "Ask first").
- F-49 What lilcaddie writes into a repository it is used on is ignored by
  git here: `.lilcaddie/`, `.claude/`, `.mcp.json`, `CLAUDE.local.md`
  (`.gitignore`). So this repository's own loops, gates and skills
  (`.lilcaddie/loops/*.json`, `.lilcaddie/skills/`) are local to a checkout,
  not part of the project. Each run leaves its documents in a tracked
  folder: `docs/features/<slug>/`, `docs/bugs/<slug>/` and now
  `docs/agent-instructions/<slug>/`.

## Existing agent instructions

- F-50 `AGENTS.md` (128 lines, tracked) is the main file: what lilcaddie
  is and that not all of it is built; "read `docs/ENGINEERING.md` before
  your first edit"; setting up a clone (mise, or Node and pnpm, or stop);
  three "never" items (`install`/`trust`/`approve`/`reject`,
  `mise run update`, working around a failed install); the commands; ten
  numbered rules, each with the id of its rule in `docs/ENGINEERING.md`;
  four things to ask the owner first; and the layout with the import
  direction.
- F-51 `CLAUDE.md` (23 lines, tracked) imports `AGENTS.md` with
  `@AGENTS.md` and adds a block, "Working here with lilcaddie": call
  `loop_status` first, `app_context` before the code, the code map
  (`map_search`, `map_file`, `map_affected`) before reading files,
  `memory_write` for lessons, and the six commands. It is the only place
  the lilcaddie MCP server is named for agents; an agent in another harness
  reading `AGENTS.md` alone is not told of it.
- F-52 `docs/ENGINEERING.md` (703 lines) is the binding rule book that
  `AGENTS.md` points to: N1–N5, G1–G9, D1–D12, R1–R5, T1–T6, procedures, a
  definition of done and an enforcement map saying which rules lint, the
  compiler or a test hold and which only review does.
- F-53 `CONTRIBUTING.md` (98 lines) repeats setup, layout, the four steps
  of a change and the ask-first list, "for people and agents alike".
  `docs/README.md` indexes every document and the README of every package
  and engine folder.
- F-54 `agents.toml` names one harness, `claude`. There is no `GEMINI.md`,
  no `.github/copilot-instructions.md`, no `.cursor/rules` and no tracked
  `.claude/` or `.codex/` folder, though `AGENTS.md` says the work
  continues across five harnesses.
- F-55 Skills and commands exist in two places: the built-in flows'
  `SKILL.md` files, tracked under `packages/harness/flows/<flow>/skills/`
  (product source, written for any repository), and this checkout's copies
  under `.lilcaddie/skills/` and `.lilcaddie/commands/` (ignored by git).
- F-56 Gap: no agent instruction says anything about branches, pull
  requests, merging or worktrees. F-39 to F-43 and F-46 are found only in
  workflow files, git history and `docs/GUIDE.md`.
- F-57 Gap: `AGENTS.md` names four commands an agent must never run
  (`install`, `trust`, `approve`, `reject`). The code refuses many more to
  an agent (F-37), and the command reference in `docs/GUIDE.md` marks
  among others `abort`, `reset`, `repin`, `break-glass`, `work accept`,
  `work start`, `work drop`, `checkout release`, `memory retire`, `land`,
  `key …` and `device …` as a person's.
- F-58 Stale: `SECURITY.md` says "No harness has worked inside the
  container, and none has been driven by `lilcaddie run`" and "lilcaddie is
  not yet released", while `AGENTS.md` says Claude Code has worked in the
  sandbox and been driven through two loops, and 0.1.5 is staged for npm
  (F-35).
- F-59 Stale: `CONTRIBUTING.md` describes `.github/` as "CI (`pnpm verify`
  on Linux and Windows) and the Pages deploy"; it also holds
  `release.yml`, `main-source.yml`, `CODEOWNERS` and `dependabot.yml`, and
  CI runs the parts of `verify` separately, tests one file at a time
  (F-44).
- F-60 Stale: the comment over `packages:` in `pnpm-workspace.yaml` says of
  things that run "None yet"; `apps/cli` and `apps/mcp` exist. The
  description in `packages/viewer/package.json` calls the viewer
  "read-only", while `docs/GUIDE.md` says its four buttons call engine
  operations. Neither file may be changed by this run.
- F-61 Two instructions disagree on how to look for existing code:
  `docs/ENGINEERING.md` R2 says `rg "export function" packages/shared/src`;
  `CLAUDE.md` says to ask the code map (`map_search`) before searching
  files.
- F-62 The layout in `AGENTS.md` leaves out `.github/`, `.lilcaddie/`,
  `agents.toml`, `SECURITY.md` and the run folders under `docs/`
  (`docs/features/`, `docs/bugs/`, `docs/design/`), and says nothing on
  where a test file, a new command, a new MCP tool or a new gate goes;
  those are answered only in the package READMEs (`apps/cli/src/commands/README.md`,
  `apps/mcp/README.md`, `packages/harness/README.md`).
- F-63 Added after the audit (its finding A-3): `docs/GUIDE.md`'s command
  reference says of `lilcaddie start --worktree <name>` that "only a person
  may make one", so starting a run in a new worktree is a person's command
  too.

## Not established

- Whether the installed tools behave as locked: nothing was installed or
  run in this worktree, so no command (`pnpm verify` included) was seen to
  pass here.
- The rulesets on `develop` and `main` themselves (required checks, who may
  push, the allowed merge methods). They are GitHub settings, not files;
  only `CODEOWNERS` and `main-source.yml` describe them.
- Whether squash is now the rule for merging into `develop` or only what
  the last four pull requests happened to use, and how `develop` is meant
  to be merged into `main` (history shows both a merge commit and a
  squashed release).
- Whether the branch prefixes in F-41 are a convention the owner wants
  written down, and which of the three worktree locations in F-42 is the
  intended one for work lilcaddie did not start.
- Whether `lilcaddie install` is refused to an agent by the code, as
  `approve` and `reject` are, or only by the sentence in `AGENTS.md`: no
  `humanOnly` mark was found on it in `apps/cli/src/commands/`.
- Which harnesses besides Claude Code agents actually use on this
  repository, and so whether `GEMINI.md` or
  `.github/copilot-instructions.md` would be read by anything.
- Which MCP servers other than lilcaddie's own an agent here is expected to
  have. No tracked file configures any (`.mcp.json` is ignored by git).
- Why the two dated `minimumReleaseAgeExclude` entries in
  `pnpm-workspace.yaml` are still there after their stated dates.
