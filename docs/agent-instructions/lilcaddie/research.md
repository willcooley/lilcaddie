# lilcaddie — research

Every page below was fetched and read on 2026-12-12, for the versions
`survey.md` found. Nothing about this project was sent anywhere beyond the
public names and versions of its tools. Where a long page was cut short by
the reader and a finding rests on a summary of the part not read word for
word, the finding says "(from a summary of the page)". Where the page
documents another version than the one installed, the finding says so.

## Languages and runtimes

- SRC-1 TypeScript 6.0 makes `strict` true by default, defaults `types` to
  `[]` (the page suggests `"types": ["node"]`), and deprecates
  `moduleResolution` `node`/`node10` in favour of `nodenext`; the base
  configuration here already states all three (F-4, F-5). Applies to
  TypeScript 6.0. <https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html>
- SRC-2 TypeScript 6.0 is described as preparing for "the upcoming native
  port of the TypeScript compiler", and what it deprecates TypeScript 7.0
  "will not support"; `ignoreDeprecations` only postpones it. Applies to
  TypeScript 6.0. <https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html>
- SRC-3 `noUncheckedIndexedAccess` adds `undefined` to any undeclared field
  reached by index, and `noPropertyAccessFromIndexSignature` requires
  bracket syntax for index-signature keys. Applies to TypeScript 4.1 and 4.2
  onwards, so to 6.0. <https://www.typescriptlang.org/tsconfig/>
- SRC-4 Under `nodenext`, "Extensionless relative paths are not supported
  in import paths in Node.js", and a `.ts` file is an ES module when the
  nearest `package.json` has `"type": "module"`. Applies to TypeScript 6.0
  with `module: NodeNext`. <https://www.typescriptlang.org/docs/handbook/modules/reference.html>
- SRC-5 The Google TypeScript Style Guide says "Do not use default
  exports", "Do not use private fields" (`#private`), and not to use
  unfiltered `for (... in ...)`; and (from a summary of the page) to use an
  interface for an object shape, `unknown` instead of `any`, no
  `const enum`, snake_case file names, and to throw only `Error`s.
  `docs/ENGINEERING.md` G1–G8 follow each of these. Not versioned.
  <https://google.github.io/styleguide/tsguide.html>
- SRC-6 Node.js enables type stripping by default from v22.18.0, which is
  the floor `engines` sets (F-2); it does not handle enums, namespaces with
  runtime code, parameter properties or `.tsx`, needs the `type` keyword on
  type-only imports and file extensions in imports, and refuses TypeScript
  files under `node_modules`. Applies to Node.js 22 (page read at v22.24.0).
  <https://nodejs.org/docs/latest-v22.x/api/typescript.html>
- SRC-7 Node.js 22 and 24 are both listed as LTS, and the page says
  production applications should use Active or Maintenance LTS releases; it
  gives no end-of-life date for either. Read 2026-12-12.
  <https://nodejs.org/en/about/previous-releases>
- SRC-8 For `child_process.exec`, and `execFile` with a shell, "Never pass
  unsanitized user input to this function"; `.bat` and `.cmd` files cannot
  be started with `execFile` on Windows and need a shell; `timeout` sends
  the kill signal when the child runs longer, and the parent keeps waiting
  if the child handles it and does not exit. Applies to Node.js 22.
  <https://nodejs.org/docs/latest-v22.x/api/child_process.html>

## Frameworks and libraries

- SRC-9 pnpm: `minimumReleaseAge` is the minutes that must pass after a
  version is published before it is installed, transitive dependencies
  included; `trustPolicy: no-downgrade` fails an install when a package's
  trust level has dropped; `blockExoticSubdeps` lets only direct
  dependencies come from git or a tarball URL. The page documents the
  current pnpm and gives no version for these. <https://pnpm.io/settings/dependency-resolution>
- SRC-10 pnpm 11 removes `onlyBuiltDependencies` and
  `ignoredBuiltDependencies` and replaces both with one `allowBuilds` map;
  this repository is on pnpm 10.34.9 (F-3) and uses the two old settings
  (F-20), so they hold until pnpm is upgraded. Applies to pnpm 11; the
  project is on 10. <https://pnpm.io/settings/build>
