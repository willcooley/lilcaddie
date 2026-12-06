import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {LIVE_STATUSES, isBranchName} from '@lilcaddie/core';
import {
  LilCaddieError,
  errorCode,
  isIdOf,
  parseId,
  stripBom,
  userDirectory,
  writeFileWhole,
  type RunId,
  type WorkId,
} from '@lilcaddie/shared';

import {
  isRunRecordTag,
  sandboxRepositoryId,
  sandboxRunStateVolume,
  sandboxStateVolumeOf,
} from './sandbox.js';

const KEPT_FORMAT = 'lilcaddie.kept/1';
const MAX_KEPT_RUNS = 100;
const MAX_KEPT_BYTES = 16_384;
const MAX_KEPT_NOTES = 1_000;

/** Whether a run of this status is not over: such a run's own record is kept for a person to answer. */
export function isKeptStatus(status: string): boolean {
  return LIVE_STATUSES.some(known => known === status);
}

const keptSchema = z.strictObject({
  format: z.literal(KEPT_FORMAT),
  run: z.string().max(100),
  loop: z.string().max(200),
  status: z.string().max(50),
  reason: z.string().max(2_000).nullable(),
  tag: z.string().max(100),
  branch: z.string().max(250),
  work: z.string().max(100).nullable(),
  at: z.string().max(40),
});

/** A run that stopped on a record of its own: where that record is, and the branch its work is on. */
export interface KeptRun {
  readonly run: RunId;
  readonly loop: string;
  /** As last seen. The record itself says where the run stands now. */
  readonly status: string;
  readonly reason: string | null;
  readonly tag: string;
  /** The Docker volume, named from the repository and the tag, never read from the note. */
  readonly volume: string;
  readonly branch: string;
  readonly work: WorkId | null;
  readonly at: string;
}

export function sandboxKeptDirectory(): string {
  return path.join(userDirectory(), 'kept');
}

function keptFile(root: string, run: RunId): string {
  return path.join(
    sandboxKeptDirectory(),
    `${sandboxRepositoryId(root)}-${run}.json`
  );
}

/** Notes on this machine that a run's own record is kept, and which branch its work came back on. */
export function noteKeptRun(
  root: string,
  kept: Omit<KeptRun, 'volume'>
): string {
  sandboxRunStateVolume(root, kept.tag);
  if (!isBranchName(kept.branch)) {
    throw new LilCaddieError(
      `"${kept.branch}" is not a name lilcaddie will give a branch.`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'This is a fault in lilcaddie, not in what you typed.',
      }
    );
  }
  const file = keptFile(root, kept.run);
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  writeFileWhole(
    file,
    `${JSON.stringify({format: KEPT_FORMAT, ...kept}, null, 2)}\n`,
    0o600
  );
  return file;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return errorCode(error) === 'EPERM';
  }
}

/** The process a lock file names, where it names one that still runs. */
function lockHolder(lock: string): number | null {
  let text: string;
  try {
    text = fs.readFileSync(lock, 'utf8');
  } catch {
    // No lock file, or one that cannot be read: nobody is known to hold it.
    return null;
  }
  const pid = Number(text.trim());
  return Number.isInteger(pid) && pid > 0 && isAlive(pid) ? pid : null;
}

/**
 * Takes a kept run for this process, so that two commands do not open its record at once: one driving it on while
 * another answers it. Returns what gives it back. A lock whose process has ended is taken over.
 */
export function lockKeptRun(root: string, run: RunId): () => void {
  const lock = `${keptFile(root, run)}.lock`;
  fs.mkdirSync(path.dirname(lock), {recursive: true, mode: 0o700});
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(lock, `${process.pid}\n`, {flag: 'wx', mode: 0o600});
      return () => {
        fs.rmSync(lock, {force: true});
      };
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') throw error;
    }
    const holder = lockHolder(lock);
    if (holder !== null) {
      throw new LilCaddieError(
        `Run ${run} is being worked on by another lilcaddie command on this machine (process ${holder}).`,
        {
          code: 'E_LEASED',
          hint: 'Wait for that command to end, then run this again. Two commands do not open one kept record at once.',
        }
      );
    }
    fs.rmSync(lock, {force: true});
  }
  throw new LilCaddieError(
    `Run ${run} could not be taken: another command took it at the same moment.`,
    {code: 'E_CONCURRENT', hint: 'Run this again.'}
  );
}

