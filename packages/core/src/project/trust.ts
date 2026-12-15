import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LilCaddieError,
  PROJECT_DIR,
  canonicalJson,
  errorChain,
  errorCode,
  hashTextFile,
  nowIso,
  sha256,
  stripBom,
  userDirectory,
  walkFiles,
  writeFileWhole,
} from '@lilcaddie/shared';

import {ORIGINS_FILE} from '../engine/origin.js';
import {listGitWorktrees} from '../orchestrator/worktree.js';

const TRUST_FILE = 'trusted.json';
const LOCK_SUFFIX = '.lock';
const LOCK_TRIES = 20;
const LOCK_WAIT_MS = 50;

const TRUSTED_FOLDERS = [
  'loops/',
  'gates/',
  'artifacts/',
  'skills/',
  'commands/',
  'gate-tests/',
] as const;
const TRUSTED_FILES: readonly string[] = [
  'config.json',
  'orchestrator.json',
  'approvers.json',
  ORIGINS_FILE,
];

export const DEFINITION_PATHS: readonly string[] = [
  ...TRUSTED_FOLDERS.map(folder => `${PROJECT_DIR}/${folder.slice(0, -1)}`),
  ...TRUSTED_FILES.map(file => `${PROJECT_DIR}/${file}`),
];

const trustSchema = z.strictObject({
  repositories: z
    .record(z.string(), z.strictObject({digest: z.string(), at: z.string()}))
    .default({}),
});
type Trusted = Readonly<z.infer<typeof trustSchema>['repositories']>;

type TrustRead =
  | {readonly ok: true; readonly repositories: Trusted}
  | {readonly ok: false; readonly cause: unknown};

function rootKey(root: string): string {
  const resolved = path.resolve(root);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export interface Definitions {
  readonly digest: string;
  readonly files: readonly string[];
}

export function readDefinitions(root: string): Definitions {
  const directory = path.join(root, PROJECT_DIR);
  const hashes: Record<string, string> = {};
  for (const file of walkFiles(directory)) {
    const counted =
      TRUSTED_FILES.includes(file) ||
      TRUSTED_FOLDERS.some(folder => file.startsWith(folder));
    if (!counted) continue;
    hashes[`${PROJECT_DIR}/${file}`] =
      hashTextFile(path.join(directory, file)) ?? 'unreadable';
  }
  return {
    digest: sha256(canonicalJson(hashes)),
    files: Object.keys(hashes).sort(),
  };
}

function trustPath(): string {
  return path.join(userDirectory(), TRUST_FILE);
}

function readTrustFile(): TrustRead {
  let raw: string;
  try {
    raw = fs.readFileSync(trustPath(), 'utf8');
  } catch (error) {
    return errorCode(error) === 'ENOENT'
      ? {ok: true, repositories: {}}
      : {ok: false, cause: error};
  }
  try {
    const parsed = trustSchema.safeParse(JSON.parse(stripBom(raw)) as unknown);
    return parsed.success
      ? {ok: true, repositories: parsed.data.repositories}
      : {ok: false, cause: parsed.error};
  } catch (error) {
    return {ok: false, cause: error};
  }
}

function readTrust(): Trusted {
  const read = readTrustFile();
  // A record that cannot be read agrees to nothing.
  return read.ok ? read.repositories : {};
}

function withTrustLock<T>(work: () => T): T {
  const file = trustPath();
  const lock = `${file}${LOCK_SUFFIX}`;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  let held = false;
  for (let attempt = 0; attempt < LOCK_TRIES && !held; attempt++) {
    if (attempt > 0) Atomics.wait(pause, 0, 0, LOCK_WAIT_MS);
    try {
      fs.mkdirSync(path.dirname(file), {recursive: true});
      fs.writeFileSync(lock, '', {flag: 'wx'});
      held = true;
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') {
        throw new LilCaddieError(
          `Could not write beside ${file}: ${errorChain(error)}`,
          {
            code: 'E_STORE',
            hint: 'Check that the folder can be written to, and run the command again.',
            cause: error,
          }
        );
      }
      // Held by another lilcaddie: the next try waits for it.
    }
  }
  if (!held) {
    throw new LilCaddieError(
      `Another lilcaddie is changing ${file}, so it was left as it is.`,
      {
        code: 'E_CONCURRENT',
        hint: `Run the command again. If no other lilcaddie is running, delete ${lock} first.`,
      }
    );
  }
  try {
    return work();
  } finally {
    fs.rmSync(lock, {force: true});
  }
}

function changeTrust(change: (trusted: Trusted) => Trusted): void {
  withTrustLock(() => {
    const file = trustPath();
    const read = readTrustFile();
    if (!read.ok) {
      throw new LilCaddieError(
        `${file} cannot be read as the record of what you have agreed to run, so it was left as it is and nothing was changed.`,
        {
          code: 'E_STORE',
          hint: 'Mend the file, or delete it and run `lilcaddie trust` again in each repository it named.',
          cause: read.cause,
        }
      );
    }
    const repositories = change(read.repositories);
    try {
      writeFileWhole(file, `${JSON.stringify({repositories}, null, 2)}\n`);
    } catch (error) {
      throw new LilCaddieError(
        `Could not write ${file}: ${errorChain(error)}`,
        {
          code: 'E_STORE',
          hint: 'Check that the folder can be written to, and run the command again.',
          cause: error,
        }
      );
    }
  });
}

const MAX_VOUCHERS = 20;

function vouchedFor(root: string, digest: string, trusted: Trusted): boolean {
  // git names a folder by its real path; a short Windows name or a link is the same folder.
  const real = (where: string): string => {
    try {
      return rootKey(fs.realpathSync.native(where));
    } catch {
      // Not there: compared as written.
      return rootKey(where);
    }
  };
  const wanted = real(root);
  return Object.entries(trusted)
    .filter(([, agreed]) => agreed.digest === digest)
    .slice(0, MAX_VOUCHERS)
    .some(([voucher]) =>
      (listGitWorktrees(voucher) ?? []).some(
        worktree => real(worktree.path) === wanted
      )
    );
}

export function trustProblem(root: string): string | null {
  const definitions = readDefinitions(root);
  if (definitions.files.length === 0) return null;
  const key = rootKey(root);
  const trusted = readTrust();
  const agreed = Object.hasOwn(trusted, key) ? trusted[key] : undefined;
  if (agreed === undefined && vouchedFor(root, definitions.digest, trusted)) {
    return null;
  }
  if (agreed === undefined) {
    return `Nobody has yet agreed, on this machine, to run what ${root} defines under ${PROJECT_DIR}/ (${definitions.files.length} file(s): its loops name commands, and its gates are code).`;
  }
  if (agreed.digest !== definitions.digest) {
    return `What ${root} defines under ${PROJECT_DIR}/ has changed since a person agreed to run it (on ${agreed.at}).`;
  }
  return null;
}

export function recordTrust(root: string): Definitions {
  const definitions = readDefinitions(root);
  changeTrust(trusted => ({
    ...trusted,
    [rootKey(root)]: {digest: definitions.digest, at: nowIso()},
  }));
  return definitions;
}

export function forgetTrust(root: string): boolean {
  const key = rootKey(root);
  if (!Object.hasOwn(readTrust(), key)) return false;
  changeTrust(trusted =>
    Object.fromEntries(
      Object.entries(trusted).filter(([repository]) => repository !== key)
    )
  );
  return true;
}
