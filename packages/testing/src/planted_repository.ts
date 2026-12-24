import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const MARKER = 'PLANTED-RAN';
const LONG_AGO = new Date(0);

/**
 * Where a planted repository keeps what git reads: all beside `HEAD`, or with `refs`, `objects` and `config` in a
 * second folder that a file named `commondir` points to.
 */
export const PLANTED_LAYOUTS = ['whole', 'split'] as const;
export type PlantedLayout = (typeof PLANTED_LAYOUTS)[number];

const STORE = 'store';

export interface PlantedRepository {
  /** The folder whose ordinary files git takes for a repository of its own. */
  readonly folder: string;
  /** Whether the program that folder's configuration names has run since this was last asked. */
  readonly ran: () => boolean;
}

/**
 * An ordinary repository in `base` with a folder `app` laid out as git's own, as it can come with a clone. Its
 * configuration names a filter, which only writes a file into `base`.
 */
export function plantRepository(
  base: string,
  layout: PlantedLayout = 'whole'
): PlantedRepository {
  const folder = path.join(base, 'app');
  const marker = path.join(base, MARKER);
  const git = (...args: readonly string[]): void => {
    execFileSync('git', [...args], {cwd: base, stdio: 'ignore'});
  };
  git('init', '-q');
  git('init', '-q', '--bare', folder);
  // git names the second folder as a checkout too, so it holds a file of its own.
  const files = [folder, path.join(folder, STORE)].map(holder => {
    fs.mkdirSync(holder, {recursive: true});
    const file = path.join(holder, 'a.txt');
    fs.writeFileSync(file, 'one\n');
    return file;
  });
  git(`--git-dir=${folder}`, `--work-tree=${folder}`, 'add', ...files);
  const filter = `[filter "planted"]\n\tclean = "sh -c 'echo ran > \\"${marker.replaceAll('\\', '/')}\\"; cat'"\n`;
  const checkout =
    '[core]\n\trepositoryformatversion = 0\n\tbare = false\n\tworktree = .\n';
  if (layout === 'whole') {
    fs.writeFileSync(path.join(folder, 'config'), `${checkout}${filter}`);
  } else {
    const store = path.join(folder, STORE);
    for (const name of ['refs', 'objects']) {
      fs.renameSync(path.join(folder, name), path.join(store, name));
    }
    fs.rmSync(path.join(folder, 'config'));
    fs.writeFileSync(path.join(folder, 'commondir'), `${STORE}\n`);
    // git takes a work tree from the folder's own configuration only, and reads that only where the shared one says so.
    fs.writeFileSync(path.join(folder, 'config.worktree'), checkout);
    fs.writeFileSync(
      path.join(store, 'config'),
      `[core]\n\trepositoryformatversion = 1\n[extensions]\n\tworktreeConfig = true\n${filter}`
    );
  }
  fs.writeFileSync(
    path.join(folder, '.gitattributes'),
    '*.txt filter=planted\n'
  );
  // The size stays and the time does not, so git has to run the filter to know whether the file changed.
  for (const file of files) fs.utimesSync(file, LONG_AGO, LONG_AGO);
  return {
    folder,
    ran: () => {
      const seen = fs.existsSync(marker);
      fs.rmSync(marker, {force: true});
      return seen;
    },
  };
}
