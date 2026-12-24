import {spawnSync} from 'node:child_process';

import {inPlantedRepository} from '@lilcaddie/core';
import {resolveProgram} from '@lilcaddie/shared';
import {z} from 'zod';

const TIMEOUT_MS = 8_000;
const MAX_BUFFER_BYTES = 8 * 1024 * 1024;

const PROGRAMS: readonly string[] =
  process.platform === 'win32' ? ['git-wt'] : ['wt', 'git-wt'];

const listSchema = z.object({
  schema: z.literal(2),
  items: z.array(
    z.object({
      branch: z.string().nullish(),
      default_branch: z
        .object({ahead: z.number().nullish(), behind: z.number().nullish()})
        .nullish(),
      pr: z
        .object({number: z.number().nullish(), url: z.string().nullish()})
        .nullish(),
      checks: z.object({status: z.string().nullish()}).nullish(),
      marker: z.string().nullish(),
    })
  ),
});

export interface Forge {
  readonly pr: {readonly number: number; readonly url: string | null} | null;
  readonly checks: string | null;
  readonly marker: string | null;
  readonly ahead: number | null;
  readonly behind: number | null;
}

export function parseWorktrunkList(text: string): Map<string, Forge> | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = listSchema.safeParse(raw);
  if (!parsed.success) return null;
  const byBranch = new Map<string, Forge>();
  for (const item of parsed.data.items) {
    if (item.branch === null || item.branch === undefined) continue;
    const number = item.pr?.number;
    byBranch.set(item.branch, {
      pr:
        number === null || number === undefined
          ? null
          : {number, url: item.pr?.url ?? null},
      checks: item.checks?.status ?? null,
      marker: item.marker ?? null,
      ahead: item.default_branch?.ahead ?? null,
      behind: item.default_branch?.behind ?? null,
    });
  }
  return byBranch;
}

export function readWorktrunk(root: string): Map<string, Forge> | null {
  // Worktrunk runs git, without the options lilcaddie gives it.
  if (inPlantedRepository(root)) return null;
  for (const name of PROGRAMS) {
    const program = resolveProgram(name, root);
    if (program === null) continue;
    // One of PROGRAMS by name, fixed arguments, no shell.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const result = spawnSync(program, ['list', '--format=json'], {
      cwd: root,
      encoding: 'utf8',
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_BUFFER_BYTES,
      windowsHide: true,
    });
    const stdout: unknown = result.stdout;
    if (result.status !== 0 || typeof stdout !== 'string') continue;
    const parsed = parseWorktrunkList(stdout);
    if (parsed !== null) return parsed;
  }
  return null;
}
