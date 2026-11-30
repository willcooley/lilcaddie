/**
 * The context file: the one document each harness reads into every session
 * (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`). looprig keeps a single marked
 * block in it that says how to work here: ask looprig where things stand,
 * ask it what the application is, ask the code map before searching.
 *
 * The file belongs to the people of the repository. looprig owns only what
 * is between its two markers, and rewrites nothing else: a file without the
 * block gets it appended, a file with it has that block replaced.
 *
 * The block is short on purpose. What the application is changes with the
 * code, and looprig serves that fresh through `app_context`; a copy of it
 * here would be read as true long after it stopped being so. The block holds
 * the instructions, and the commands as they stood when it was written,
 * labelled as that.
 *
 * FAILURE DIRECTION: closed, and all or nothing. A file whose markers do not
 * pair up is refused, and then no file is written: looprig cannot tell which
 * part of it is its own.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import type {AppContext} from '@looprig/core';
import {
  LooprigError,
  lf,
  stripBom,
  writeFileWhole,
  type HarnessId,
} from '@looprig/shared';

/** The context file each harness reads from the repository root. */
export const CONTEXT_FILE: Readonly<Record<HarnessId, string>> = {
  claude: 'CLAUDE.md',
  codex: 'AGENTS.md',
  gemini: 'GEMINI.md',
  opencode: 'AGENTS.md',
};

/** How each marker starts; what follows on the opening line is for people. */
const BEGIN = '<!-- looprig:begin';
const END = '<!-- looprig:end -->';
const BEGIN_LINE = `${BEGIN} — written by \`looprig setup\` and \`looprig update\`. Change what is outside these two markers, not what is between them. -->`;

/** A Claude Code import of another context file, alone on its line. */
const IMPORT_LINE = /^@(\S+\.md)[ \t]*$/gm;

/** What happened, or with `check` would happen, to one context file. */
export const CONTEXT_FILE_CHANGES = [
  /** The file did not exist. */
  'created',
  /** The file had no looprig block. */
  'added',
  /** The file's looprig block differed. */
  'updated',
  /** The file's looprig block was already this one. */
  'current',
] as const;
export type ContextFileChange = (typeof CONTEXT_FILE_CHANGES)[number];

export interface ContextFileResult {
  /** Repository-relative. */
  readonly file: string;
  readonly change: ContextFileChange;
}

/**
 * The block looprig keeps in a context file, markers included.
 *
 * @param context From `Engine.appContext()`; null leaves the commands out.
 */
export function contextBlock(context: AppContext | null): string {
  const commands = context?.profile.commands ?? [];
  return [
    BEGIN_LINE,
    // Blank lines inside the markers, as a Markdown formatter would put
    // them: a repository's own format check then passes on this block.
    '',
    '## Working here with looprig',
    '',
    'looprig holds this repository’s loop state, gates, memory and code map outside the agent harness. Its tools come from the `looprig` MCP server.',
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

/** Text with every run of whitespace as one space: how it reads, not how it is laid out. */
function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function unpaired(file: string, problem: string): never {
  throw new LooprigError(`${file}: ${problem}`, {
    code: 'E_INVALID_DEFINITION',
    hint: `looprig keeps one block there, from a line starting "${BEGIN}" to a line "${END}". Remove the stray marker, or both markers and what is between them, and run this again. Nothing was written.`,
  });
}

/**
 * The file's text with looprig's block in place.
 *
 * @param existing The file as it is, or null when there is none.
 */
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
    unpaired(file, 'has one of looprig’s markers without the other.');
  }
  if (
    text.slice(begin + BEGIN.length).includes(BEGIN) ||
    text.slice(end + END.length).includes(END)
  ) {
    unpaired(file, 'has more than one looprig block.');
  }
  // A repository's formatter may have wrapped or re-spaced the block. That is
  // not a change to what it says, and rewriting it would only start a fight
  // between the two; it is left exactly as the formatter put it.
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
    // Absent, or not a readable file: treated as absent, and the write that
    // follows reports what is really wrong with it.
    return null;
  }
}

/**
 * The context files to write for these harnesses. A file that only imports
 * another one being written is left out: Claude Code reads `@AGENTS.md` in
 * `CLAUDE.md` as that file's text, and would see the block twice.
 */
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

/**
 * Puts looprig's block into the context file of each harness, creating the
 * file where there is none, and leaving everything outside the block as it
 * was.
 *
 * @param root The repository root.
 * @param options.check Report only; write nothing.
 * @param options.existingOnly Leave out every file that has no looprig block
 *     yet: keep the blocks that are there in line, and put none where a
 *     person has not had one put.
 * @throws LooprigError `E_INVALID_DEFINITION` when a file's markers do not
 *     pair up. No file is written in that case.
 */
export function writeContextFiles(
  root: string,
  harnesses: readonly HarnessId[],
  context: AppContext | null,
  options: {readonly check?: boolean; readonly existingOnly?: boolean} = {}
): ContextFileResult[] {
  const block = contextBlock(context);
  // Every file is worked out before the first is written.
  const planned = targetFiles(root, harnesses)
    .map(file => {
      const existing = readText(path.join(root, file));
      // Written back with the line endings the file already has.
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
