# change — r_mx2enzj0cf0885

**Goal:** Security audit fixes, batch 1: close the routes to code execution and forged approval (SB-1, MCP-1, MCP-2, SB-4, GA-1, GA-2, DB-1)

**Summary:** Closed the first routes to code execution and forged approval: the sandbox image is the person's choice and never pulled, evidence_observe runs only commands a gate names, programs are started from the PATH and never from the repository, human-only commands need a terminal, and gates believe an approval or observed run only with its ledger event and, where approvers are enrolled, its signature.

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
