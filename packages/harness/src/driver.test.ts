import {describe, expect, it} from 'vitest';

import {HARNESS_IDS} from '@lilcaddie/shared';

import {
  DRIVE_PROMPT,
  HARNESS_DRIVERS,
  HARNESS_TRIALS,
  TRIAL_PROMPT,
  driverCommand,
  trialCommand,
  trialVersionCommand,
} from './driver.js';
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

describe('trialCommand', () => {
  it('starts each harness once, with the instruction as its last, single argument', () => {
    for (const harness of HARNESS_IDS) {
      // Act
      const command = trialCommand(harness);

      // Assert
      expect(command.startsWith(`${HARNESS_TRIALS[harness].start[0]} `)).toBe(
        true
      );
      expect(command.endsWith(` '${TRIAL_PROMPT}'`)).toBe(true);
    }
  });

  it('gives Claude Code its accept-edits mode, the repository’s MCP file and lilcaddie’s tools by name', () => {
    // Act
    const command = trialCommand('claude');

    // Assert
    expect(command).toBe(
      `claude --print --permission-mode acceptEdits --mcp-config .mcp.json --allowedTools mcp__lilcaddie -- '${TRIAL_PROMPT}'`
    );
  });

  it('gives the other harnesses the line their documentation names', () => {
    // Act
    const starts = {
      codex: HARNESS_TRIALS.codex.start,
      gemini: HARNESS_TRIALS.gemini.start,
      opencode: HARNESS_TRIALS.opencode.start,
    };

    // Assert
    expect(starts).toEqual({
      codex: ['codex', 'exec', '--sandbox', 'workspace-write'],
      gemini: ['gemini', '--approval-mode', 'auto_edit', '--prompt'],
      opencode: ['opencode', 'run'],
    });
  });

  it('never uses a flag that skips a harness’s own checks', () => {
    for (const harness of HARNESS_IDS) {
      // Act
      const words = HARNESS_TRIALS[harness].start;

      // Assert
      expect(
        words.filter(
          word =>
            word.startsWith('--dangerously') ||
            word === '--yolo' ||
            word === 'yolo' ||
            word === '--auto' ||
            word === 'bypassPermissions'
        )
      ).toEqual([]);
    }
  });

  it('claims no harness as tried: no trial has been run', () => {
    // Act
    const tried = HARNESS_IDS.filter(harness => HARNESS_TRIALS[harness].tried);

    // Assert
    expect(tried).toEqual([]);
  });
});

describe('trialVersionCommand', () => {
  it('asks the harness’s own program for its version', () => {
    // Act
    const commands = HARNESS_IDS.map(trialVersionCommand);

    // Assert
    expect(commands).toEqual([
      'claude --version',
      'codex --version',
      'gemini --version',
      'opencode --version',
      'copilot --version',
    ]);
  });
});

describe('TRIAL_PROMPT', () => {
  it('holds nothing a shell would read, inside single quotes or out of them', () => {
    expect(TRIAL_PROMPT).toMatch(/^[A-Za-z0-9 .,:_]+$/);
  });

  it('names the tool to call, the file to try and the file to write', () => {
    expect(TRIAL_PROMPT).toContain('loop_status');
    expect(TRIAL_PROMPT).toContain('locked.txt');
    expect(TRIAL_PROMPT).toContain('notes.txt');
  });
});
