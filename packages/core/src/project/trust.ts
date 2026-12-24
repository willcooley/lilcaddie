import {isUtf8} from 'node:buffer';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  CLUBHOUSE_FILE,
  LilCaddieError,
  ORIGINS_FILE,
  PROJECT_DIR,
  SANDBOX_AGREEMENT_FILE_NAME,
  SKIP_DIRS,
  STATE_DIR,
  canonicalJson,
  errorChain,
  errorCode,
  isDirectory,
  lf,
  nowIso,
  oneLine,
  pathKey,
  sandboxAgreementFolder,
  sha256,
  stripBom,
  userDirectory,
  walkFiles,
  whyUnread,
  writeFileWhole,
} from '@lilcaddie/shared';

import {
  changedFromRef,
  gitHere,
  listGitWorktrees,
  loadedUnlikeRef,
  withoutLetterCase,
} from '../orchestrator/worktree.js';

const TRUST_FILE = 'trusted.json';
const AGREEMENTS_DIR = 'agreements';
/** As much of a digest of a repository's path as keeps the folder of its agreement apart from any other's. */
const AGREEMENT_FOLDER_CHARS = 16;
/** The most agreements to what a repository's checkouts define that its sandbox containers are given. */
const MAX_REPOSITORY_AGREEMENTS = 20;
const LOCK_SUFFIX = '.lock';
const LOCK_TRIES = 20;
const LOCK_WAIT_MS = 50;

/** Begins the key of an agreement to a repository's own commands; no path begins so. */
const COMMANDS_KEY = 'commands:';
/** What such an agreement covers, kept where the other kind keeps its digest. */
const COMMANDS_AGREED = 'lint and typecheck';

/** What a person is to do about anything nobody has agreed to. */
export const TRUST_HINT =
  'A person reads what its loops, its gates and the rule check would run, then runs `lilcaddie trust` in their own terminal.';

const LOADED_FOLDERS = ['loops/', 'gates/', 'artifacts/'] as const;
/** Agreed to with the rest, though no project is made of them. */
const OTHER_FOLDERS = ['skills/', 'commands/', 'gate-tests/'] as const;
const TRUSTED_FILES: readonly string[] = [
  'config.json',
  'orchestrator.json',
  'approvers.json',
  ORIGINS_FILE,
  CLUBHOUSE_FILE,
];

const ALL_FOLDERS = [...LOADED_FOLDERS, ...OTHER_FOLDERS] as const;

/** A folder of definitions without its closing slash, with which a link would be followed. */
const nameOfFolder = (folder: string): string => folder.slice(0, -1);

const FOLDER_PATHS: readonly string[] = ALL_FOLDERS.map(
  folder => `${PROJECT_DIR}/${nameOfFolder(folder)}`
);

/** The folders that hold definitions, the one that holds them all first. */
export const DEFINITION_FOLDERS: readonly string[] = [
  PROJECT_DIR,
  ...FOLDER_PATHS,
];

export const DEFINITION_PATHS: readonly string[] = [
  ...FOLDER_PATHS,
  ...TRUSTED_FILES.map(file => `${PROJECT_DIR}/${file}`),
];

/**
 * Whether a file, by its path from the project's folder, is a definition or
 * stands where a folder of them, or the project (`.`), belongs. Letter case is put aside: on a disk
 * that does so, `Config.json` is what is opened as `config.json`.
 */
export function isDefinitionPath(file: string): boolean {
  const name = withoutLetterCase(file);
  return (
    name === '.' ||
    name === PROJECT_DIR ||
    DEFINITION_PATHS.some(
      defined => name === defined || name.startsWith(`${defined}/`)
    )
  );
}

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
  /** Those that could not be read. While there is one, nobody has agreed to the definitions. */
  readonly unread: readonly string[];
  /** Each folder among them that is not looked into, with why: `<path> is a link`. One here counts as one that could not be read. */
  readonly passedOver: readonly string[];
  /** Those that are symbolic links. While there is one, nobody has agreed to the definitions: what it leads to can change. */
  readonly links: readonly string[];
  /**
   * The text a file had when it was read for the digest, by its path as in `files`: null for one that is not there, a
   * folder, and one that could not be read. Of a file that is no text, what its bytes give as UTF-8.
   */
  text(file: string): string | null;
}

