import {
  findProjectRoot,
  loadedProblem,
  openProject,
  readDefinitions,
  type AppContext,
  type Definitions,
} from '@lilcaddie/core';
import {
  readAgentsToml,
  syncHarnesses,
  writeContextFiles,
  type ContextFileResult,
  type SyncState,
} from '@lilcaddie/harness';
import {
  HARNESS_IDS,
  LilCaddieError,
  seenLine,
  type HarnessId,
} from '@lilcaddie/shared';
import {
  EXIT_NOT_YET,
  EXIT_OK,
  SYNC_AFTER_TRUST,
  requiresTrust,
  whoami,
  type CliIo,
  type Command,
} from '../command.js';
import {harnessesIn} from './wiring.js';

export const DONE: Readonly<Record<SyncState, string>> = {
  current: 'unchanged',
  missing: 'written',
  stale: 'updated',
  edited: 'replaced',
  foreign: 'replaced',
  orphan: 'removed',
};

export const FOUND: Readonly<Record<SyncState, string>> = {
  current: 'in sync',
  missing: 'missing',
  stale: 'out of date',
  edited: 'edited by hand',
  foreign: 'in the way: not written by sync',
  orphan: 'left over: its source is gone',
};

/**
 * What this repository defines, read once, and why its skills and commands may
 * not be written out: null where they may. Write out these definitions and no
 * later reading, which nobody was asked about.
 */
export function definitionsToWriteOut(
  io: CliIo,
  root: string
): {readonly definitions: Definitions; readonly problem: string | null} {
  const definitions = readDefinitions(root);
  return {
    definitions,
    problem: requiresTrust(io) ? loadedProblem({root, definitions}) : null,
  };
}

function recordedContext(root: string): AppContext | null | undefined {
  try {
    const session = openProject(root, {actor: whoami()});
    try {
      return session.engine.appContext();
    } finally {
      session.close();
    }
  } catch {
    return undefined;
  }
}

function syncContextFiles(
  root: string,
  harnesses: readonly HarnessId[],
  check: boolean
): ContextFileResult[] {
  const context = recordedContext(root);
  if (context === undefined) return [];
  return writeContextFiles(root, harnesses, context, {
    check,
    existingOnly: true,
  });
}

export const SYNC_COMMANDS: Readonly<Record<string, Command>> = {
  sync: {
    usage: `lilcaddie sync [--check] [--force] [--harness <${HARNESS_IDS.join('|')}>]...`,
    summary:
      'Write .lilcaddie/skills and .lilcaddie/commands out for each harness, and keep lilcaddie’s block in the context files that have one up to date. --check only reports.',
    options: {
      check: {type: 'boolean'},
      force: {type: 'boolean'},
      harness: {type: 'string', multiple: true},
    },
    needs: 'nothing',
    run: ({io, args}) => {
      const check = args.values['check'] === true;
      const root = findProjectRoot(io.cwd);
      const harnesses =
        harnessesIn(args) ?? readAgentsToml(root).harnesses ?? undefined;
      const {definitions, problem} = definitionsToWriteOut(io, root);
      if (!check && problem !== null) {
        throw new LilCaddieError(`Nothing was written out. ${problem}`, {
          code: 'E_UNTRUSTED',
          hint: `Its skills and commands become what every session in these harnesses is told. ${SYNC_AFTER_TRUST}`,
        });
      }
      const result = syncHarnesses(root, {
        harnesses,
        check,
        force: args.values['force'] === true,
        definitions,
      });
      const blocks = syncContextFiles(root, harnesses ?? HARNESS_IDS, check);
      const blocksInSync = blocks.every(block => block.change === 'current');
      if (result.skills.length === 0 && result.commands.length === 0) {
        io.out(
          'Nothing to sync. Add a skill as .lilcaddie/skills/<name>/SKILL.md or a command as .lilcaddie/commands/<name>.md.'
        );
      } else {
        io.out(
          `${result.skills.length} skill(s), ${result.commands.length} command(s).`
        );
      }
      const words = check ? FOUND : DONE;
      for (const entry of result.entries) {
        if (entry.state === 'current' && !check) continue;
        io.out(
          `${entry.state === 'current' ? '✓' : check ? '✗' : '·'} ${seenLine(entry.path)} — ${words[entry.state]}`
        );
      }
      for (const block of blocks) {
        if (block.change === 'current') {
          if (check) io.out(`✓ ${block.file} — lilcaddie’s block in sync`);
        } else {
          io.out(
            check
              ? `✗ ${block.file} — lilcaddie’s block is out of date`
              : `· ${block.file} — lilcaddie’s block updated`
          );
        }
      }
      if (check && !(result.inSync && blocksInSync)) {
        io.out(
          'Out of sync. Run `lilcaddie sync` to bring the harness files into line.'
        );
        return EXIT_NOT_YET;
      }
      if (
        !check &&
        !result.applied &&
        blocksInSync &&
        result.entries.length > 0
      ) {
        io.out('Already in sync.');
      }
      return EXIT_OK;
    },
  },
};