- SRC-11 A pnpm catalog defines "dependency version ranges as reusable
  constants" in `pnpm-workspace.yaml`, referenced as `"catalog:"`; the page
  lists one version across the workspace, easier upgrades and fewer merge
  conflicts as its advantages. Current pnpm; in use here (F-1).
  <https://pnpm.io/catalogs>
- SRC-12 Zod 4: `.parse` returns a typed deep clone or throws a `ZodError`;
  `.safeParse` returns a discriminated union of `success` with `data` or
  `error`; a type is taken from a schema with `z.infer`. Applies to Zod 4
  (installed 4.6.7). <https://zod.dev/basics>
- SRC-13 Zod 4 has built in what is often written by hand:
  `z.strictObject` (refuses unknown keys; plain `z.object` strips them),
  `z.enum` from an `as const` array, `z.discriminatedUnion`, `.brand<>()`,
  `z.coerce.*`, top-level formats (`z.email()`, `z.uuid()`, `z.iso.*`),
  `.default()`, `.readonly()` (which freezes the result), `z.json()` and
  `.refine()`; `z.custom()` with no function "will allow any value".
  Applies to Zod 4. <https://zod.dev/api>
- SRC-14 Zod 4 deprecates the Zod 3 forms: `message` for `error`,
  `.strict()`/`.passthrough()` for `z.strictObject()`/`z.looseObject()`,
  `z.string().email()` for `z.email()`, `.merge()` for `.extend()`,
  `z.nativeEnum`, and one-argument `z.record()` is no longer supported.
  Applies to Zod 4. <https://zod.dev/v4/changelog>
- SRC-15 Drizzle's `sql` template turns each interpolated value into a
  bound parameter, which the page says "effectively prevents" SQL
  injection; `sql.raw()` includes its text "without any additional
  processing or escaping". The page now documents Drizzle 1.0; the project
  is on drizzle-orm 0.45.4, where `sql` and `sql.raw` have the same
  meaning. <https://orm.drizzle.team/docs/sql>
- SRC-16 Drizzle gives a table's row types as `typeof table.$inferSelect`
  and `typeof table.$inferInsert`. Page documents 1.0; the project (0.45.4)
  already uses these. <https://orm.drizzle.team/docs/goodies>
- SRC-17 `drizzle-kit generate --custom --name=<name>` creates an empty SQL
  migration for what Drizzle Kit cannot express or for seeding. Page
  documents the current drizzle-kit; the project is on 0.31.11 and uses the
  same command (`docs/ENGINEERING.md` N4). <https://orm.drizzle.team/docs/kit-custom-migrations>
