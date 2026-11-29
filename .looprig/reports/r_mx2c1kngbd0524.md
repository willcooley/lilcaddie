# change — r_mx2c1kngbd0524

**Goal:** Teach flow: a wider margin of its own for held-out tasks, a benchmark rule against checks that accept one spelling of a right answer, and the Teach page saying when a measurement failed on the held-out tasks alone

**Summary:** The teach flow's held-out tasks have their own margin (0.10 by default), its benchmark skill requires a check to accept every right answer, and the Teach page says when a measurement fell short on the held-out tasks alone.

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