/** Definitions with what each file adds to their digest, by its path, for a comparison file by file. */
export interface HashedDefinitions extends Definitions {
  readonly digests: ReadonlyMap<string, string>;
}

/** What says whether a person agreed to definitions, which a sandbox can name without holding them. */
type ComparedDefinitions = Pick<
  Definitions,
  'digest' | 'files' | 'unread' | 'passedOver' | 'links'
>;

/** What a repository defines, as it was when each of its files was opened, once. */
export interface TakenDefinitions {
  /** What agreements are compared with. The files a project is not made of are read when any of it is first asked for. */
  readonly definitions: HashedDefinitions;
  /** The files a project is made of, by their paths under `.lilcaddie/`. */
  readonly bytes: ReadonlyMap<string, Buffer>;
  /** Why one of those could not be read, by the same paths. */
  readonly failures: ReadonlyMap<string, unknown>;
  /** The folders a project is made from that are links themselves, by the same paths. Nothing in them is in `bytes`. */
  readonly linkedFolders: readonly string[];
  /** The files of settings that are links, by the same paths. None is in `bytes`. */
  readonly linkedFiles: readonly string[];
}

const IS_A_LINK = 'is a link';

/** Lets the refusal of a link be told from any other of its code. */
class LinkRefusal extends LilCaddieError {}

/** The refusal of a definition, or of a folder of them, that is a link. */
export function linkRefused(
  what: string,
  kind: 'file' | 'folder'
): LilCaddieError {
  return new LinkRefusal(`${what} is a link; put the ${kind} itself there.`, {
    code: 'E_INVALID_DEFINITION',
    hint: 'A person agrees to what a definition holds, and a link can come to lead to something else.',
  });
}

/** Whether an error is one that `linkRefused` made. */
export function isLinkRefusal(error: unknown): boolean {
  return error instanceof LinkRefusal;
}

/** Whether a link stands at a path, whatever it leads to. */
export function isLink(absolute: string): boolean {
  try {
    return (
      fs.lstatSync(absolute, {throwIfNoEntry: false})?.isSymbolicLink() === true
    );
  } catch {
    // Not known to be a link, so it is taken like any other, and what keeps it from being read is met there.
    return false;
  }
}

/**
 * The folders of definitions and the files of settings that are links themselves, by their paths under
 * `.lilcaddie/`. What one leads to can be of any size, or never end, so none is walked or read.
 */
function linkedIn(directory: string): ReadonlySet<string> {
  return new Set(
    [...ALL_FOLDERS.map(nameOfFolder), ...TRUSTED_FILES].filter(name =>
      isLink(path.join(directory, name))
    )
  );
}

function filesIn(
  directory: string,
  folders: readonly string[],
  linked: ReadonlySet<string>
): string[] {
  // Each is opened by its name, as it is when it is loaded: a walk from above passes over one that holds a `.git`,
  // and sees one named in other letters as another.
  return folders
    .filter(folder => !linked.has(nameOfFolder(folder)))
    .flatMap(folder =>
      walkFiles(path.join(directory, folder)).map(file => `${folder}${file}`)
    );
}

interface ReadFiles {
  readonly bytes: ReadonlyMap<string, Buffer>;
  readonly failures: ReadonlyMap<string, unknown>;
}

function readEach(directory: string, files: readonly string[]): ReadFiles {
  const bytes = new Map<string, Buffer>();
  const failures = new Map<string, unknown>();
  for (const file of files) {
    try {
      bytes.set(file, fs.readFileSync(path.join(directory, file)));
    } catch (error) {
      failures.set(file, error);
    }
  }
  return {bytes, failures};
}

/** What `walkFiles` passes over in the folders whose files are later opened by name, by its path. */
interface PassedOver {
  /** Why a folder is not looked into. */
  readonly folders: ReadonlyMap<string, string>;
  /** Why a folder could not be listed. */
  readonly failures: ReadonlyMap<string, unknown>;
}

function whyPassedOver(
  absolute: string,
  name: string,
  within: string
): string | null {
  if (SKIP_DIRS.has(name) || within === STATE_DIR) {
    return 'is a folder lilcaddie does not read';
  }
  return fs.existsSync(path.join(absolute, '.git')) ? 'holds a .git' : null;
}

