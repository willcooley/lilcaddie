/**
 * Skills and commands, written out for each harness, and looprig's block in
 * each context file that already has one.
 */
import {findProjectRoot, openProject, type AppContext} from '@looprig/core';
import {
  readAgentsToml,
  syncHarnesses,
  writeContextFiles,
  type ContextFileResult,
  type SyncState,
} from '@looprig/harness';
import {HARNESS_IDS, LooprigError, type HarnessId} from '@looprig/shared';
import {
  EXIT_NOT_YET,
  EXIT_OK,
  SYNC_AFTER_TRUST,
  unsyncable,
  whoami,
  type Command,
} from '../command.js';
import {harnessesIn} from './wiring.js';

/** What `sync` did, or `--check` found, for a file in each state. */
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
 * What is known about the application, as last built, without bringing it
 * up to date: `sync` compares what is written with what is recorded, and
 * reads no source file.
 *
 * @returns undefined when it cannot be read at all. That is not the same as
 *     "nothing is known": the block cannot then be judged, and is left alone.
 */
function recordedContext(root: string): AppContext | null | undefined {
  try {
    const session = openProject(root, {actor: whoami()});
    try {
      return session.engine.appContext();
    } finally {
      session.close();
    }
  } catch {
    // A project that does not load is reported by the commands that need it
    // to; sync still has skills and commands to write out.
    return undefined;
  }
}

/**
 * looprig's block in the context files that already hold one: compared with
 * what it would be now and, unless `check` is set, brought into line. A
 * file with no block is never given one here; `setup` and `update` do that.
 */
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
    usage: `looprig sync [--check] [--force] [--harness <${HARNESS_IDS.join('|')}>]...`,
    summary:
      'Write .looprig/skills and .looprig/commands out for each harness, and keep looprig’s block in the context files that have one up to date. --check only reports.',
    options: {
      check: {type: 'boolean'},
      force: {type: 'boolean'},
      harness: {type: 'string', multiple: true},
    },
    needs: 'nothing',
    run: ({io, args}) => {
      const check = args.values['check'] === true;
      const root = findProjectRoot(io.cwd);
      // Asked for, else the ones agents.toml names, else all of them.
      const harnesses =
        harnessesIn(args) ?? readAgentsToml(root).harnesses ?? undefined;
      // Reporting changes nothing; writing them out is what is asked about.
      const problem = check ? null : unsyncable(io, root);
      if (problem !== null) {
        throw new LooprigError(`Nothing was written out. ${problem}`, {
          code: 'E_UNTRUSTED',
          hint: `Its skills and commands become what every session in these harnesses is told. ${SYNC_AFTER_TRUST}`,
        });
      }
      const result = syncHarnesses(root, {
        harnesses,
        check,
        force: args.values['force'] === true,
      });
      const blocks = syncContextFiles(root, harnesses ?? HARNESS_IDS, check);
      const blocksInSync = blocks.every(block => block.change === 'current');
      if (result.skills.length === 0 && result.commands.length === 0) {
        io.out(
          'Nothing to sync. Add a skill as .looprig/skills/<name>/SKILL.md or a command as .looprig/commands/<name>.md.'
        );
      } else {
        io.out(
          `${result.skills.length} skill(s), ${result.commands.length} command(s).`
        );
      }
      const words = check ? FOUND : DONE;
      for (const entry of result.entries) {
        // A file that was already right is not news, unless that is all there is.
        if (entry.state === 'current' && !check) continue;
        io.out(
          `${entry.state === 'current' ? '✓' : check ? '✗' : '·'} ${entry.path} — ${words[entry.state]}`
        );
      }
      for (const block of blocks) {
        if (block.change === 'current') {
          if (check) io.out(`✓ ${block.file} — looprig’s block in sync`);
        } else {
          io.out(
            check
              ? `✗ ${block.file} — looprig’s block is out of date`
              : `· ${block.file} — looprig’s block updated`
          );
        }
      }
      if (check && !(result.inSync && blocksInSync)) {
        io.out(
          'Out of sync. Run `looprig sync` to bring the harness files into line.'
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
