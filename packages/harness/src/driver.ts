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
};

export const HARNESS_ACP: Readonly<Record<HarnessId, HarnessDriver>> = {
  claude: {start: ['claude-agent-acp'], tried: false},
  codex: {start: ['codex-acp'], tried: false},
  gemini: {start: ['gemini', '--experimental-acp'], tried: false},
  opencode: {start: ['opencode', 'acp'], tried: false},
};

export const DRIVE_VIAS = ['cli', 'acp'] as const;
export type DriveVia = (typeof DRIVE_VIAS)[number];

const PLAIN_WORD = /^[A-Za-z0-9_./:=@-]+$/;

export function driverCommand(harness: HarnessId): string {
  const words = [...HARNESS_DRIVERS[harness].start, DRIVE_PROMPT];
  return words
    .map(word =>
      PLAIN_WORD.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`
    )
    .join(' ');
}
