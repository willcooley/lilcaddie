# change — r_mx27yrrn79a258

**Goal:** Make the hub usable: `looprig hub`, `hub status`, `hub send` and `hub listen` in the CLI, an `agent_send` MCP tool, and the documents that list them.

**Summary:** The hub can now be run and used: `looprig hub` starts it, `hub status`, `hub send` and `hub listen` talk to it, the MCP server offers an `agent_send` tool that sends through it without opening the engine, and the READMEs, architecture table and site page list them.

## Phases

- [passed] Implement and verify
  - command:pnpm verify: PASS
  - output:summary: PASS
- [passed] Report
  - artifact:change-report: PASS

## Decisions

- (policy) After gates on "implement" (attempt 0) → advance — All exit gates passed.
- (policy) After gates on "report" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

None recorded.