- SRC-18 Drizzle's transactions page shows only `await
db.transaction(async tx => …)` and does not mention better-sqlite3 or
  synchronous drivers; the driver's own page (SRC-19) is the one this
  project's synchronous `store.write` follows. Page documents 1.0.
  <https://orm.drizzle.team/docs/transactions>
- SRC-19 better-sqlite3: "Transaction functions do not work with async
  functions", because the transaction commits at the first `await`; nested
  calls become savepoints; `timeout` (default 5000 ms) is how long a query
  waits on a locked database before `SQLITE_BUSY`; after `.close()` no
  statement can run. Read from the `master` branch; the project is on
  13.2.0. <https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md>
- SRC-20 Vitest: `testTimeout` defaults to 5000 ms; the default `pool` is
  `forks`; `fileParallelism: false` sets `maxWorkers` to 1. Page is for
  Vitest 5.1.2; the project is on 5.1.1. <https://vitest.dev/config/>
- SRC-21 Vitest: `toThrow` with no argument asserts only that something
  was thrown, a string or RegExp matches the message, and `toThrowError` is
  a deprecated alias; `expect` "has no effect on testing types", for which
  `expectTypeOf` or `assertType` are given. Vitest 5.1.2.
  <https://vitest.dev/api/expect.html>
- SRC-22 Oxlint's type-aware rules run through a backend (`oxlint-tsgolint`)
  and are enabled with `--type-aware` or `options.typeAware`; the page
  states coverage of typescript-eslint's type-aware rules as "incomplete
  (but very close)". Not versioned; the project is on Oxlint 1.94.0.
  <https://oxc.rs/docs/guide/usage/linter/type-aware.html>
- SRC-23 Oxlint reads `oxlint.config.ts` (needing Node 22.18 or 24) and
  applies `overrides` by file glob. Not versioned. <https://oxc.rs/docs/guide/usage/linter/config.html>
- SRC-24 Oxlint honours `oxlint-disable` comments and the `eslint-disable`
  forms, and "Inline comments override configuration files": the tool has
  no setting that forbids them, which is why this repository runs
  `lilcaddie-no-inline-config` beside it (F-16).
  <https://oxc.rs/docs/guide/usage/linter/ignore-comments.html>
- SRC-25 Turborepo: `"dependsOn": ["^build"]` runs the task in direct
  dependencies first; without `outputs` nothing is cached; setting `inputs`
  replaces the default of all tracked files unless `$TURBO_DEFAULT$` is
  listed. Page updated 2026-12-11, not versioned; the project is on 2.11.13.
  <https://turborepo.dev/docs/crafting-your-repository/configuring-tasks>
- SRC-26 React's rules, which the page calls "rules – and not just
  guidelines": components and Hooks are pure, props and state are
  immutable, Hooks are called only at the top level and only from React
  functions. Current React; the viewer is on 19.3.1. <https://react.dev/reference/rules>
- SRC-27 Tailwind CSS 4 defines theme values as CSS variables in an
  `@theme` block after `@import "tailwindcss"`, not in a JavaScript
  configuration. Page is for v4.3; the viewer is on 4.3.5.
  <https://tailwindcss.com/docs/theme>
- SRC-28 The MCP TypeScript SDK's `main` branch is now v2
  (`@modelcontextprotocol/server`, `@modelcontextprotocol/client`); v1,
  `@modelcontextprotocol/sdk`, which this project uses at 1.32.2 (F-11),
  is on the `v1.x` branch and gets fixes "for at least six months after the
  v2 release (2026-07-27)". The README's examples are v2's and do not
  describe the 1.x API. <https://github.com/modelcontextprotocol/typescript-sdk>
- SRC-29 The MCP specification says a server MUST "Validate all tool
  inputs", "Implement proper access controls", "Rate limit tool
  invocations" and "Sanitize tool outputs", and that a failure inside a
  tool is returned in the result with `isError: true`, while an unknown
  tool or invalid arguments is a protocol error. Specification 2025-06-18.
  <https://modelcontextprotocol.io/specification/2025-06-18/server/tools>

## Official MCP servers

- SRC-30 GitHub, the source host (F-39), publishes its own MCP server:
  remote at `https://api.githubcopilot.com/mcp/` or local as the image
  `ghcr.io/github/github-mcp-server`. It gives repositories, issues, pull
  requests, Actions and code-security tools in toolsets that can be limited
  (`--toolsets`), and has a read-only mode that takes priority over write
  tools. It needs an OAuth login or a personal access token.
  <https://github.com/github/github-mcp-server>
- SRC-31 The Model Context Protocol project's own reference servers
  (Filesystem, Git, Fetch, Memory and others) are "reference
  implementations" meant as "educational examples", not production-ready;
  its SQLite and GitHub servers are archived. So there is no maintained
  SQLite server from the protocol's makers, and none from SQLite.
  <https://github.com/modelcontextprotocol/servers>
- SRC-32 shadcn publishes an MCP server (`npx shadcn@latest mcp`) that
  browses, searches and installs components from the registries in
  `components.json`. The viewer's components are shadcn/ui's Base UI
  edition (F-14); installing a component adds files and may add
  dependencies, which is the owner's decision (`docs/ENGINEERING.md` N5).
  <https://ui.shadcn.com/docs/mcp>
- SRC-33 Drizzle's `llms.txt` lists a "Drizzle Kit MCP server" and
  "Drizzle agent skills" of its own. Only the index was read, not the
  server's page, so what it does and needs is not established here.
  <https://orm.drizzle.team/llms.txt>
