# change — r_mx0gst92e1f184

**Goal:** Drive a loop from a model over MCP in a real harness and fix what it turns up

**Summary:** Driving a loop from a model over MCP found five gaps (two misleading hints, two filters that silently matched nothing, runs not recording their harness); all fixed with regression tests.

## Phases

- [passed] Implement and verify
  - command:pnpm verify: PASS
  - output:summary: PASS
- [passed] Report
  - artifact:change-report: PASS

## Decisions

- (policy) After gates on "implement" (attempt 1) → retry — Gates failed (attempt 1 of 4). Failing: output:summary.
- (agent) Should MCP ledger_query reject unknown event kinds like the CLI does? → Yes, validate in one shared place — A typo silently returns nothing, which reads as "it never happened".
- (policy) After gates on "implement" (attempt 1) → advance — All exit gates passed.
- (policy) After gates on "report" (attempt 0) → complete — All exit gates of the final phase passed.

## Evidence

- probe: output_set summary=42 hint is nonsense
- verification: pnpm verify exits 0 after the fixes: 23 tasks, MCP suite 37 tests (5 new), core 305, Prettier clean
