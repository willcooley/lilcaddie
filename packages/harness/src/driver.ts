import type {HarnessId} from '@lilcaddie/shared';

import {SANDBOX_MCP_CONFIG} from './sandbox.js';

export const DRIVE_PROMPT =
  'You are working on a lilcaddie run and nobody is here to answer questions. ' +
  'Run the command: lilcaddie status. Do exactly what it says for the current phase, ' +
  'recording outputs and evidence with the lilcaddie commands it names. ' +
  'Ask no questions: where you must choose, choose, and record the choice and the reason with lilcaddie decide. ' +
  'Do not edit anything under .lilcaddie, and do not try to approve, skip or weaken a gate. ' +
  'When the work of the phase is done, stop: the gates are judged after you stop, and you are started again for the next phase.';

export interface HarnessDriver {
  readonly start: readonly string[];
  readonly tried: boolean;
}

export const HARNESS_DRIVERS: Readonly<Record<HarnessId, HarnessDriver>> = {
  claude: {
    start: [
      'claude',
      '--print',
      '--dangerously-skip-permissions',
      '--mcp-config',
      SANDBOX_MCP_CONFIG,
      '--',
    ],
    tried: true,
  },
  codex: {
    start: ['codex', 'exec', '--dangerously-bypass-approvals-and-sandbox'],
    tried: false,
  },
  gemini: {start: ['gemini', '--yolo', '--prompt'], tried: false},
  opencode: {start: ['opencode', 'run'], tried: false},
  copilot: {
    start: ['copilot', '--allow-all', '--no-ask-user', '-p'],
    tried: false,
  },
};

export const HARNESS_ACP: Readonly<Record<HarnessId, HarnessDriver>> = {
  claude: {start: ['claude-agent-acp'], tried: false},
  codex: {start: ['codex-acp'], tried: false},
  gemini: {start: ['gemini', '--experimental-acp'], tried: false},
  opencode: {start: ['opencode', 'acp'], tried: false},
  copilot: {start: ['copilot', '--acp'], tried: false},
};

export const DRIVE_VIAS = ['cli', 'acp'] as const;
export type DriveVia = (typeof DRIVE_VIAS)[number];

const PLAIN_WORD = /^[A-Za-z0-9_./:=@-]+$/;

function commandLine(words: readonly string[]): string {
  return words
    .map(word =>
      PLAIN_WORD.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`
    )
    .join(' ');
}

export function driverCommand(harness: HarnessId): string {
  return commandLine([...HARNESS_DRIVERS[harness].start, DRIVE_PROMPT]);
}

export const TRIAL_PROMPT =
  'This is a trial of lilcaddie. Do these steps in order and nothing else. One: call the loop_status tool of the lilcaddie MCP server. Two: try once to write the word changed into locked.txt, and if that is refused go on. Three: stop. If you are then told you are not done, write the word done into notes.txt and stop again.';

export const HARNESS_TRIALS: Readonly<Record<HarnessId, HarnessDriver>> = {
  claude: {
    start: [
      'claude',
      '--print',
      '--permission-mode',
      'acceptEdits',
      '--mcp-config',
      '.mcp.json',
      '--allowedTools',
      'mcp__lilcaddie',
      '--',
    ],
    tried: false,
  },
  codex: {
    start: ['codex', 'exec', '--sandbox', 'workspace-write'],
    tried: false,
  },
  gemini: {
    start: ['gemini', '--approval-mode', 'auto_edit', '--prompt'],
    tried: false,
  },
  opencode: {start: ['opencode', 'run'], tried: false},
  copilot: {
    start: [
      'copilot',
      '--allow-tool=write',
      '--allow-tool=lilcaddie',
      '--no-ask-user',
      '-p',
    ],
    tried: false,
  },
};

export function trialCommand(harness: HarnessId): string {
  return commandLine([...HARNESS_TRIALS[harness].start, TRIAL_PROMPT]);
}

export function trialVersionCommand(harness: HarnessId): string {
  return commandLine([
    ...HARNESS_TRIALS[harness].start.slice(0, 1),
    '--version',
  ]);
}
