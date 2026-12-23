import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  LilCaddieError,
  PROJECT_DIR,
  SANDBOX_AGREEMENT_FILE_NAME,
  canonicalJson,
  errorChain,
  errorCode,
  hashTextFile,
  nowIso,
  pathKey,
  sandboxAgreementFolder,
  sha256,
  stripBom,
  userDirectory,
  walkFiles,
  whyUnread,
  writeFileWhole,
} from '@lilcaddie/shared';

import {ORIGINS_FILE} from '../engine/origin.js';
import {CLUBHOUSE_FILE} from '../forward/setting.js';
import {gitHere, listGitWorktrees} from '../orchestrator/worktree.js';

const TRUST_FILE = 'trusted.json';
const AGREEMENTS_DIR = 'agreements';
/** As much of a digest of a repository's path as keeps the folder of its agreement apart from any other's. */
const AGREEMENT_FOLDER_CHARS = 16;
/** The most agreements to what a repository's checkouts define that its sandbox containers are given. */
const MAX_REPOSITORY_AGREEMENTS = 20;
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
  CLUBHOUSE_FILE,
];

export const DEFINITION_PATHS: readonly string[] = [
  ...TRUSTED_FOLDERS.map(folder => `${PROJECT_DIR}/${folder.slice(0, -1)}`),
  ...TRUSTED_FILES.map(file => `${PROJECT_DIR}/${file}`),
];

const agreementSchema = z.strictObject({digest: z.string(), at: z.string()});
/** A person's agreement to what a repository defines, as the record of what they agreed to holds it. */
type Agreement = Readonly<z.infer<typeof agreementSchema>>;

/**
 * What the host gives the sandbox containers of a repository: the newest agreement to what one of its checkouts
 * defines, and the others, each to something else that one of them defines.
 */
const repositoryAgreementSchema = z.strictObject({
  ...agreementSchema.shape,
  others: z
    .array(agreementSchema)
    .max(MAX_REPOSITORY_AGREEMENTS - 1)
    .default([]),
});

const trustSchema = z.strictObject({
  repositories: z.record(z.string(), agreementSchema).default({}),
});
type Trusted = Readonly<z.infer<typeof trustSchema>['repositories']>;

type FileRead<T> =
  | {readonly ok: true; readonly value: T | null}
  | {readonly ok: false; readonly cause: unknown};

function rootKey(root: string): string {
  const resolved = path.resolve(root);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * A repository by its common git directory, which every checkout of it shares, a bare repository's included, and
 * every checkout of it; each by `pathKey`, as git names a folder by its real path.
 */
interface Repository {
  readonly key: string;
  readonly checkouts: ReadonlySet<string>;
}

/** The repository `root` is a checkout of, as git lists its worktrees; `root` alone where git lists it in none. */
function repositoryOf(root: string): Repository {
  const own = pathKey(root);
  const checkouts = new Set(
    (listGitWorktrees(root) ?? []).map(worktree => pathKey(worktree.path))
  );
  const common = checkouts.has(own)
    ? gitHere(root, ['rev-parse', '--git-common-dir'])?.trim()
    : undefined;
  return common === undefined || common === ''
    ? {key: own, checkouts: new Set([own])}
    : {key: pathKey(path.resolve(root, common)), checkouts};
}

export interface Definitions {
  readonly digest: string;
  readonly files: readonly string[];
  /** The definitions that are symbolic links, which are not in the digest: nothing is agreed to while there is one. */
  readonly links: readonly string[];
}

function isDefinition(file: string): boolean {
  // The trailing slash counts a definition folder that is itself a link.
  return (
    TRUSTED_FILES.includes(file) ||
    TRUSTED_FOLDERS.some(folder => `${file}/`.startsWith(folder))
  );
}

export function readDefinitions(root: string): Definitions {
  const directory = path.join(root, PROJECT_DIR);
  const hashes: Record<string, string> = {};
  const links: string[] = [];
  for (const file of walkFiles(directory, {links: true})) {
    if (!isDefinition(file)) continue;
    const absolute = path.join(directory, file);
    const named = `${PROJECT_DIR}/${file}`;
    if (fs.lstatSync(absolute, {throwIfNoEntry: false})?.isSymbolicLink()) {
      links.push(named);
    } else {
      hashes[named] = hashTextFile(absolute) ?? 'unreadable';
    }
  }
  return {
    digest: sha256(canonicalJson(hashes)),
    files: Object.keys(hashes).sort(),
    links,
  };
}

/** Why nothing `root` defines can be agreed to while some of it is a link, or null where none is. */
function linkProblem(root: string, links: readonly string[]): string | null {
  if (links.length === 0) return null;
  const are = links.length === 1 ? 'is a symbolic link' : 'are symbolic links';
  return `${links.join(', ')} in ${root} ${are}: what a link leads to can change with nobody agreeing to it, so nothing ${root} defines is agreed to or run while there is one. Put what it leads to in its place.`;
}

function trustPath(): string {
  return path.join(userDirectory(), TRUST_FILE);
}

/** Null where there is no such file. */
function readFileAs<T>(file: string, schema: z.ZodType<T>): FileRead<T> {
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    return errorCode(error) === 'ENOENT'
      ? {ok: true, value: null}
      : {ok: false, cause: error};
  }
  try {
    const parsed = schema.safeParse(JSON.parse(stripBom(raw)) as unknown);
    return parsed.success
      ? {ok: true, value: parsed.data}
      : {ok: false, cause: parsed.error};
  } catch (error) {
    return {ok: false, cause: error};
  }
}