/** What a note file says, where it reads as one lilcaddie wrote: every name in it is one lilcaddie would have given. */
function noteIn(file: string): Omit<KeptRun, 'volume'> | null {
  let raw: string;
  try {
    if (fs.statSync(file).size > MAX_KEPT_BYTES) return null;
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    // No note, or one that cannot be read: there is nothing to say of it.
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(stripBom(raw));
  } catch {
    // Not JSON, so not a note lilcaddie wrote: it is passed over.
    return null;
  }
  const parsed = keptSchema.safeParse(json);
  if (!parsed.success) return null;
  const {run, work, tag, branch} = parsed.data;
  if (!isIdOf('run', run) || !isBranchName(branch) || !isRunRecordTag(tag)) {
    return null;
  }
  if (work !== null && !isIdOf('work', work)) return null;
  return {
    run: parseId('run', run),
    loop: parsed.data.loop,
    status: parsed.data.status,
    reason: parsed.data.reason,
    tag,
    branch,
    work: work === null ? null : parseId('work', work),
    at: parsed.data.at,
  };
}

function readNote(root: string, file: string): KeptRun | null {
  const note = noteIn(file);
  if (
    note === null ||
    path.basename(file) !== path.basename(keptFile(root, note.run))
  ) {
    return null;
  }
  return {...note, volume: sandboxRunStateVolume(root, note.tag)};
}

/** The runs of this repository noted as kept, oldest first. A note that does not read as one is passed over. */
export function keptRuns(root: string): KeptRun[] {
  const directory = sandboxKeptDirectory();
  const prefix = `${sandboxRepositoryId(root)}-`;
  let names: string[];
  try {
    names = fs.readdirSync(directory);
  } catch {
    // No directory of notes: no run is noted as kept.
    return [];
  }
  return names
    .filter(name => name.startsWith(prefix) && name.endsWith('.json'))
    .sort()
    .slice(0, MAX_KEPT_RUNS)
    .map(name => readNote(root, path.join(directory, name)))
    .filter(kept => kept !== null)
    .sort((a, b) =>
      a.at === b.at ? a.run.localeCompare(b.run) : a.at.localeCompare(b.at)
    );
}

export function keptRun(root: string, run: RunId): KeptRun {
  const kept = readNote(root, keptFile(root, run));
  if (kept === null) {
    throw new LilCaddieError(
      `Run ${run} is not one the repository at ${root} has kept on a record of its own.`,
      {
        code: 'E_NOT_FOUND',
        hint: 'Kept runs are noted for the repository they were started in: run this there. `lilcaddie sandbox kept` lists the runs that are. A run on the repository’s own record is answered without --kept.',
      }
    );
  }
  return kept;
}

export function forgetKeptRun(root: string, run: RunId): void {
  fs.rmSync(keptFile(root, run), {force: true});
}

const NOTE_NAME = /^([0-9a-f]{16})-(.+)\.json$/;

interface NotedVolume {
  readonly file: string;
  readonly volume: string;
  readonly run: RunId;
}

function notedVolumes(): NotedVolume[] {
  const directory = sandboxKeptDirectory();
  let names: string[];
  try {
    names = fs.readdirSync(directory);
  } catch {
    // No directory of notes: no run is noted as kept.
    return [];
  }
  const noted: NotedVolume[] = [];
  for (const name of names.sort().slice(0, MAX_KEPT_NOTES)) {
    const match = NOTE_NAME.exec(name);
    if (match === null) continue;
    const [, repository, run] = match;
    const file = path.join(directory, name);
    const note = noteIn(file);
    if (note === null || note.run !== run || repository === undefined) continue;
    noted.push({
      file,
      volume: `${sandboxStateVolumeOf(repository)}-${note.tag}`,
      run: note.run,
    });
  }
  return noted;
}

/** Every record on this machine on which a run is noted as waiting, whatever its repository: the volume's name, and the run. */
export function keptVolumes(): Map<string, RunId> {
  return new Map(notedVolumes().map(noted => [noted.volume, noted.run]));
}

/** Forgets the run noted as waiting on this record, whatever its repository: for a record that was removed. */
export function forgetKeptVolume(volume: string): void {
  for (const noted of notedVolumes()) {
    if (noted.volume === volume) fs.rmSync(noted.file, {force: true});
  }
}