- SRC-34 Vitest's guide names no MCP server of its own. No official server
  was looked for or found for pnpm, Turborepo, Oxlint, Zod, Node.js or
  TypeScript; their documentation is read as web pages.
  <https://vitest.dev/guide/>
- Not a finding with a page: lilcaddie's own MCP server is the one this
  repository builds (F-11, F-51), and it is the one every instruction here
  already tells an agent to use.

## Security

- SRC-35 The current OWASP Top 10 is the 2025 edition: A01 Broken Access
  Control, A02 Security Misconfiguration, A03 Software Supply Chain
  Failures, A04 Cryptographic Failures, A05 Injection, A06 Insecure Design,
  A07 Authentication Failures, A08 Software or Data Integrity Failures, A09
  Security Logging and Alerting Failures, A10 Mishandling of Exceptional
  Conditions. <https://top10.owasp.org/2025/>
- SRC-36 OWASP input validation: define what is accepted and reject the
  rest ("Do not try to recognize every malicious string"), check both
  syntax and meaning, apply size limits before buffering or parsing, and
  reject an invalid request rather than continue with partly validated
  data. <https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html>
- SRC-37 OWASP for Node.js: set explicit request size limits; "The best
  input validation technique is to use a list of accepted inputs"; never
  log passwords, tokens or session ids; resuming after `uncaughtException`
  is "strongly discouraged"; and (from a summary of the page) use `eval`
  and `child_process.exec` only when unavoidable, keep dependencies
  current, and `node:vm` is not a security mechanism.
  <https://cheatsheetseries.owasp.org/cheatsheets/Nodejs_Security_Cheat_Sheet.html>
- SRC-38 OWASP on OS commands: first "avoid calling OS commands directly";
  otherwise keep data apart from the command, check the command against an
  allowlist and its arguments against an allowlist, use `--` where the
  program supports it, and run with the lowest privileges needed.
  <https://cheatsheetseries.owasp.org/cheatsheets/OS_Command_Injection_Defense_Cheat_Sheet.html>
- SRC-39 OWASP: "SQL Injection is best prevented through the use of
  parameterized queries." <https://cheatsheetseries.owasp.org/cheatsheets/Query_Parameterization_Cheat_Sheet.html>
- SRC-40 OWASP for npm: publish through a `files` allowlist so secrets are
  not published; enforce the lockfile (`--frozen-lockfile`); do not run
  install scripts except from an allowlist, and hold off on fresh versions;
  audit dependencies; and (from a summary of the page) confirm a package an
  AI suggested exists before installing it, and publish through trusted
  publishers. <https://cheatsheetseries.owasp.org/cheatsheets/NPM_Security_Cheat_Sheet.html>
- SRC-41 OWASP on secrets: keep runtime secrets out of the pipeline and
  authenticate it with short-lived OIDC tokens instead of stored keys; and
  (from a summary of the page) no secret in source code, and "Secrets must
  never be logged". <https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html>
- SRC-42 OWASP on deserialization: avoid native object formats and use a
  data-only format such as JSON; the page has no JavaScript section, so
  for JSON here the requirement is SRC-36's, validation after parsing.
  <https://cheatsheetseries.owasp.org/cheatsheets/Deserialization_Cheat_Sheet.html>
- SRC-43 OWASP on logging: never record access tokens, session ids,
  passwords, connection strings or keys; against log injection, limit the
  size of user input and sanitize CR, LF and delimiters, or use a
  structured format. <https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html>
- SRC-44 OWASP on path traversal: do not let outside input supply every
  part of a path, accept known-good values rather than sanitizing, and
  normalize a path before file I/O. <https://community.owasp.org/attacks/Path_Traversal>
- SRC-45 The OWASP Top 10 for LLM Applications 2025 lists LLM01 Prompt
  Injection and LLM06 Excessive Agency among its ten; it applies because
  this system gives instructions and tools to coding agents and reads what
  they return. <https://genai.owasp.org/llm-top-10/>
- SRC-46 OWASP LLM01: give the application only the privileges it needs,
  keep privileged functions in code rather than with the model, filter
  inputs and outputs, and require a person's approval for high-risk
  actions. <https://genai.owasp.org/llmrisk/llm01-prompt-injection/>
