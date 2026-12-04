import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  PROJECT_DIR,
  canonicalJson,
  hashTextFile,
  nowIso,
  sha256,
  stripBom,
  userDirectory,
  walkFiles,
} from '@lilcaddie/shared';

import {listGitWorktrees} from '../orchestrator/worktree.js';

const TRUST_FILE = 'trusted.json';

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

function readTrust(): Record<string, {digest: string; at: string}> {
  let raw: string;
  try {
    raw = fs.readFileSync(trustPath(), 'utf8');
  } catch {
    return {};
  }
  try {
    const parsed = trustSchema.safeParse(JSON.parse(stripBom(raw)) as unknown);
    return parsed.success ? parsed.data.repositories : {};
  } catch {
    return {};
  }
}

function writeTrust(
  repositories: Readonly<Record<string, {digest: string; at: string}>>
): void {
  const file = trustPath();
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, `${JSON.stringify({repositories}, null, 2)}\n`);
}

const MAX_VOUCHERS = 20;

function vouchedFor(
  root: string,
  digest: string,
  trusted: Readonly<Record<string, {digest: string; at: string}>>
): boolean {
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
  writeTrust({
    ...readTrust(),
    [rootKey(root)]: {digest: definitions.digest, at: nowIso()},
  });
  return definitions;
}

export function forgetTrust(root: string): boolean {
  const key = rootKey(root);
  const trusted = readTrust();
  if (!Object.hasOwn(trusted, key)) return false;
  writeTrust(
    Object.fromEntries(
      Object.entries(trusted).filter(([repository]) => repository !== key)
    )
  );
  return true;
}