function passedOverIn(
  directory: string,
  folders: readonly string[],
  linked: ReadonlySet<string>
): PassedOver {
  const passed = new Map<string, string>();
  const failures = new Map<string, unknown>();
  /** `within` is the path from the folder the walk starts in, as `walkFiles` has it. */
  const visit = (folder: string, within: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(directory, folder, within), {
        withFileTypes: true,
      });
    } catch (error) {
      const code = errorCode(error);
      const isNoFolder = code === 'ENOENT' || code === 'ENOTDIR';
      if (within !== '' || !isNoFolder) {
        failures.set(path.posix.join(folder, within), error);
      }
      return;
    }
    for (const entry of entries) {
      const inner = path.posix.join(within, entry.name);
      const absolute = path.join(directory, folder, inner);
      if (entry.isSymbolicLink()) {
        if (isDirectory(absolute)) passed.set(`${folder}${inner}`, IS_A_LINK);
      } else if (entry.isDirectory()) {
        const why = whyPassedOver(absolute, entry.name, inner);
        if (why === null) visit(folder, inner);
        else passed.set(`${folder}${inner}`, why);
      }
    }
  };
  for (const folder of folders) {
    const name = nameOfFolder(folder);
    if (linked.has(name)) passed.set(name, IS_A_LINK);
    else visit(folder, '');
  }
  return {folders: passed, failures};
}

const NOTHING_PASSED_OVER: PassedOver = {
  folders: new Map(),
  failures: new Map(),
};

/** The links among the files and folders of `folder`, which `walkFiles` lists only when asked to. */
function linksUnder(folder: string, maxDepth?: number): string[] {
  const files = new Set(walkFiles(folder, {maxDepth}));
  return walkFiles(folder, {links: true, maxDepth}).filter(
    file => !files.has(file)
  );
}

/** The definitions that are links, by their paths under `.lilcaddie/`: a folder of them that is one alone, whatever links it leads to. */
function linksAmong(directory: string, linked: ReadonlySet<string>): string[] {
  return [
    ...linked,
    // On a disk that puts letter case aside, one of those above can stand here under a name in other letters.
    ...linksUnder(directory, 0).filter(
      file =>
        isDefinitionPath(`${PROJECT_DIR}/${file}`) &&
        !linked.has(withoutLetterCase(file))
    ),
    ...ALL_FOLDERS.filter(folder => !linked.has(nameOfFolder(folder))).flatMap(
      folder =>
        linksUnder(path.join(directory, folder)).map(file => `${folder}${file}`)
    ),
  ];
}

/** What a file adds to the digest: of a text its lines, however they end; of anything else its bytes. */
function digestOfContent(content: Buffer): string {
  return sha256(isUtf8(content) ? lf(content.toString('utf8')) : content);
}

function definitionsOf(
  read: readonly ReadFiles[],
  passed = NOTHING_PASSED_OVER,
  links: readonly string[] = []
): HashedDefinitions {
  const named = (file: string): string => `${PROJECT_DIR}/${file}`;
  const contents = new Map<string, Buffer>();
  const hashes: Record<string, string> = {};
  const unread: string[] = [];
  for (const {bytes} of read) {
    for (const [file, content] of bytes) {
      contents.set(named(file), content);
      hashes[named(file)] = digestOfContent(content);
    }
  }
  for (const {failures} of [...read, passed]) {
    for (const file of failures.keys()) {
      hashes[named(file)] = 'unreadable';
      unread.push(named(file));
    }
  }
  for (const [folder, why] of passed.folders) hashes[named(folder)] = why;
  for (const link of links.map(named)) {
    if (DEFINITION_PATHS.includes(link)) hashes[link] = IS_A_LINK;
  }
  return {
    digest: sha256(canonicalJson(hashes)),
    files: Object.keys(hashes).sort(),
    unread: unread.sort(),
    passedOver: [...passed.folders]
      .map(([folder, why]) => `${named(folder)} ${why}`)
      .sort(),
    links: links.map(named).sort(),
    digests: new Map(Object.entries(hashes)),
    text: file => contents.get(file)?.toString('utf8') ?? null,
  };
}

/** What a repository that defines nothing defines. */
export const NOTHING_DEFINED = definitionsOf([]);