- SRC-47 OWASP LLM06: keep extensions, their functions and their
  permissions to the minimum, require a person's approval for high-impact
  actions, and enforce authorization in the downstream system, not in the
  model. <https://genai.owasp.org/llmrisk/llm062025-excessive-agency/>
- SRC-48 GitHub: "Pin references to actions to a commit SHA", set the
  default `GITHUB_TOKEN` permission to read-only for contents and raise it
  per job, and pass untrusted values to an inline script through an
  intermediate environment variable. The workflows here do all three
  (F-44). <https://docs.github.com/en/actions/reference/security/secure-use>
- SRC-49 npm trusted publishing uses short-lived OIDC tokens in place of
  stored npm tokens; the organization, repository and workflow file name
  must match what the package's settings name, and the workflow needs
  `id-token: write`. This is why `release.yml` may not be renamed (F-46).
  <https://docs.npmjs.com/trusted-publishers>
- SRC-50 pnpm's own supply-chain page recommends an allowlist of packages
  that may run build scripts, blocking exotic transitive dependencies, a
  `minimumReleaseAge` (it suggests 10080 minutes for a week),
  `trustPolicy: no-downgrade`, and a committed lockfile. The repository has
  each (F-20). <https://pnpm.io/supply-chain-security>

## Best practices

- SRC-51 AGENTS.md is "a README for agents" with no required fields; the
  site suggests project overview, build and test commands, code style,
  testing instructions and security considerations, with commit or pull
  request guidelines as an extra; in a monorepo "The closest AGENTS.md to
  the edited file wins". <https://agents.md/>
- SRC-52 Claude Code loads `CLAUDE.md` from the working directory and
  those above it, and imports other files with `@path`; it reads
  `AGENTS.md` by default only when there is no `CLAUDE.md`, and the page
  suggests `@AGENTS.md` inside `CLAUDE.md`, which is what this repository
  does (F-51). It says to "target under 200 lines per CLAUDE.md file" and
  to write specific instructions. <https://code.claude.com/docs/en/memory>
- SRC-53 Claude Code's best-practice page: "Only write down what Claude
  can't find by reading the repo", keep `CLAUDE.md` short because it is
  loaded into every session, and (from a summary of the page) give each
  parallel session its own worktree, where files git ignores are missing.
  <https://code.claude.com/docs/en/best-practices>
- SRC-54 GitHub Copilot reads `.github/copilot-instructions.md`, and also
  `AGENTS.md` (the nearest in the tree takes precedence), or a single
  `CLAUDE.md` or `GEMINI.md` at the root. So Copilot reads the file this
  repository already has. <https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions>
- SRC-55 Codex reads `AGENTS.md` from the project root down to the working
  directory, one file per directory, joined root first, and stops adding
  files at `project_doc_max_bytes`, 32 KiB by default (from a summary of
  the page). `AGENTS.md` here is about 6 KiB.
  <https://learn.chatgpt.com/docs/agent-configuration/agents-md>
- SRC-56 Gemini CLI reads `GEMINI.md` unless `context.fileName` in its
  settings names other files such as `AGENTS.md`; the page also says
  "Gemini CLI was replaced by Antigravity CLI on June 18th, 2026".
  <https://geminicli.com/docs/cli/gemini-md/>
- SRC-57 OpenCode reads `AGENTS.md`, and `CLAUDE.md` only in a directory
  that has no `AGENTS.md`. <https://opencode.ai/docs/rules/>
- SRC-58 git: a worktree shares every ref under `refs/` and, by default,
  the configuration with the others, while `HEAD` and the index are its
  own; `git worktree add` refuses a branch already checked out in another
  worktree; `remove` takes only a clean worktree; `prune` clears the
  records of worktrees whose folders are gone. git 2.56 manual.
  <https://git-scm.com/docs/git-worktree>
- SRC-59 GitHub: squash merging "works best for short-lived branches";
  when work continues on the same head branch, later pull requests can
  include commits already squashed, which makes conflicts more likely, and
  a merge commit is recommended instead. This matches what happened here
  when `develop` was squashed into `main` (F-43).
  <https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/about-pull-request-merges>
