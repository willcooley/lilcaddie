import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {LilCaddieError, errorChain, stripBom} from '@lilcaddie/shared';

import {
  SANDBOX_HOME_VOLUME,
  sandboxCopiesDirectory,
  sandboxLogDirectory,
  sandboxStateVolume,
} from './sandbox.js';

export const SANDBOX_RUN_PREFIX = 'lilcaddie-run-';
export const SANDBOX_PROXY_PREFIX = 'lilcaddie-proxy-';
export const SANDBOX_EGRESS_PREFIX = 'lilcaddie-egress-';
const IMAGE_REPOSITORY = 'lilcaddie-sandbox';
const SANDBOX_LABEL = /(?:^|,)lilcaddie\.sandbox=(run|egress|helper)(?:,|$)/;

export const DEFAULT_CLEAR_HOURS = 24;
export const MIN_CLEAR_HOURS = 1;
export const MAX_CLEAR_HOURS = 24 * 365;
export const SANDBOX_USAGE_WARN_BYTES = 10_000_000_000;
const MAX_WALKED_FILES = 200_000;
const MAX_LISTED_COPIES = 500;
const HOUR_MS = 3_600_000;

export const SANDBOX_USAGE_KINDS = [
  'image',
  'build-cache',
  'login',
  'record',
  'run-record',
  'run',
  'proxy',
  'helper',
  'network',
  'copy',
  'logs',
] as const;
export type SandboxUsageKind = (typeof SANDBOX_USAGE_KINDS)[number];

export interface SandboxUsageItem {
  readonly kind: SandboxUsageKind;
  readonly name: string;
  readonly bytes: number | null;
  readonly at: string | null;
  readonly note: string;
  readonly repository: string | null;
  readonly inUse: boolean;
  readonly complete: boolean;
}

const row = z.record(z.string(), z.unknown());
const dockerUsageSchema = z.object({
  Images: z.array(row).nullish(),
  Containers: z.array(row).nullish(),
  Volumes: z.array(row).nullish(),
  BuildCache: z.array(row).nullish(),
});

export interface DockerUsage {
  readonly images: ReadonlyArray<Readonly<Record<string, unknown>>>;
  readonly containers: ReadonlyArray<Readonly<Record<string, unknown>>>;
  readonly volumes: ReadonlyArray<Readonly<Record<string, unknown>>>;
  readonly buildCache: ReadonlyArray<Readonly<Record<string, unknown>>>;
}

export const DOCKER_USAGE_ARGS: readonly string[] = [
  'system',
  'df',
  '--verbose',
  '--format',
  '{{json .}}',
];

export const DOCKER_NETWORKS_ARGS: readonly string[] = [
  'network',
  'ls',
  '--filter',
  `name=${SANDBOX_EGRESS_PREFIX}`,
  '--format',
  '{{.Name}}',
];

export function parseDockerUsage(printed: string): DockerUsage {
  let raw: unknown;
  try {
    raw = JSON.parse(stripBom(printed).trim()) as unknown;
  } catch (error) {
    throw new LilCaddieError(
      'Docker’s answer about its disk use was not JSON.',
      {
        code: 'E_INVALID_INPUT',
        hint: 'Run `docker system df --verbose --format "{{json .}}"` yourself to see what it prints; lilcaddie reads that.',
        cause: error,
      }
    );
  }
  const parsed = dockerUsageSchema.safeParse(raw);
  if (!parsed.success) {
    throw new LilCaddieError(
      `Docker’s answer about its disk use was not in the shape lilcaddie reads: ${errorChain(parsed.error)}`,
      {
        code: 'E_INVALID_INPUT',
        hint: 'Run `docker system df --verbose --format "{{json .}}"` yourself to see what it prints.',
      }
    );
  }
  return {
    images: parsed.data.Images ?? [],
    containers: parsed.data.Containers ?? [],
    volumes: parsed.data.Volumes ?? [],
    buildCache: parsed.data.BuildCache ?? [],
  };
}

const SIZE = /^([0-9]+(?:\.[0-9]+)?)\s*([kKMGTP]?i?B)$/;
const UNIT_BYTES: Readonly<Record<string, number>> = {
  B: 1,
  kB: 1e3,
  KB: 1e3,
  MB: 1e6,
  GB: 1e9,
  TB: 1e12,
  PB: 1e15,
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
  TiB: 1024 ** 4,
  PiB: 1024 ** 5,
};

