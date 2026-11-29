/**
 * The applications a person works on: the repositories they have told the
 * viewer about, so that one page can show the work going on in all of them.
 *
 * The list is the person's own and lives with them, not in any repository:
 * `~/.looprig/applications.json`. A repository gets onto it only by being
 * named (`looprig view --add <path>`). The viewer never searches the disk
 * for projects, and reads a record only in a repository on this list or the
 * one it was started in.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {findProjectRoot, listGitWorktrees} from '@looprig/core';
import {ENV, LooprigError, errorChain, readEnv} from '@looprig/shared';
import {z} from 'zod';

import type {ApplicationView, ApplicationsView} from './api.js';
import {checkoutId, workView} from './work.js';

/** Applications listed before the rest are left off (ENGINEERING.md D10). */
const MAX_APPLICATIONS = 50;

const fileSchema = z.object({
  applications: z.array(z.object({path: z.string().min(1)})),
});

/** Where the list is kept. */
export function applicationsFile(): string {
  return (
    readEnv(ENV.applications) ??
    path.join(os.homedir(), '.looprig', 'applications.json')
  );
}

/** A path in the one form two spellings of it share. */
function canonical(where: string): string {
  const resolved = path.resolve(where);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * The repositories on the list, as they were added. No list is an empty one.
 *
 * @throws LooprigError `E_INVALID_INPUT` when the file is there and is not a
 *     list this can read.
 */
export function readApplications(): string[] {
  const file = applicationsFile();
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    // Nothing has been added yet.
    return [];
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new LooprigError(`${file} is not JSON.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Fix it, or delete it and add your repositories again with `looprig view --add <path>`.',
      cause: error,
    });
  }
  const parsed = fileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new LooprigError(`${file} is not a list of applications.`, {
      code: 'E_INVALID_INPUT',
      hint: 'It holds { "applications": [{ "path": "…" }] }. Fix it, or delete it and add your repositories again.',
      cause: parsed.error,
    });
  }
  return parsed.data.applications.map(entry => entry.path);
}

function writeApplications(paths: readonly string[]): void {
  const file = applicationsFile();
  fs.mkdirSync(path.dirname(file), {recursive: true});
  // Written beside it and moved into place, so a reader never sees half.
  const partial = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(
      partial,
      `${JSON.stringify({applications: paths.map(entry => ({path: entry}))}, null, 2)}\n`
    );
    fs.renameSync(partial, file);
  } finally {
    fs.rmSync(partial, {force: true});
  }
}

/**
 * Adds the repository `where` is in to the list.
 *
 * @returns The project's root, and whether it was already listed.
 * @throws LooprigError `E_NOT_INITIALIZED` when `where` is in no looprig
 *     project: nothing is added.
 */
export function addApplication(where: string): {
  readonly root: string;
  readonly added: boolean;
} {
  // Found before anything is written: a folder with no project is refused.
  const root = findProjectRoot(where);
  const listed = readApplications();
  if (listed.some(entry => canonical(entry) === canonical(root))) {
    return {root, added: false};
  }
  writeApplications([...listed, root]);
  return {root, added: true};
}

/**
 * Takes a repository off the list. Its record is not touched.
 *
 * @returns Whether it was on the list.
 */
export function forgetApplication(where: string): boolean {
  const listed = readApplications();
  const kept = listed.filter(entry => canonical(entry) !== canonical(where));
  if (kept.length === listed.length) return false;
  writeApplications(kept);
  return true;
}

/** The main checkout of the repository `root` is in, or `root` outside git. */
function mainCheckout(root: string): string {
  return listGitWorktrees(root)?.find(tree => tree.main)?.path ?? root;
}

/**
 * Every folder the viewer may read a record in: the one it was started in,
 * then each repository on the list. A list that cannot be read is no list,
 * here; the applications page is where that is said.
 */
export function readableRoots(started: string): string[] {
  try {
    return [started, ...readApplications()];
  } catch {
    return [started];
  }
}

function applicationView(
  root: string,
  main: string,
  started: string,
  here: boolean
): ApplicationView {
  const base = {
    id: checkoutId(main),
    name: path.basename(main),
    path: main,
    here,
  };
  if (!fs.existsSync(root)) {
    return {
      ...base,
      problem: 'Its folder is not there any more.',
      items: [],
    };
  }
  try {
    // Worktrunk is not asked here: one page of many repositories should not
    // wait on a program per repository. The work page of each one asks.
    return {
      ...base,
      problem: null,
      items: workView(root, started, null, started).items,
    };
  } catch (error) {
    return {...base, problem: errorChain(error), items: []};
  }
}

/**
 * The applications and the work in each: the repository the viewer was
 * started in first, then those on the list, each once.
 */
export function applicationsView(started: string): ApplicationsView {
  let listed: string[] = [];
  let problem: string | null = null;
  try {
    listed = readApplications();
  } catch (error) {
    problem = errorChain(error);
  }
  const seen = new Set<string>();
  const applications: ApplicationView[] = [];
  for (const root of [started, ...listed].slice(0, MAX_APPLICATIONS + 1)) {
    // git is asked once for each: it is the slow part of this page.
    const main = mainCheckout(root);
    const key = canonical(main);
    if (seen.has(key)) continue;
    seen.add(key);
    // The first is the repository the viewer was started in.
    applications.push(
      applicationView(root, main, started, applications.length === 0)
    );
  }
  return {file: applicationsFile(), problem, applications};
}