function readTrustFile(): FileRead<Trusted> {
  const read = readFileAs(trustPath(), trustSchema);
  return read.ok ? {ok: true, value: read.value?.repositories ?? {}} : read;
}

function readTrust(): Trusted {
  const read = readTrustFile();
  // A record that cannot be read agrees to nothing.
  return read.ok ? (read.value ?? {}) : {};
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

/** The folder of the agreements to the repository `key` names, made where it is not there yet. */
function agreementFolderOf(key: string): string {
  const folder = path.join(
    userDirectory(),
    AGREEMENTS_DIR,
    sha256(key).slice(0, AGREEMENT_FOLDER_CHARS)
  );
  try {
    fs.mkdirSync(folder, {recursive: true, mode: 0o700});
  } catch (error) {
    throw new LilCaddieError(
      `The folder ${folder} for the agreement to a repository's files could not be made: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Check that the folder can be written to, and run the command again.',
        cause: error,
      }
    );
  }
  return folder;
}

/**
 * The agreements the host gives the sandbox containers of every checkout of a repository: those the record holds for
 * its checkouts, the newest first and one to each thing agreed to. Checkouts may be agreed to as each defines things,
 * so each container takes the one its own definitions match, and holds its run's record where none does.
 */
function repositoryAgreements(
  repository: Repository,
  trusted: Trusted
): Agreement[] {
  const agreed = Object.entries(trusted)
    .filter(([key]) => repository.checkouts.has(pathKey(key)))
    .map(([, agreement]) => agreement)
    .sort((one, other) =>
      one.at === other.at ? 0 : one.at > other.at ? -1 : 1
    );
  return agreed
    .filter(
      (agreement, index) =>
        agreed.findIndex(({digest}) => digest === agreement.digest) === index
    )
    .slice(0, MAX_REPOSITORY_AGREEMENTS);
}

/**
 * Keeps the agreements, or takes them away where there are none, in the folder the host's sandbox containers of the
 * repository are given, and gives the folder. The folder itself stays: a container that is running has it mounted.
 */
function giveAgreements(
  repository: Repository,
  agreements: readonly Agreement[]
): string {
  const folder = agreementFolderOf(repository.key);
  const file = path.join(folder, SANDBOX_AGREEMENT_FILE_NAME);
  const [newest, ...others] = agreements;
  try {
    if (newest === undefined) {
      fs.rmSync(file, {force: true});
    } else {
      const given: z.input<typeof repositoryAgreementSchema> = {
        ...newest,
        others,
      };
      writeFileWhole(file, JSON.stringify(given));
    }
  } catch (error) {
    throw new LilCaddieError(
      `The agreement could not be kept at ${file} for the sandbox: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Check that the folder can be written to, and run the command again.',
        cause: error,
      }
    );
  }
  return folder;
}

