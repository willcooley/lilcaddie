/** Skills and commands, written out for each harness. */
import {findProjectRoot} from '@looprig/core';
import {readAgentsToml, syncHarnesses, type SyncState} from '@looprig/harness';
import {HARNESS_IDS} from '@looprig/shared';
import {EXIT_NOT_YET, EXIT_OK, type Command} from '../command.js';
import {harnessesIn} from './setup.js';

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

export const SYNC_COMMANDS: Readonly<Record<string, Command>> = {
  sync: {
    usage: `looprig sync [--check] [--force] [--harness <${HARNESS_IDS.join('|')}>]...`,
    summary:
      'Write .looprig/skills and .looprig/commands out for each harness. --check only reports.',
    options: {
      check: {type: 'boolean'},
      force: {type: 'boolean'},
      harness: {type: 'string', multiple: true},
    },
    needs: 'nothing',
    run: ({io, args}) => {
      const check = args.values['check'] === true;
      const root = findProjectRoot(io.cwd);
      const result = syncHarnesses(root, {
        // Asked for, else the ones agents.toml names, else all of them.
        harnesses:
          harnessesIn(args) ?? readAgentsToml(root).harnesses ?? undefined,
        check,
        force: args.values['force'] === true,
      });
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
      if (check && !result.inSync) {
        io.out(
          'Out of sync. Run `looprig sync` to bring the harness files into line.'
        );
        return EXIT_NOT_YET;
      }
      if (!check && !result.applied && result.entries.length > 0) {
        io.out('Already in sync.');
      }
      return EXIT_OK;
    },
  },
};
