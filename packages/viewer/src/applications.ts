import * as fs from 'node:fs';
import * as path from 'node:path';

import {findProjectRoot} from '@lilcaddie/core';
import {
  ENV,
  LilCaddieError,
  errorChain,
  readEnv,
  userDirectory,
} from '@lilcaddie/shared';
import {z} from 'zod';

import type {ApplicationView, ApplicationsView} from './api.js';
import {
  checkoutId,
  checkouts,
  workView,
  type Checkouts,
  type KeptCheckouts,
} from './work.js';

const MAX_APPLICATIONS = 50;

const fileSchema = z.object({
  applications: z.array(z.object({path: z.string().min(1)})),
});

export function applicationsFile(): string {
  return (
    readEnv(ENV.applications) ?? path.join(userDirectory(), 'applications.json')
  );
}

export function canonical(where: string): string {
  let resolved = path.resolve(where);
  try {
    // A short Windows name (RUNNER~1) or a link names the same folder as its real path.
    resolved = fs.realpathSync.native(resolved);
  } catch {
    // Not there: compared as written.
  }
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function readApplications(): string[] {
  const file = applicationsFile();
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new LilCaddieError(`${file} is not JSON.`, {
      code: 'E_INVALID_INPUT',
      hint: 'Fix it, or delete it and add your repositories again with `lilcaddie view --add <path>`.',
      cause: error,
    });
  }
  const parsed = fileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new LilCaddieError(`${file} is not a list of applications.`, {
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

export function addApplication(where: string): {
  readonly root: string;
  readonly added: boolean;
} {
  const root = findProjectRoot(where);
  const listed = readApplications();
  if (listed.some(entry => canonical(entry) === canonical(root))) {
    return {root, added: false};
  }
  writeApplications([...listed, root]);
  return {root, added: true};
}

export function forgetApplication(where: string): boolean {
  const listed = readApplications();
  const kept = listed.filter(entry => canonical(entry) !== canonical(where));
  if (kept.length === listed.length) return false;
  writeApplications(kept);
  return true;
}

export function readableRoots(started: string): string[] {
  try {
    return [started, ...readApplications()];
  } catch {
    return [started];
  }
}

// Across every application a count of changed files may be a minute old: the Work page of one repository asks sooner.
const LISTED_CHANGES_KEPT_MS = 60_000;

function applicationView(
  root: string,
  main: string,
  started: string,
  here: boolean,
  kept: KeptCheckouts | undefined,
  found: Checkouts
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
    return {
      ...base,
      problem: null,
      items: workView(
        root,
        started,
        null,
        started,
        kept === undefined
          ? undefined
          : {...kept, changesKeptMs: LISTED_CHANGES_KEPT_MS},
        found
      ).items,
    };
  } catch (error) {
    return {...base, problem: errorChain(error), items: []};
  }
}

export function applicationsView(
  started: string,
  kept?: KeptCheckouts
): ApplicationsView {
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
    const found = checkouts(root);
    const main = found.trees.find(tree => tree.main)?.path ?? root;
    const key = canonical(main);
    if (seen.has(key)) continue;
    seen.add(key);
    applications.push(
      applicationView(
        root,
        main,
        started,
        applications.length === 0,
        kept,
        found
      )
    );
  }
  return {file: applicationsFile(), problem, applications};
}
