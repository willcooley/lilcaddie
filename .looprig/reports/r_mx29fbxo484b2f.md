# change — r_mx29fbxo484b2f

**Goal:** Deliver agent messages into harness sessions: a hook hands a session the messages sent to its agent name since it last looked, named after the harness unless LOOPRIG_AGENT says otherwise.

**Summary:** A harness session is now handed the messages other agents sent it, once each, by its session-start, prompt, post-tool and stop hooks, listening as its harness's name or LOOPRIG_AGENT; the MCP server's agent_send signs with the same name, and each delivery is an `agent:delivery` activity record.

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
