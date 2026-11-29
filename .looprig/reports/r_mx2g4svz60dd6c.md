# change — r_mx2g4svz60dd6c

**Goal:** Security audit fixes, batch 3: untrusted text and untrusted stores (MCP-4, MCP-5, HX-5, AG-2, AG-3, AG-4, DB-3, DB-4, VW-4, VW-6)

**Summary:** What an agent wrote (memory, goals, notes, messages) is handed back as one-line or quoted data that says it is no instruction; the application notes are written only in the onboard run; a store with a foreign trigger or a missing ledger guard is refused on open; an A2A task is answered only by the agent it was given to and cards cost the server nothing; and a dry-run route runs no command.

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
