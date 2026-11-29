# change — r_mx2067zf62fbcd

**Goal:** Record what context each status showed an agent (surface hashes and memory ids) as an `exposure` activity record, add `looprig tune report`, and write the tuning plan into docs/ROADMAP.md §4.

**Summary:** A status served to an agent through the MCP server or a hook now records the hash of the phase's instructions and the ids of the memories shown as an `exposure` activity record, `looprig tune report` sets how phases came out beside them, and docs/ROADMAP.md §4 holds the tuning plan.

## Phases

- [passed] Implement and verify
  - command:pnpm verify: PASS
  - output:summary: PASS
- [passed] Report
  - artifact:change-report: PASS

## Decisions

- (policy) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: command:pnpm verify.
- (policy) After gates on "implement" (attempt 2) → retry — Gates failed (attempt 2 of 4). Failing: command:pnpm verify.
- (policy) After gates on "implement" (attempt 2) → advance — All exit gates passed.
- (policy) After gates on "report" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

None recorded.
