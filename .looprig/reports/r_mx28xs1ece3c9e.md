# change — r_mx28xs1ece3c9e

**Goal:** Add an Agents page to the viewer: who the agents are, a graph of who sent what to whom and which tasks were delegated, and the messages themselves, live.

**Summary:** The viewer has an Agents page (`#/agents`, `/api/agents`) built from the newest agent messages in the ledger: a diagram of who is talking to whom, each agent's counts, the tasks handed over and whether they were answered, the messages themselves, and whether a hub is running.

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
