import {describe, expect, it} from 'vitest';

import {HARNESS_IDS} from '@lilcaddie/shared';

import {DRIVE_PROMPT, HARNESS_DRIVERS, driverCommand} from './driver.js';
import {SANDBOX_MCP_CONFIG} from './sandbox.js';

describe('driverCommand', () => {
  it('starts each harness headlessly, with the prompt as its last, single argument', () => {
    for (const harness of HARNESS_IDS) {
      const command = driverCommand(harness);

      expect(command.startsWith(`${HARNESS_DRIVERS[harness].start[0]} `)).toBe(
        true
      );
      expect(command.endsWith(` '${DRIVE_PROMPT}'`)).toBe(true);
    }
  });

  it('gives Claude Code its ask-nothing mode and lilcaddie’s MCP server in the sandbox', () => {
    expect(driverCommand('claude')).toContain(
      `claude --print --dangerously-skip-permissions --mcp-config ${SANDBOX_MCP_CONFIG} -- '`
    );
  });

  it('ends the list of MCP files before the prompt, which Claude Code would otherwise read as one', () => {
    const {start} = HARNESS_DRIVERS.claude;

    expect(start.indexOf('--mcp-config')).toBeGreaterThan(-1);
    expect(start.at(-1)).toBe('--');
  });

  it('claims only Claude Code as tried: no other harness has been driven in a real sandbox', () => {
    expect(
      HARNESS_IDS.filter(harness => HARNESS_DRIVERS[harness].tried)
    ).toEqual(['claude']);
  });
});

describe('DRIVE_PROMPT', () => {
  it('holds nothing a shell would read, inside single quotes or out of them', () => {
    expect(DRIVE_PROMPT).toMatch(/^[A-Za-z0-9 .,:]+$/);
  });

  it('sends the harness to lilcaddie for the state, and tells it to ask nothing', () => {
    expect(DRIVE_PROMPT).toContain('lilcaddie status');
    expect(DRIVE_PROMPT).toContain('Ask no questions');
    expect(DRIVE_PROMPT).toContain(
      'do not try to approve, skip or weaken a gate'
    );
  });
});
