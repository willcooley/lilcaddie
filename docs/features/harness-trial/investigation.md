# Try a harness against lilcaddie for real — investigation

## How it works today

Whether lilcaddie's settings for a harness have ever been run in it is a
constant in the source. `packages/harness/src/config.ts` builds each
harness's hook settings and MCP entry with a `verified` field: true for
Claude Code's project settings, false for its user settings and for Codex,
Gemini CLI and OpenCode. `lilcaddie hooks config <harness>`
(`apps/cli/src/commands/hooks.ts`) prints the settings and, from that field,
either "This shape has been run in that harness." or "This shape follows the
harness’s documentation and has not been run in that harness."
`packages/harness/src/driver.ts` has the same for the driver's command
lines (`tried`).

Nothing runs a harness to find out. The hook adapters are tested by calling
`handleHook` with payloads written to match each harness's documentation
(`packages/harness/src/hooks.test.ts` and its neighbours); a harness itself
is started only by `lilcaddie drive`, inside the sandbox, on a real run.

What a session leaves behind when the hooks work, read in
`packages/harness/src/hooks.ts`: the prompt hook writes an activity row
named by `PROMPT_ACTIVITY`; the post-tool hook writes a row with source
`harness` and the tool's name (`postTool`, through `logActivity`); the stop
hook has the engine judge the gates as the actor `hook:<harness>` and
refuses the stop while they fail (`stop`, `refuseStop`), and records a token
reading (`recordTokens`, `TOKENS_ACTIVITY`); a call to one of lilcaddie's MCP
tools is an activity row with source `mcp`. A refusal by the pre-tool hook
leaves no row (the monitor-mode run established this); what it leaves is the
protected file unchanged.

The nearest existing command is `lilcaddie demo`
(`apps/cli/src/commands/demo.ts`): it makes a temporary folder, writes a loop
into it, drives it with typed commands and removes the folder unless
`--keep` is given. It starts no harness.

Hooks and the MCP entry are written into a repository by `installHooks` and
the installer in `packages/harness/src/install.ts` and `install_mcp.ts`;
`assertHumanChangesHooks` refuses both inside an agent's process. A fresh
repository's definitions are not run until `lilcaddie trust` records them
(`recordTrust` in core).

A harness is started without a person by one of the command lines in
`HARNESS_DRIVERS` (`packages/harness/src/driver.ts`), each in the harness's
own act-without-asking mode, and `lilcaddie drive` refuses to use them
outside the sandbox (`assertDrivable` in `packages/core/src/project/drive.ts`).

## Relevant code

- `packages/harness/src/config.ts` — `hookConfig`, `mcpConfig`, their `verified` marks: what a trial would be trying.
- `packages/harness/src/install.ts`, `install_mcp.ts` — `installHooks` and the MCP installer: how a trial repository gets its settings.
- `packages/harness/src/driver.ts` — `HARNESS_DRIVERS`, `driverCommand`, `DRIVE_PROMPT`: command lines that start a harness headless.
- `packages/harness/src/hooks.ts` — what each hook records: the evidence a trial reads.
- `packages/core/src/project/drive.ts` — `assertDrivable`: the rule that a harness acting by itself runs in the sandbox.
- `packages/core/src/loop/gates.ts` — `execCommandHere`: starts a command with a time limit and a bounded tail of output.
- `packages/core/src/engine/engine.ts` — `activity`, `queryLedger`, `status`: reading the record afterwards.
- `packages/core/src/project/trust.ts` (through `recordTrust`) — agreeing to a repository's definitions.
- `apps/cli/src/commands/demo.ts` — a throwaway folder made, used and removed.
- `apps/cli/src/commands/hooks.ts`, `apps/cli/src/commands/sandbox.ts` — where harness commands and the sandbox are.
- `apps/cli/src/json.ts` — `JSON_KINDS`, `printJson`.
- `packages/harness/src/hooks.test.ts`, `apps/cli/src/cli_hook.test.ts` — how hooks are tested today, with payloads.
- `docs/GUIDE.md`, `docs/ROADMAP.md`, `packages/viewer/src/docs/sections/commands.ts`.

## Constraints

- (a) Source is grouped by the part of the product: `packages/harness/src/driver.ts`, `apps/cli/src/commands/demo.ts`.
- (b) A test sits beside its code in a package; command-line tests are `apps/cli/src/cli_<name>.test.ts`.
- (c) Lower case with underscores; tests end `.test.ts`.
- (d) Shared code in `packages/shared/src`; `harness` exports through `packages/harness/src/index.ts`.
- (e) `harness` imports `core` and `shared`; apps import packages.
- **A harness started in its act-without-asking mode runs only in the sandbox today.** A trial that starts one on the machine itself would be the first exception to that rule.
- Hooks are installed by a person, not by an agent; a trial installs them in a repository it made, on a person's command.
- A resource taken is released on every path, with a test of the failure path (rule D2): the throwaway repository.
- A subprocess has a time limit and its output is bounded (rule D10).
- A test never launches `node` as a stand-in, and no test may need a signed-in harness.
- What a harness leaves in the record is outside data when read back.

## Unknowns

- **Where the harness should run.** Inside the sandbox it is contained, but lilcaddie's hooks there are reached differently (`lilcaddie setup --sandbox`, a hook server), the harness needs its sign-in in the sandbox's home, and only Claude Code has run there. On the machine itself the trial matches how a person uses the harness, and starts a program in act-without-asking mode outside the sandbox. Not settled here.
- Whether each harness has a way to run one instruction and exit with hooks active: Claude Code's `--print` has been seen to fire hooks (`docs/ROADMAP.md` §2); the others' were read in documentation only.
- Whether a harness in such a mode asks before a file edit unless told to skip asking, and so whether a trial can avoid the act-without-asking flag at all.
- How long the script takes and what it costs in tokens: not measured.
- `install_mcp.ts`, `trust.ts` and `sandbox.ts` were not opened for this.
