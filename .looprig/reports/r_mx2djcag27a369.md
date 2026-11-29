# change — r_mx2djcag27a369

**Goal:** Harden the sandbox, step 1: looprig's own git calls ignore a repository's fsmonitor and hooks; the container gets the files the host later executes (definitions, gates, harness settings, git config and hooks) read-only; and the image installs pinned harness versions on a pinned base.

**Summary:** `sandbox run` now mounts the files the host later runs (looprig's definitions and gates, harness hook and MCP settings, git's configuration and hooks) read-only and names any such file created or changed when the run ends; looprig's own git calls switch off a repository's fsmonitor and hooks; and the sandbox image installs each harness at a pinned version, with dependencies resolved as of a fixed date, on a base named by digest.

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