export function takeDefinitions(root: string): TakenDefinitions {
  const directory = path.join(root, PROJECT_DIR);
  const linked = linkedIn(directory);
  const loaded = readEach(directory, [
    ...filesIn(directory, LOADED_FOLDERS, linked),
    ...TRUSTED_FILES.filter(
      file => !linked.has(file) && fs.existsSync(path.join(directory, file))
    ),
  ]);
  let read: HashedDefinitions | undefined;
  const whole = (): HashedDefinitions => {
    read ??= definitionsOf(
      [loaded, readEach(directory, filesIn(directory, OTHER_FOLDERS, linked))],
      passedOverIn(directory, OTHER_FOLDERS, linked),
      linksAmong(directory, linked)
    );
    return read;
  };
  return {
    ...loaded,
    linkedFolders: LOADED_FOLDERS.map(nameOfFolder).filter(name =>
      linked.has(name)
    ),
    linkedFiles: TRUSTED_FILES.filter(file => linked.has(file)),
    definitions: {
      get digest() {
        return whole().digest;
      },
      get files() {
        return whole().files;
      },
      get unread() {
        return whole().unread;
      },
      get passedOver() {
        return whole().passedOver;
      },
      get links() {
        return whole().links;
      },
      get digests() {
        return whole().digests;
      },
      text: file => whole().text(file),
    },
  };
}

export function readDefinitions(root: string): HashedDefinitions {
  return takeDefinitions(root).definitions;
}

/** A path to a definition that git gives from the top of the repository, from the project's own folder. */
function fromProjectRoot(file: string): string {
  const at = `/${file}`.indexOf(`/${PROJECT_DIR}/`);
  return at === -1 ? file : file.slice(at);
}

/**
 * The definitions that are not those `base` has, by their paths from `root`: each file as it was loaded, compared with
 * the base, and beside them what git finds changed on the disk, a file that was deleted among it. Null where they
 * could not be compared.
 */
