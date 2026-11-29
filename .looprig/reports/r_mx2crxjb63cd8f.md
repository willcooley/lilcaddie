# change — r_mx2crxjb63cd8f

**Goal:** Serve the project as an A2A agent with @a2a-js/sdk: `looprig a2a` answers the A2A protocol on loopback with an agent card, turning a message sent to it into an agent message through the hub's path and a task whose state follows the replies.

**Summary:** `looprig a2a` serves each of the project's agents over the Agent2Agent protocol (v1.0, JSON-RPC, with @a2a-js/sdk 1.3.0) on loopback with a token: text sent to an agent becomes an agent message from `a2a` and the task completes with the agent's answer; pnpm's release-age rule gained two dated exceptions (vite, eslint) so the dependency could be added.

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
