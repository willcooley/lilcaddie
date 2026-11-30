/**
 * Whether a person has agreed to what a repository's `.looprig` would have
 * this machine run.
 *
 * A loop file names shell commands, and a custom gate is code. They arrive
 * with a clone, and an agent that can write the repository can write them.
 * Before looprig runs any of it for a command, a tool call or a hook, a
 * person says once, at a terminal, that this exact set of definitions is
 * theirs to run (`looprig trust`). What they agreed to is a hash of the
 * files, kept in their own looprig directory, outside every repository: a
 * change to any of the files is a different set, and is asked about again.
 *
 * FAILURE DIRECTION: CLOSED. A record that cannot be read is no agreement.
 */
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
} from '@looprig/shared';

/** The file, in the person's own looprig directory, that says what they trust. */
const TRUST_FILE = 'trusted.json';

/**
 * What of `.looprig` decides what is run, written or told to an agent: the
 * loops (their commands), the custom gates (code), the artifact templates
 * (where looprig writes), the routes (their commands), the policy and
 * invariants, who may approve, and the skills and commands that `looprig
 * sync` copies into each harness, where they become what every session is
 * told and may run. The state directory is the record, and is not among
 * them.
 */
const TRUSTED_FOLDERS = [
  'loops/',
  'gates/',
  'artifacts/',
  'skills/',
  'commands/',
] as const;
const TRUSTED_FILES: readonly string[] = [
  'config.json',
  'orchestrator.json',
  'approvers.json',
];

const trustSchema = z.strictObject({
  repositories: z
    .record(z.string(), z.strictObject({digest: z.string(), at: z.string()}))
    .default({}),
});

/** One spelling for a repository root, whatever case or slashes it came in. */
function rootKey(root: string): string {
  const resolved = path.resolve(root);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** What a repository's definitions are, as their names and one hash. */
export interface Definitions {
  /** Changes when any file that decides what is run changes. */
  readonly digest: string;
  /** Those files, relative to the repository root, sorted. */
  readonly files: readonly string[];
}

/**
 * The definitions of the repository at `root` that decide what looprig
 * runs, as they are on disk now. Line endings do not count: git checks the
 * same file out with either.
 */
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

/** What this person has agreed to, by repository; nothing when unreadable. */
function readTrust(): Record<string, {digest: string; at: string}> {
  let raw: string;
  try {
    raw = fs.readFileSync(trustPath(), 'utf8');
  } catch {
    // No file: nothing has been agreed to.
    return {};
  }
  try {
    const parsed = trustSchema.safeParse(JSON.parse(stripBom(raw)) as unknown);
    return parsed.success ? parsed.data.repositories : {};
  } catch {
    // Not JSON. See FAILURE DIRECTION.
    return {};
  }
}

/**
 * Says why the definitions of the repository at `root` may not be run, or
 * null when a person has agreed to exactly these. A repository that defines
 * nothing has nothing to agree to.
 */
export function trustProblem(root: string): string | null {
  const definitions = readDefinitions(root);
  if (definitions.files.length === 0) return null;
  const key = rootKey(root);
  const trusted = readTrust();
  const agreed = Object.hasOwn(trusted, key) ? trusted[key] : undefined;
  if (agreed === undefined) {
    return `Nobody has yet agreed, on this machine, to run what ${root} defines under ${PROJECT_DIR}/ (${definitions.files.length} file(s): its loops name commands, and its gates are code).`;
  }
  if (agreed.digest !== definitions.digest) {
    return `What ${root} defines under ${PROJECT_DIR}/ has changed since a person agreed to run it (on ${agreed.at}).`;
  }
  return null;
}

/**
 * Records that a person agrees to run the definitions of the repository at
 * `root` as they are now. The caller has made sure a person is asking.
 *
 * @returns What was agreed to.
 */
export function recordTrust(root: string): Definitions {
  const definitions = readDefinitions(root);
  const repositories = {
    ...readTrust(),
    [rootKey(root)]: {digest: definitions.digest, at: nowIso()},
  };
  const file = trustPath();
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, `${JSON.stringify({repositories}, null, 2)}\n`);
  return definitions;
}