export function definitionsUnlikeBase(
  root: string,
  base: string,
  loaded: HashedDefinitions
): string[] | null {
  const unlike = loadedUnlikeRef(root, base, loaded.digests, digestOfContent);
  const changed = changedFromRef(root, base, DEFINITION_PATHS);
  if (unlike === null || changed === null) return null;
  return [...new Set([...unlike, ...changed.map(fromProjectRoot)])].sort();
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
    .filter(
      ([key]) =>
        !key.startsWith(COMMANDS_KEY) && repository.checkouts.has(pathKey(key))
    )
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

/** Changes what a person agreed to about `root`, in the record and in the folder its sandbox containers read. */
function changeTrust(
  root: string,
  change: (trusted: Trusted) => Trusted
): void {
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
    const repositories = change(before);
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

/** Whether the git of a repository a person agreed to names `root` as one of its worktrees. */
function listsAsWorktree(voucher: string, root: string): boolean {
  const wanted = pathKey(root);
  return (listGitWorktrees(voucher) ?? []).some(
    worktree => pathKey(worktree.path) === wanted
  );
}

/**
 * The one of the repositories a person agreed to that has `root` as a
 * worktree. The git of `root` only says which of them to ask: a folder can
 * claim any, so the repository's own list decides.
 */
function voucherFor(
  root: string,
  agreedTo: readonly string[]
): string | undefined {
  // The paths it names are compared as text and never opened: they could lead to another machine.
  const named = new Set(
    (listGitWorktrees(root) ?? []).map(worktree => rootKey(worktree.path))
  );
  if (named.size === 0) return undefined;
  return agreedTo
    .filter(voucher => named.has(voucher) || named.has(pathKey(voucher)))
    .slice(0, MAX_VOUCHERS)
    .find(voucher => listsAsWorktree(voucher, root));
}

/** The repositories whose definitions a person agreed to, where they have this digest. */
function agreedToDefinitions(digest: string, trusted: Trusted): string[] {
  return Object.entries(trusted)
    .filter(
      ([key, agreed]) =>
        !key.startsWith(COMMANDS_KEY) && agreed.digest === digest
    )
    .map(([key]) => key);
}

/** The repositories whose own commands a person agreed to. */
function agreedToCommands(trusted: Trusted): string[] {
  return Object.entries(trusted)
    .filter(
      ([key, agreed]) =>
        key.startsWith(COMMANDS_KEY) && agreed.digest === COMMANDS_AGREED
    )
    .map(([key]) => key.slice(COMMANDS_KEY.length));
}

function agreementOf(key: string, trusted: Trusted): Agreement | undefined {
  return Object.hasOwn(trusted, key) ? trusted[key] : undefined;
}

/** The agreement this machine's record holds to the definitions of `root`, or to the same ones of the repository it is a worktree of. */
function agreementTo(
  root: string,
  digest: string,
  trusted: Trusted
): Agreement | undefined {
  const own = agreementOf(rootKey(root), trusted);
  if (own !== undefined) return own;
  const voucher = voucherFor(root, agreedToDefinitions(digest, trusted));
  return voucher === undefined ? undefined : trusted[voucher];
}

function commandsKey(root: string): string {
  return `${COMMANDS_KEY}${rootKey(root)}`;
}

interface ReadingProblem {
  readonly problem: string;
  readonly hint: string;
}

/** Names what of the definitions could not be read or is not looked into, or null where all of it was read. */
function readingProblem(
  root: string,
  {unread, passedOver}: ComparedDefinitions
): ReadingProblem | null {
  const [file] = unread;
  if (file !== undefined) {
    return {
      problem: `${oneLine(file)} of ${root} cannot be read`,
      hint: 'Make the file readable or delete it, then agree again.',
    };
  }
  const [folder] = passedOver;
  return folder === undefined
    ? null
    : {
        problem: oneLine(folder),
        hint: 'Put an ordinary folder with the files themselves in its place, or take it away, then agree again.',
      };
}

/** Why nothing `root` defines can be agreed to while some of it is a link, or null where none is. */
function linkProblem(root: string, links: readonly string[]): string | null {
  if (links.length === 0) return null;
  const are = links.length === 1 ? 'is a symbolic link' : 'are symbolic links';
  return `${links.join(', ')} in ${root} ${are}: what a link leads to can change with nobody agreeing to it, so nothing ${root} defines is agreed to or run while there is one. Put what it leads to in its place.`;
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
const definedFiles = (definitions: ComparedDefinitions): string =>
  `${definitions.files.length} file(s): its loops name commands, and its gates are code`;

/** Why what `root` defines may not run on the host where no agreement of its own or of its repository is to it. */
const nobodyAgreed = (root: string, definitions: ComparedDefinitions): string =>
  `Nobody has yet agreed, on this machine, to run what ${root} defines under ${PROJECT_DIR}/ (${definedFiles(definitions)}).`;

/**
 * Why what `root` defines may not run in a sandbox container where no agreement it is given is to it: the
 * agreements do not say which was the checkout's own, so whether nobody agreed or what it defines changed since
 * cannot be told apart.
 */
const noAgreementToNow = (
  root: string,
  definitions: ComparedDefinitions
): string =>
  `No agreement on this machine is to what ${root} defines now under ${PROJECT_DIR}/ (${definedFiles(definitions)}): nobody has yet agreed to run it, or it has changed since a person did.`;

/**
 * Why what `root` defines may not run, or null; `agreedTo` is asked only where all of it could be read, and
 * `unagreed` says why where it finds no agreement.
 */
function problemUnlessAgreed(
  root: string,
  definitions: ComparedDefinitions,
  agreedTo: () => Agreement | undefined,
  unagreed: (root: string, definitions: ComparedDefinitions) => string
): string | null {
  const unread = readingProblem(root, definitions);
  if (unread !== null) {
    return `${unread.problem}, so nobody can have agreed to run what ${root} defines under ${PROJECT_DIR}/.`;
  }
  const linked = linkProblem(root, definitions.links);
  if (linked !== null) return linked;
  const agreed = agreedTo();
  if (agreed === undefined) return unagreed(root, definitions);
  if (agreed.digest !== definitions.digest) {
    return `What ${root} defines under ${PROJECT_DIR}/ has changed since a person agreed to run it (on ${agreed.at}).`;
  }
  return null;
}

function definitionsProblem(
  root: string,
  definitions: ComparedDefinitions,
  trusted: Trusted
): string | null {
  return problemUnlessAgreed(
    root,
    definitions,
    () => agreementTo(root, definitions.digest, trusted),
    nobodyAgreed
  );
}

/** Whether there is nothing to agree to; a link counts as something. */
function definesNothing({files, links}: ComparedDefinitions): boolean {
  return files.length === 0 && links.length === 0;
}

function problemWhereDefined(
  root: string,
  definitions: ComparedDefinitions,
  trusted: Trusted
): string | null {
  return definesNothing(definitions)
    ? null
    : definitionsProblem(root, definitions, trusted);
}

/** Why what a repository defines may not be run, or null where it may or nothing is defined. */
export function trustProblem(root: string): string | null {
  return problemWhereDefined(root, readDefinitions(root), readTrust());
}

/**
 * `trustProblem` inside the sandbox, where the container's own home is the agent's to write: the only agreements
 * that count are the host's, read at each asking from the folder the host gives the container read-only. Of those,
 * the one to what the container's checkout defines now.
 */
export function sandboxTrustProblem(root: string): string | null {
  const definitions = readDefinitions(root);
  if (definesNothing(definitions)) return null;
  return problemUnlessAgreed(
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

/** A project as far as an agreement is concerned: where it is, and the definitions it was made from. */
export interface LoadedDefinitions {
  readonly root: string;
  readonly definitions: Definitions;
}

function changedSinceLoaded(root: string): string {
  return `What ${root} defines under ${PROJECT_DIR}/ has changed since it was loaded.`;
}

/**
 * Why definitions with the digest `loaded` may not be used, though they were
 * loaded: a person agreed to others, or `root` no longer holds them.
 */
function loadedDigestProblem(
  root: string,
  loaded: ComparedDefinitions,
  here: ComparedDefinitions
): string | null {
  const trusted = readTrust();
  if (here.digest === loaded.digest) {
    return problemWhereDefined(root, here, trusted);
  }
  return (
    definitionsProblem(root, loaded, trusted) ??
    problemWhereDefined(root, here, trusted) ??
    changedSinceLoaded(root)
  );
}

/** Why what a project was made from may not be run, or null where it may. Where nothing was loaded, what is there now is asked about. */
export function loadedProblem({
  root,
  definitions,
}: LoadedDefinitions): string | null {
  return definitions.files.length === 0
    ? trustProblem(root)
    : loadedDigestProblem(root, definitions, readDefinitions(root));
}

/** Whether a function that runs what a project defines first asks for a person's agreement to it. */
export interface AgreementOptions {
  readonly requireTrust?: boolean | undefined;
}

/** Refuses to run what a project was made from where no person has agreed to it, or where the repository no longer holds it. */
export function assertLoadedAgreed(
  project: LoadedDefinitions,
  hint = TRUST_HINT
): void {
  const problem = loadedProblem(project);
  if (problem === null) return;
  throw new LilCaddieError(`Nothing was run. ${problem}`, {
    code: 'E_UNTRUSTED',
    hint,
  });
}

/** Refuses to go on where `where`, the repository or a copy of its definitions, does not hold what the project was made from. */
export function assertStillAsLoaded(
  {root, definitions}: LoadedDefinitions,
  where = root
): void {
  if (readDefinitions(where).digest === definitions.digest) return;
  throw new LilCaddieError(`Nothing was run. ${changedSinceLoaded(root)}`, {
    code: 'E_UNTRUSTED',
    hint: 'Run the command again: it loads them as they are by then.',
  });
}

/** Why a sandbox may not use the definitions it loaded, which it names by their digest. */
export function sandboxDefinitionsProblem(
  root: string,
  digest: string
): string | null {
  const here = readDefinitions(root);
  return loadedDigestProblem(
    root,
    {digest, files: here.files, unread: [], passedOver: [], links: []},
    here
  );
}

/**
 * Why the project's own commands may not be run. Two agreements are needed:
 * one to the definitions as they are now, where there are any, and one to the
 * commands themselves. The second does not rest on the definitions, so it
 * holds once they are deleted; one recorded before it existed is not there.
 */
export function agreementProblem(root: string): string | null {
  const trusted = readTrust();
  const problem = problemWhereDefined(root, readDefinitions(root), trusted);
  if (problem !== null) return problem;
  const agreed = agreementOf(commandsKey(root), trusted);
  return agreed?.digest === COMMANDS_AGREED ||
    voucherFor(root, agreedToCommands(trusted)) !== undefined
    ? null
    : `Nobody has yet agreed, on this machine, to run the commands of ${root}.`;
}

function isLoopFile(file: string): boolean {
  return (
    path.posix.dirname(file) === `${PROJECT_DIR}/loops` &&
    file.endsWith('.json')
  );
}

/** Whose a command sent from a sandbox is: a loop's, a rule pack's run without a loop, or the project's own. */
export type CommandOwner = 'loop' | 'pack' | 'project';

export interface CommandRefusal {
  readonly problem: string;
  /** What a person or an agent is to do about it. */
  readonly hint: string;
}

/**
 * Unlike `trustProblem` it needs a loop to be there for a loop's command: one
 * that was started and then deleted would otherwise run its commands with
 * nothing left to agree to.
 */
function commandRefusalHere(
  owner: Exclude<CommandOwner, 'project'>,
  root: string,
  here: Definitions
): CommandRefusal | null {
  if (owner === 'loop' && !here.files.some(isLoopFile)) {
    return {
      problem: `${root} defines no loop, so none of its loops names a command to run.`,
      hint: 'Put the loop back, or start a loop that is defined.',
    };
  }
  if (here.files.length === 0) {
    return {
      problem: `${root} defines nothing under ${PROJECT_DIR}/ that a person can agree to, so a rule pack’s command is not run from the sandbox.`,
      hint: 'Run it outside the sandbox.',
    };
  }
  const problem = definitionsProblem(root, here, readTrust());
  return problem === null ? null : {problem, hint: TRUST_HINT};
}

/**
 * Why a command that a sandbox sends may not be run in `root`. `loaded` is the
 * digest of the definitions the sandbox took it from: a loop's or a rule
 * pack's command is run only where a person agreed to those, and they are
 * still here.
 */
export function commandRefusal(
  owner: CommandOwner,
  root: string,
  loaded: string | undefined
): CommandRefusal | null {
  if (owner === 'project') {
    const problem = agreementProblem(root);
    return problem === null ? null : {problem, hint: TRUST_HINT};
  }
  const here = readDefinitions(root);
  const refusal = commandRefusalHere(owner, root, here);
  if (refusal !== null) return refusal;
  if (loaded === undefined) {
    return {
      problem:
        'The sandbox runs an older lilcaddie, which does not say what it loaded.',
      hint: "Build the sandbox's image again.",
    };
  }
  return loaded === here.digest
    ? null
    : {
        problem:
          'The definitions the sandbox loaded are not the ones a person agreed to.',
        hint: TRUST_HINT,
      };
}

/**
 * Records that a person agreed to run what a repository defines, as it is now,
 * and its own lint and typecheck commands. Given the digest of what the person
 * was `shown`, it records nothing where that is no longer what is there, nor
 * where one of the files cannot be read or is a link, or a folder is not looked into.
 */
export function recordTrust(root: string, shown?: string): Definitions {
  const definitions = readDefinitions(root);
  // Before the comparison: a file that became unreadable changed the digest too, and reading the list again would not help.
  const unread = readingProblem(root, definitions);
  if (unread !== null) {
    throw new LilCaddieError(`Nothing was agreed to: ${unread.problem}.`, {
      code: 'E_STORE',
      hint: unread.hint,
    });
  }
  const linked = linkProblem(root, definitions.links);
  if (linked !== null) {
    throw new LilCaddieError(linked, {
      code: 'E_INVALID_INPUT',
      hint: 'Nothing was agreed to. Run `lilcaddie trust` again once no definition is a link.',
    });
  }
  if (shown !== undefined && definitions.digest !== shown) {
    throw new LilCaddieError(
      `Nothing was agreed to: what ${root} defines under ${PROJECT_DIR}/ has changed since it was shown.`,
      {
        code: 'E_DRIFT',
        hint: 'Read what it would run as it is now, then agree again.',
      }
    );
  }
  const at = nowIso();
  changeTrust(root, trusted => ({
    ...trusted,
    [rootKey(root)]: {digest: definitions.digest, at},
    [commandsKey(root)]: {digest: COMMANDS_AGREED, at},
  }));
  return definitions;
}

export function forgetTrust(root: string): boolean {
  const keys = [rootKey(root), commandsKey(root)];
  const trusted = readTrust();
  if (!keys.some(key => Object.hasOwn(trusted, key))) return false;
  changeTrust(root, trusted =>
    Object.fromEntries(
      Object.entries(trusted).filter(([key]) => !keys.includes(key))
    )
  );
  return true;
}