- SRC-60 A GitHub ruleset can require a pull request, a code owner's
  review, passing status checks and a merge method; where rulesets overlap
  the most restrictive applies. Which of these this repository's rulesets
  set is not in the repository (`survey.md`, "Not established").
  <https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets>

Where sources disagree: Drizzle's page shows asynchronous transactions
(SRC-18) and better-sqlite3's says a transaction function must not be
asynchronous (SRC-19). The code follows the driver (F-24), and for this
driver the driver's page is the authority. The Google guide prefers a plain
`enum` to `const enum` (SRC-5); the code uses neither, taking a union from
an `as const` tuple (F-27), which `docs/ENGINEERING.md` puts above the guide.

## Sources

All read on 2026-12-12.

- <https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html>
- <https://www.typescriptlang.org/tsconfig/>
- <https://www.typescriptlang.org/docs/handbook/modules/reference.html>
- <https://google.github.io/styleguide/tsguide.html>
- <https://nodejs.org/docs/latest-v22.x/api/typescript.html>
- <https://nodejs.org/en/about/previous-releases>
- <https://nodejs.org/docs/latest-v22.x/api/child_process.html>
- <https://pnpm.io/settings/dependency-resolution>
- <https://pnpm.io/settings/build>
- <https://pnpm.io/catalogs>
- <https://pnpm.io/supply-chain-security>
- <https://zod.dev/basics>
- <https://zod.dev/api>
- <https://zod.dev/v4/changelog>
- <https://orm.drizzle.team/docs/sql>
- <https://orm.drizzle.team/docs/goodies>
- <https://orm.drizzle.team/docs/transactions>
- <https://orm.drizzle.team/docs/kit-custom-migrations>
- <https://orm.drizzle.team/llms.txt>
- <https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md>
- <https://vitest.dev/config/>
- <https://vitest.dev/api/expect.html>
- <https://vitest.dev/guide/>
- <https://oxc.rs/docs/guide/usage/linter/type-aware.html>
- <https://oxc.rs/docs/guide/usage/linter/config.html>
- <https://oxc.rs/docs/guide/usage/linter/ignore-comments.html>
- <https://turborepo.dev/docs/crafting-your-repository/configuring-tasks>
- <https://react.dev/reference/rules>
- <https://tailwindcss.com/docs/theme>
- <https://github.com/modelcontextprotocol/typescript-sdk>
- <https://modelcontextprotocol.io/specification/2025-06-18/server/tools>
- <https://github.com/github/github-mcp-server>
- <https://github.com/modelcontextprotocol/servers>
- <https://ui.shadcn.com/docs/mcp>
- <https://top10.owasp.org/2025/>
- <https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html>
- <https://cheatsheetseries.owasp.org/cheatsheets/Nodejs_Security_Cheat_Sheet.html>
- <https://cheatsheetseries.owasp.org/cheatsheets/OS_Command_Injection_Defense_Cheat_Sheet.html>
- <https://cheatsheetseries.owasp.org/cheatsheets/Query_Parameterization_Cheat_Sheet.html>
- <https://cheatsheetseries.owasp.org/cheatsheets/NPM_Security_Cheat_Sheet.html>
- <https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html>
- <https://cheatsheetseries.owasp.org/cheatsheets/Deserialization_Cheat_Sheet.html>
- <https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html>
- <https://community.owasp.org/attacks/Path_Traversal>
- <https://genai.owasp.org/llm-top-10/>
- <https://genai.owasp.org/llmrisk/llm01-prompt-injection/>
- <https://genai.owasp.org/llmrisk/llm062025-excessive-agency/>
- <https://docs.github.com/en/actions/reference/security/secure-use>
- <https://docs.npmjs.com/trusted-publishers>
- <https://agents.md/>
- <https://code.claude.com/docs/en/memory>
- <https://code.claude.com/docs/en/best-practices>
- <https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions>
- <https://learn.chatgpt.com/docs/agent-configuration/agents-md>
- <https://geminicli.com/docs/cli/gemini-md/>
- <https://opencode.ai/docs/rules/>
- <https://git-scm.com/docs/git-worktree>
- <https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/about-pull-request-merges>
- <https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets>
