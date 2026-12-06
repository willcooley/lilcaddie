import * as fs from 'node:fs';
import * as path from 'node:path';

import type {AppContext} from '@lilcaddie/core';
import {
  LilCaddieError,
  lf,
  stripBom,
  writeFileWhole,
  type HarnessId,
} from '@lilcaddie/shared';

export const CONTEXT_FILE: Readonly<Record<HarnessId, string>> = {
  claude: 'CLAUDE.md',
  codex: 'AGENTS.md',
  gemini: 'GEMINI.md',
  opencode: 'AGENTS.md',
  copilot: 'AGENTS.md',
};

const BEGIN = '<!-- lilcaddie:begin';
const END = '<!-- lilcaddie:end -->';
const BEGIN_LINE = `${BEGIN} — written by \`lilcaddie setup\` and \`lilcaddie update\`. Change what is outside these two markers, not what is between them. -->`;

const IMPORT_LINE = /^@(\S+\.md)[ \t]*$/gm;

export const CONTEXT_FILE_CHANGES = [
  'created',
  'added',
  'updated',
  'current',
] as const;
export type ContextFileChange = (typeof CONTEXT_FILE_CHANGES)[number];

export interface ContextFileResult {
  readonly file: string;
  readonly change: ContextFileChange;
}

export function contextBlock(context: AppContext | null): string {
  const commands = context?.profile.commands ?? [];
  return [
    BEGIN_LINE,
    '',
    '## Working here with lilcaddie',
    '',
    'lilcaddie holds this repository’s loop state, gates, memory and code map outside the agent harness. Its tools come from the `lilcaddie` MCP server.',
    '',
    '1. Call `loop_status` first, in every session and after any context reset. It says what to do now.',
    '2. Call `app_context` before working on the code. It says what this application is, how it is built and tested, and what earlier sessions learned about it.',
    '3. Before reading or searching source files, ask the code map: `map_search` finds where something is defined, `map_file` outlines a file, `map_affected` lists what depends on it.',
    '4. When you learn something a later session needs, record it with `memory_write`.',
    ...(commands.length === 0
      ? []
      : [
          '',
          'Commands, as they stood when this block was written (`app_context` has them as they are now):',
          '',
          ...commands.map(
            command =>
              `- ${command.purpose}: \`${command.run}\`${command.source === 'convention' ? ' (the usual one; not declared in this repository)' : ''}`
          ),
        ]),
    '',
    END,
  ].join('\n');
}

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function unpaired(file: string, problem: string): never {
  throw new LilCaddieError(`${file}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint: `lilcaddie keeps one block there, from a line starting "${BEGIN}" to a line "${END}". Remove the stray marker, or both markers and what is between them, and run this again. Nothing was written.`,
  });
}

function withBlock(
  file: string,
  existing: string | null,
  block: string
): {text: string; change: ContextFileChange} {
  if (existing === null) return {text: `${block}\n`, change: 'created'};
  const text = lf(stripBom(existing));
  const begin = text.indexOf(BEGIN);
  const end = text.indexOf(END);
  if (begin === -1 && end === -1) {
    const gap = text === '' ? '' : text.endsWith('\n') ? '\n' : '\n\n';
    return {text: `${text}${gap}${block}\n`, change: 'added'};
  }
  if (begin === -1 || end === -1 || end < begin) {
    unpaired(file, 'has one of lilcaddie’s markers without the other.');
  }
  if (
    text.slice(begin + BEGIN.length).includes(BEGIN) ||
    text.slice(end + END.length).includes(END)
  ) {
    unpaired(file, 'has more than one lilcaddie block.');
  }
  if (squash(text.slice(begin, end + END.length)) === squash(block)) {
    return {text, change: 'current'};
  }
  const replaced = `${text.slice(0, begin)}${block}${text.slice(end + END.length)}`;
  return {text: replaced, change: 'updated'};
}

function readText(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function targetFiles(root: string, harnesses: readonly HarnessId[]): string[] {
  const files = [...new Set(harnesses.map(harness => CONTEXT_FILE[harness]))];
  return files
    .filter(file => {
      const text = readText(path.join(root, file));
      if (text === null) return true;
      const imported = [...lf(text).matchAll(IMPORT_LINE)].map(
        found => found[1]
      );
      return !files.some(other => other !== file && imported.includes(other));
    })
    .sort();
}

export function writeContextFiles(
  root: string,
  harnesses: readonly HarnessId[],
  context: AppContext | null,
  options: {readonly check?: boolean; readonly existingOnly?: boolean} = {}
): ContextFileResult[] {
  const block = contextBlock(context);
  const planned = targetFiles(root, harnesses)
    .map(file => {
      const existing = readText(path.join(root, file));
      const crlf = existing?.includes('\r\n') === true;
      const next = withBlock(file, existing, block);
      return {
        file,
        change: next.change,
        text: crlf ? next.text.replaceAll('\n', '\r\n') : next.text,
      };
    })
    .filter(
      plan =>
        options.existingOnly !== true ||
        plan.change === 'updated' ||
        plan.change === 'current'
    );
  if (options.check !== true) {
    for (const plan of planned) {
      if (plan.change === 'current') continue;
      writeFileWhole(path.join(root, plan.file), plan.text);
    }
  }
  return planned.map(({file, change}) => ({file, change}));
}