/** Sets the agreement to `root`, or takes it away, in the record and in the folder its sandbox containers read. */
function setAgreement(root: string, agreement: Agreement | undefined): void {
  const key = rootKey(root);
  const repository = repositoryOf(root);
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
    const before = read.value ?? {};
    const repositories =
      agreement === undefined
        ? Object.fromEntries(
            Object.entries(before).filter(([repository]) => repository !== key)
          )
        : {...before, [key]: agreement};
    giveAgreements(repository, repositoryAgreements(repository, repositories));
    try {
      writeFileWhole(file, `${JSON.stringify({repositories}, null, 2)}\n`);
    } catch (error) {
      // The containers' copy goes back to what the record still says.
      giveAgreements(repository, repositoryAgreements(repository, before));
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

/** The repository in the record that `root` is a worktree of, agreed to as `root` defines things now. */
function voucherFor(
  root: string,
  digest: string,
  trusted: Trusted
): string | undefined {
  const wanted = pathKey(root);
  return Object.entries(trusted)
    .filter(([, agreed]) => agreed.digest === digest)
    .slice(0, MAX_VOUCHERS)
    .find(([voucher]) =>
      (listGitWorktrees(voucher) ?? []).some(
        worktree => pathKey(worktree.path) === wanted
      )
    )?.[0];
}

/** The repository in the record whose agreement stands for `root`: `root` itself, or one it is a worktree of. */
function agreedRepository(
  root: string,
  definitions: Definitions,
  trusted: Trusted
): string | undefined {
  const key = rootKey(root);
  return Object.hasOwn(trusted, key)
    ? key
    : voucherFor(root, definitions.digest, trusted);
}

/** The agreement this machine's record holds for `root`, or one for a worktree of the same repository. */
function agreementTo(
  root: string,
  definitions: Definitions,
  trusted: Trusted
): Agreement | undefined {
  const agreed = agreedRepository(root, definitions, trusted);
  return agreed === undefined ? undefined : trusted[agreed];
}

/** Whether `root` has a Clubhouse setting, which is all a sandbox container reads the agreements for. */
function hasClubhouseSetting(root: string): boolean {
  const setting = `${PROJECT_DIR}/${CLUBHOUSE_FILE}`;
  try {
    return (
      fs.lstatSync(path.join(root, setting), {throwIfNoEntry: false}) !==
      undefined
    );
  } catch (error) {
    throw new LilCaddieError(
      `Whether ${root} has a Clubhouse setting, ${setting}, cannot be told: ${whyUnread(error)}.`,
      {
        code: 'E_STORE',
        hint: `Check that this user may read the folder ${PROJECT_DIR} of the repository, and start it again. Nothing was started.`,
        cause: error,
      }
    );
  }
}

/**
 * The folder the host keeps the agreements to what the checkouts of the repository of `root` define in, for the
 * sandbox containers of any of them to be given, its file first made to agree with the record: removed where the
 * record agrees to nothing, as where it is gone or cannot be read. Null, with nothing made, where the repository has
 * no Clubhouse setting.
 */
export function hostAgreementFolder(root: string): string | null {
  if (!hasClubhouseSetting(root)) return null;
  const repository = repositoryOf(root);
  return withTrustLock(() =>
    giveAgreements(repository, repositoryAgreements(repository, readTrust()))
  );
}

/** What a checkout defines under the project folder, as the reasons it may not run count it. */
const definedFiles = (definitions: Definitions): string =>
  `${definitions.files.length} file(s): its loops name commands, and its gates are code`;

/** Why what `root` defines may not run on the host where no agreement of its own or of its repository is to it. */
const nobodyAgreed = (root: string, definitions: Definitions): string =>
  `Nobody has yet agreed, on this machine, to run what ${root} defines under ${PROJECT_DIR}/ (${definedFiles(definitions)}).`;

/**
 * Why what `root` defines may not run in a sandbox container where no agreement it is given is to it: the
 * agreements do not say which was the checkout's own, so whether nobody agreed or what it defines changed since
 * cannot be told apart.
 */
const noAgreementToNow = (root: string, definitions: Definitions): string =>
  `No agreement on this machine is to what ${root} defines now under ${PROJECT_DIR}/ (${definedFiles(definitions)}): nobody has yet agreed to run it, or it has changed since a person did.`;

/**
 * Why what `root` defines may not run, or null; `agreedTo` is asked only where there is something to agree to, and
 * `unagreed` says why where it finds no agreement.
 */
function agreementProblem(
  root: string,
  definitions: Definitions,
  agreedTo: () => Agreement | undefined,
  unagreed: (root: string, definitions: Definitions) => string
): string | null {
  const linked = linkProblem(root, definitions.links);
  if (linked !== null) return linked;
  if (definitions.files.length === 0) return null;
  const agreed = agreedTo();
  if (agreed === undefined) return unagreed(root, definitions);
  if (agreed.digest !== definitions.digest) {
    return `What ${root} defines under ${PROJECT_DIR}/ has changed since a person agreed to run it (on ${agreed.at}).`;
  }
  return null;
}

export function trustProblem(root: string): string | null {
  const definitions = readDefinitions(root);
  return agreementProblem(
    root,
    definitions,
    () => agreementTo(root, definitions, readTrust()),
    nobodyAgreed
  );
}

/**
 * `trustProblem` inside the sandbox, where the container's own home is the agent's to write: the only agreements
 * that count are the host's, read at each asking from the folder the host gives the container read-only. Of those,
 * the one to what the container's checkout defines now.
 */
export function sandboxTrustProblem(root: string): string | null {
  const definitions = readDefinitions(root);
  return agreementProblem(
    root,
    definitions,
    () => {
      const read = readFileAs(
        path.join(sandboxAgreementFolder(), SANDBOX_AGREEMENT_FILE_NAME),
        repositoryAgreementSchema
      );
      // Agreements that cannot be read agree to nothing.
      if (!read.ok || read.value === null) return undefined;
      const {others, ...newest} = read.value;
      return [newest, ...others].find(
        agreed => agreed.digest === definitions.digest
      );
    },
    noAgreementToNow
  );
}

export function recordTrust(root: string): Definitions {
  const definitions = readDefinitions(root);
  const linked = linkProblem(root, definitions.links);
  if (linked !== null) {
    throw new LilCaddieError(linked, {
      code: 'E_INVALID_INPUT',
      hint: 'Nothing was agreed to. Run `lilcaddie trust` again once no definition is a link.',
    });
  }
  setAgreement(root, {digest: definitions.digest, at: nowIso()});
  return definitions;
}

export function forgetTrust(root: string): boolean {
  if (!Object.hasOwn(readTrust(), rootKey(root))) return false;
  setAgreement(root, undefined);
  return true;
}