export function parseDockerSize(printed: unknown): number | null {
  if (typeof printed !== 'string') return null;
  const match = SIZE.exec(printed.trim().split(' ')[0] ?? '');
  const unit = UNIT_BYTES[match?.[2] ?? ''];
  if (match === null || unit === undefined) return null;
  return Math.round(Number.parseFloat(match[1] ?? '') * unit);
}

const SHOWN_UNITS = ['B', 'kB', 'MB', 'GB', 'TB'] as const;

export function shownBytes(bytes: number | null): string {
  if (bytes === null) return 'size not known';
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < SHOWN_UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  const digits = unit === 0 || value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${SHOWN_UNITS[unit] ?? 'B'}`;
}

const DOCKER_TIME =
  /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d+))?\s*(?:([+-])(\d{2}):?(\d{2})|Z)?/;

export function parseDockerTime(printed: unknown): string | null {
  if (typeof printed !== 'string') return null;
  const match = DOCKER_TIME.exec(printed.trim());
  if (match === null) return null;
  const [, day, time, fraction, sign, hours, minutes] = match;
  const zone = sign === undefined ? 'Z' : `${sign}${hours}:${minutes}`;
  const at = Date.parse(
    `${day}T${time}.${(fraction ?? '0').slice(0, 3).padEnd(3, '0')}${zone}`
  );
  return Number.isNaN(at) ? null : isoOf(at);
}

function isoOf(ms: number): string {
  return new Date(ms).toISOString();
}

const STAMP = /(\d{4}-\d{2}-\d{2})t(\d{2})-(\d{2})-(\d{2})-(\d{3})z$/i;

export function parseSandboxStamp(name: string): string | null {
  const match = STAMP.exec(name);
  if (match === null) return null;
  const [, day, hours, minutes, seconds, millis] = match;
  const at = Date.parse(`${day}T${hours}:${minutes}:${seconds}.${millis}Z`);
  return Number.isNaN(at) ? null : isoOf(at);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const STATE_VOLUME = /^lilcaddie-state-([0-9a-f]{16})(?:-(.+))?$/;

interface StateVolume {
  readonly repository: string;
  readonly run: string | null;
}

/** A record volume's repository, and the run whose own record it is, if it is one run's. */
function stateVolume(name: string): StateVolume | null {
  const match = STATE_VOLUME.exec(name);
  if (match?.[1] === undefined) return null;
  return {repository: match[1], run: match[2] ?? null};
}

export interface SandboxCopy {
  readonly name: string;
  readonly directory: string;
  readonly bytes: number;
  readonly complete: boolean;
}

interface Measured {
  readonly bytes: number;
  readonly complete: boolean;
}

function measure(directory: string, budget: {left: number}): Measured {
  let bytes = 0;
  let complete = true;
  const pending = [directory];
  for (;;) {
    const current = pending.pop();
    if (current === undefined) break;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, {withFileTypes: true});
    } catch {
      // Unreadable: what could be read is still counted, and the total is marked partial.
      complete = false;
      continue;
    }
    for (const entry of entries) {
      if (budget.left <= 0) return {bytes, complete: false};
      budget.left--;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        pending.push(full);
      } else if (entry.isFile()) {
        try {
          bytes += fs.statSync(full).size;
        } catch {
          // Gone or unreadable since it was listed.
          complete = false;
        }
      }
    }
  }
  return {bytes, complete};
}

export function readSandboxCopies(): SandboxCopy[] {
  const directory = sandboxCopiesDirectory();
  let names: string[];
  try {
    names = fs
      .readdirSync(directory, {withFileTypes: true})
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort();
  } catch {
    // No copies folder: no run on a copy has been made here.
    return [];
  }
  const budget = {left: MAX_WALKED_FILES};
  return names.slice(0, MAX_LISTED_COPIES).map(name => ({
    name,
    directory: path.join(directory, name),
    ...measure(path.join(directory, name), budget),
  }));
}

export function readSandboxLogs(): Measured {
  return measure(sandboxLogDirectory(), {left: MAX_WALKED_FILES});
}

export interface SandboxUsageInput {
  readonly docker: DockerUsage;
  readonly networks: readonly string[];
  readonly copies: readonly SandboxCopy[];
  readonly logs: Measured;
  readonly root: string | null;
}

function containerItem(
  container: Readonly<Record<string, unknown>>
): SandboxUsageItem | null {
  const role = SANDBOX_LABEL.exec(text(container['Labels']))?.[1];
  if (role === undefined) return null;
  const name = text(container['Names']);
  const state = text(container['State']);
  const record = text(container['Mounts'])
    .split(',')
    .map(mount => stateVolume(mount))
    .find(volume => volume !== null);
  return {
    kind: role === 'run' ? 'run' : role === 'egress' ? 'proxy' : 'helper',
    name,
    bytes: parseDockerSize(container['Size']),
    at: parseDockerTime(container['CreatedAt']),
    note:
      role === 'helper'
        ? `a repository’s helper container, ${state}; lilcaddie sandbox stop ends it`
        : role === 'run'
          ? `a sandbox run, ${state}`
          : `a run’s proxy, ${state}`,
    repository: record?.repository ?? null,
    inUse: state === 'running',
    complete: true,
  };
}

export function sandboxUsage(input: SandboxUsageInput): SandboxUsageItem[] {
  const items: SandboxUsageItem[] = [];
  const whole = {repository: null, inUse: false, complete: true} as const;
  for (const image of input.docker.images) {
    if (text(image['Repository']) !== IMAGE_REPOSITORY) continue;
    items.push({
      ...whole,
      kind: 'image',
      name: `${IMAGE_REPOSITORY}:${text(image['Tag'])}`,
      bytes: parseDockerSize(image['Size']),
      at: parseDockerTime(image['CreatedAt']),
      note: 'a sandbox image; lilcaddie sandbox build replaces it',
      inUse: text(image['Containers']) !== '0',
    });
  }
  const cache = input.docker.buildCache;
  if (cache.length > 0) {
    items.push({
      ...whole,
      kind: 'build-cache',
      name: 'Docker’s build cache',
      bytes: cache.reduce(
        (sum, entry) => sum + (parseDockerSize(entry['Size']) ?? 0),
        0
      ),
      at: null,
      note: `${cache.length} record(s), from every image built on this machine, not the sandbox’s alone`,
      complete: false,
    });
  }
  const here = input.root === null ? null : sandboxStateVolume(input.root);
  for (const volume of input.docker.volumes) {
    const name = text(volume['Name']);
    const login = name === SANDBOX_HOME_VOLUME;
    const record = login ? null : stateVolume(name);
    if (!login && record === null) continue;
    const ofRun = record !== null && record.run !== null;
    items.push({
      ...whole,
      kind: login ? 'login' : ofRun ? 'run-record' : 'record',
      name,
      bytes: parseDockerSize(volume['Size']),
      at: ofRun ? parseSandboxStamp(name) : null,
      note: login
        ? 'the sandbox’s home: the harnesses’ logins and caches'
        : ofRun
          ? 'the record of one run that had a record of its own, kept because the run did not complete or its record was not brought back'
          : name === here
            ? 'this repository’s record'
            : 'a repository’s record',
      repository: record?.repository ?? null,
      inUse: text(volume['Links']) !== '0',
    });
  }
  for (const container of input.docker.containers) {
    const item = containerItem(container);
    if (item !== null) items.push(item);
  }
  for (const network of input.networks) {
    if (!network.startsWith(SANDBOX_EGRESS_PREFIX)) continue;
    items.push({
      ...whole,
      kind: 'network',
      name: network,
      bytes: 0,
      at: parseSandboxStamp(network),
      note: 'a run’s closed network',
    });
  }
  for (const copy of input.copies) {
    items.push({
      ...whole,
      kind: 'copy',
      name: copy.directory,
      bytes: copy.bytes,
      at: parseSandboxStamp(copy.name),
      note: 'the copy a run worked on, kept because its work was not brought back or its run did not end',
      repository: copy.name.split('-')[0] ?? null,
      complete: copy.complete,
    });
  }
  if (input.logs.bytes > 0) {
    items.push({
      ...whole,
      kind: 'logs',
      name: sandboxLogDirectory(),
      bytes: input.logs.bytes,
      at: null,
      note: 'what runs printed: the newest twenty to a repository',
      complete: input.logs.complete,
    });
  }
  return items;
}

export function sandboxUsageTotal(items: readonly SandboxUsageItem[]): number {
  return items.reduce((sum, item) => sum + (item.bytes ?? 0), 0);
}

export interface ClearOptions {
  readonly olderThanHours: number;
  readonly copies: boolean;
  readonly buildCache: boolean;
  readonly stateOf: string | null;
  readonly now: string;
  /** The records on which a run still waits for a person, by volume name, with the run. Kept unless `kept` says otherwise. */
  readonly waiting?: ReadonlyMap<string, string> | undefined;
  readonly kept?: boolean | undefined;
}

export type ClearAction =
  {readonly docker: readonly string[]} | {readonly directory: string};

export interface ClearStep {
  readonly what: string;
  readonly bytes: number | null;
  readonly action: ClearAction;
}

export interface ClearPlan {
  readonly steps: readonly ClearStep[];
  readonly kept: readonly string[];
}

function tagOf(name: string): string | null {
  for (const prefix of [
    SANDBOX_RUN_PREFIX,
    SANDBOX_PROXY_PREFIX,
    SANDBOX_EGRESS_PREFIX,
  ]) {
    if (name.startsWith(prefix)) return name.slice(prefix.length);
  }
  return null;
}

/** The closed network a run or its proxy is on, by the stamp their names share. */
export function sandboxNetworkOf(container: string): string | null {
  if (container.startsWith(SANDBOX_EGRESS_PREFIX)) return null;
  const tag = tagOf(container);
  return tag === null ? null : `${SANDBOX_EGRESS_PREFIX}${tag}`;
}

export function sandboxClearPlan(
  items: readonly SandboxUsageItem[],
  docker: DockerUsage,
  options: ClearOptions
): ClearPlan {
  const hours = options.olderThanHours;
  if (
    !Number.isInteger(hours) ||
    hours < MIN_CLEAR_HOURS ||
    hours > MAX_CLEAR_HOURS
  ) {
    throw new LilCaddieError(
      `--older-than takes a whole number of hours from ${MIN_CLEAR_HOURS} to ${MAX_CLEAR_HOURS}.`,
      {
        code: 'E_INVALID_INPUT',
        hint: `Leave it out for ${DEFAULT_CLEAR_HOURS} hours.`,
      }
    );
  }
  const cutoff = Date.parse(options.now) - hours * HOUR_MS;
  const old = (at: string | null): boolean =>
    at !== null && Date.parse(at) < cutoff;
  const age = `older than ${hours} hour(s)`;
  const steps: ClearStep[] = [];
  const kept: string[] = [];
  const going = new Set<string>();

  for (const item of items) {
    if (item.kind !== 'run' && item.kind !== 'proxy') continue;
    if (!old(item.at)) {
      kept.push(`${item.name}: ${item.note}, not ${age}.`);
      continue;
    }
    going.add(item.name);
    steps.push({
      what: `${item.name}: ${item.note}, started ${item.at ?? ''}${item.inUse ? '. It is still running, and what it is doing ends' : ''}`,
      bytes: item.bytes,
      action: {docker: ['rm', '--force', item.name]},
    });
  }
  const staying = items.filter(
    item =>
      (item.kind === 'run' || item.kind === 'proxy') && !going.has(item.name)
  );
  for (const item of items) {
    if (item.kind !== 'network') continue;
    const tag = tagOf(item.name);
    if (staying.some(container => tagOf(container.name) === tag)) {
      kept.push(`${item.name}: a run that stays is on it.`);
    } else if (!old(item.at)) {
      kept.push(`${item.name}: ${item.note}, not ${age}.`);
    } else {
      steps.push({
        what: `${item.name}: ${item.note}, with no run left on it`,
        bytes: item.bytes,
        action: {docker: ['network', 'rm', item.name]},
      });
    }
  }
  for (const item of items) {
    if (item.kind !== 'copy') continue;
    const held = staying.some(
      container =>
        container.kind === 'run' && container.repository === item.repository
    );
    if (!options.copies) {
      kept.push(
        `${item.name} (${shownBytes(item.bytes)}): it may hold work that was not brought back. --copies removes copies ${age}.`
      );
    } else if (held) {
      kept.push(`${item.name}: a run of that repository stays.`);
    } else if (!old(item.at)) {
      kept.push(`${item.name}: not ${age}.`);
    } else {
      steps.push({
        what: `${item.name}: ${item.note}. Work in it that was not brought back is lost`,
        bytes: item.bytes,
        action: {directory: item.name},
      });
    }
  }
  for (const item of items) {
    if (item.kind !== 'run-record') continue;
    const waits = options.waiting?.get(item.name);
    if (item.inUse) {
      kept.push(`${item.name}: a container is using it.`);
    } else if (waits !== undefined && options.kept !== true) {
      kept.push(
        `${item.name}: run ${waits} waits there for a person (lilcaddie status --kept ${waits}, in its repository). --kept removes such records too, once ${age}.`
      );
    } else if (!old(item.at)) {
      kept.push(`${item.name}: ${item.note}, not ${age}.`);
    } else {
      steps.push({
        what: `${item.name}: ${item.note}. What that run recorded is gone for good, but for its bundle if one was kept`,
        bytes: item.bytes,
        action: {docker: ['volume', 'rm', item.name]},
      });
    }
  }
  const cache = items.find(item => item.kind === 'build-cache');
  if (cache !== undefined) {
    const idle = docker.buildCache.filter(
      entry =>
        text(entry['InUse']) !== 'true' &&
        old(parseDockerTime(entry['LastUsedAt']))
    );
    if (!options.buildCache) {
      kept.push(
        `Docker’s build cache (${shownBytes(cache.bytes)}): it belongs to every image built on this machine. --build-cache removes what was last used more than ${hours} hour(s) ago.`
      );
    } else if (idle.length === 0) {
      kept.push(`Docker’s build cache: nothing in it was last used ${age}.`);
    } else {
      steps.push({
        what: `Docker’s build cache: ${idle.length} record(s) last used ${age}, of every image built on this machine. The next build of an image is slower`,
        bytes: idle.reduce(
          (sum, entry) => sum + (parseDockerSize(entry['Size']) ?? 0),
          0
        ),
        action: {
          docker: [
            'builder',
            'prune',
            '--force',
            '--filter',
            `until=${hours}h`,
          ],
        },
      });
    }
  }
  if (options.stateOf !== null) {
    const name = sandboxStateVolume(options.stateOf);
    const volume = items.find(
      item => item.kind === 'record' && item.name === name
    );
    if (volume === undefined) {
      kept.push(
        `${options.stateOf} has no record in the sandbox (no volume ${name}).`
      );
    } else if (volume.inUse) {
      kept.push(
        `${name}: a container is using it. Run \`lilcaddie sandbox stop\` in ${options.stateOf}, and let its runs end, first.`
      );
    } else {
      steps.push({
        what: `${name}: the record of ${options.stateOf} that is kept in the sandbox. Its runs, evidence and memory are gone for good`,
        bytes: volume.bytes,
        action: {docker: ['volume', 'rm', name]},
      });
    }
  }
  for (const item of items) {
    if (item.kind === 'login') {
      kept.push(`${item.name}: ${item.note}. Never removed by this command.`);
    } else if (item.kind === 'record' && options.stateOf === null) {
      kept.push(
        `${item.name}: ${item.note}. Removed only when named: --state-of <repository>.`
      );
    } else if (item.kind === 'image' || item.kind === 'helper') {
      kept.push(`${item.name}: ${item.note}. Never removed by this command.`);
    }
  }
  return {steps, kept};
}

export interface ClearOutcome {
  readonly step: ClearStep;
  readonly problem: string | null;
}

export async function runClearPlan(
  plan: ClearPlan,
  docker: (
    args: readonly string[]
  ) => Promise<{readonly code: number; readonly err: string}>
): Promise<ClearOutcome[]> {
  const copies = sandboxCopiesDirectory();
  const outcomes: ClearOutcome[] = [];
  for (const step of plan.steps) {
    let problem: string | null = null;
    try {
      if ('docker' in step.action) {
        const ended = await docker(step.action.docker);
        if (ended.code !== 0) {
          problem = ended.err.trim() || `Docker exited ${ended.code}.`;
        }
      } else if (
        path.dirname(path.resolve(step.action.directory)) !==
        path.resolve(copies)
      ) {
        problem = 'It is not a folder directly under the copies folder.';
      } else {
        fs.rmSync(step.action.directory, {recursive: true, force: true});
      }
    } catch (error) {
      problem = errorChain(error);
    }
    outcomes.push({step, problem});
  }
  return outcomes;
}
