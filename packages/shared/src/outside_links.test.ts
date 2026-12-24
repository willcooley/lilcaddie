import nodeFs, * as fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, setSandboxProbeForTests} from './env.js';
import {errorCode} from './errors.js';
import {
  ignoresCase,
  isInside,
  leadsOutside,
  readSmallFile,
  realPathOf,
} from './glob.js';

const ON_WINDOWS = process.platform === 'win32';

let base: string;
let root: string;
let outside: string;

beforeEach(() => {
  base = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-links-'))
  );
  root = path.join(base, 'project');
  outside = path.join(base, 'elsewhere');
  fs.mkdirSync(root);
  fs.mkdirSync(outside);
});

afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  vi.unstubAllEnvs();
  setSandboxProbeForTests(null);
  fs.rmSync(base, {recursive: true, force: true});
});

/** Makes `link` in the project lead to a folder: a junction on Windows, which needs no right of its own. */
function linkTo(target: string, link: string): void {
  const at = path.join(root, link);
  fs.mkdirSync(path.dirname(at), {recursive: true});
  fs.symlinkSync(target, at, 'junction');
}

/** Whether this machine lets a test link to a file: Windows does only in developer mode or for an administrator. */
function fileLinksCanBeMade(): boolean {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-link-'));
  try {
    fs.writeFileSync(path.join(scratch, 'target'), '');
    fs.symlinkSync(
      path.join(scratch, 'target'),
      path.join(scratch, 'link'),
      'file'
    );
    return true;
  } catch (error) {
    if (errorCode(error) === 'EPERM') return false;
    throw error;
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}

const QUESTIONS = [
  'accessSync',
  'existsSync',
  'lstatSync',
  'openSync',
  'readFileSync',
  'readdirSync',
  'readlinkSync',
  'realpathSync',
  'statSync',
] as const;

interface Asked {
  readonly question: (typeof QUESTIONS)[number];
  readonly of: string;
}

const isShare = (file: string): boolean => /^[\\/]{2}/.test(file);

/**
 * Notes what the disk is asked. No question about a path that begins with two separators gets to it, so that no test
 * reaches a network. `targets` says where a link leads, by its path.
 */
function watchDisk(targets: ReadonlyMap<string, string> = new Map()): Asked[] {
  const asked: Asked[] = [];
  for (const question of QUESTIONS) {
    const real = nodeFs[question] as (...args: unknown[]) => unknown;
    const answer = (...args: unknown[]): unknown => {
      const of = String(args[0]);
      asked.push({question, of});
      if (isShare(of)) {
        if (question === 'existsSync') return false;
        throw Object.assign(new Error('not there'), {code: 'ENOENT'});
      }
      const target = targets.get(of);
      return question === 'readlinkSync' && target !== undefined
        ? target
        : real(...args);
    };
    const spy = vi.spyOn(nodeFs, question).mockImplementation(answer);
    if (question === 'realpathSync') Object.assign(spy, {native: answer});
  }
  syncBuiltinESMExports();
  return asked;
}

describe.runIf(ON_WINDOWS)('a path on another share, on Windows', () => {
  it.each([
    String.raw`\\host\share\a.md`,
    '//host/share/a.md',
    String.raw`\\?\C:\project\a.md`,
    String.raw`\\?\UNC\host\share\a.md`,
    String.raw`\\.\pipe\a`,
  ])('is outside, and the disk is asked nothing: %s', child => {
    // Arrange
    const asked = watchDisk();

    // Act
    const inside = isInside(root, child);

    // Assert
    expect(inside).toBe(false);
    expect(asked).toEqual([]);
  });

  it.each([
    [String.raw`\\HOST\Share\project\a.md`, true],
    [String.raw`\\host\share\other\a.md`, false],
  ])(
    'is judged as any other where the project lies on that share: %s, %s',
    (child, expected) => {
      // Arrange
      watchDisk();

      // Act
      const inside = isInside(String.raw`\\host\share\project`, child);

      // Assert
      expect(inside).toBe(expected);
    }
  );
});

describe.runIf(ON_WINDOWS)('a link that leads to another share', () => {
  const SHARE = String.raw`\\host\share\folder`;

  it.each([
    ['link', SHARE],
    ['deep/link', SHARE],
    ['link', String.raw`\\?\UNC\host\share\folder`],
    ['link', String.raw`\\.\pipe`],
  ])(
    'makes what is below it outside, and nothing there is asked for: %s to %s',
    (link, target) => {
      // Arrange
      fs.mkdirSync(path.join(root, 'real'));
      linkTo(path.join(root, 'real'), link);
      const asked = watchDisk(new Map([[path.join(root, link), target]]));

      // Act
      const inside = isInside(root, path.join(root, link, 'a.md'));

      // Assert
      expect(inside).toBe(false);
      expect(asked.filter(({of}) => isShare(of))).toEqual([]);
    }
  );

  it('is found behind a link that stays in the project', () => {
    // Arrange
    fs.mkdirSync(path.join(root, 'real'));
    linkTo(path.join(root, 'real'), 'second');
    linkTo(path.join(root, 'second'), 'first');
    const asked = watchDisk(new Map([[path.join(root, 'second'), SHARE]]));

    // Act
    const inside = isInside(root, path.join(root, 'first', 'a.md'));

    // Assert
    expect(inside).toBe(false);
    expect(asked.filter(({of}) => isShare(of))).toEqual([]);
  });

  it('is not followed for its real path: the target is given as text', () => {
    // Arrange
    fs.mkdirSync(path.join(root, 'real'));
    linkTo(path.join(root, 'real'), 'link');
    const asked = watchDisk(new Map([[path.join(root, 'link'), SHARE]]));

    // Act
    const real = realPathOf(path.join(root, 'link', 'a.md'));

    // Assert
    expect(real).toBe(String.raw`\\host\share\folder\a.md`);
    expect(asked.filter(({of}) => isShare(of))).toEqual([]);
  });
});

describe.runIf(ON_WINDOWS)('a project behind a link to a share', () => {
  const SHARE = String.raw`\\host\share\project`;
  let door: string;
  let asked: string[];

  /** Has the project lie on `SHARE`, with `door` leading there. What is asked of the share is answered by `root`. */
  beforeEach(() => {
    fs.mkdirSync(path.join(root, 'real'));
    fs.writeFileSync(path.join(root, 'real', 'a.md'), '');
    fs.writeFileSync(path.join(outside, 'a.md'), '');
    linkTo(path.join(root, 'real'), 'alias');
    linkTo(outside, 'out');
    door = path.join(base, 'door');
    fs.symlinkSync(root, door, 'junction');
    asked = [];
    for (const question of QUESTIONS) {
      const real = nodeFs[question] as (...args: unknown[]) => unknown;
      const answer = (...args: unknown[]): unknown => {
        const of = String(args[0]);
        if (isShare(of)) asked.push(of);
        if (isShare(of) && !of.startsWith(SHARE)) {
          throw Object.assign(new Error('not there'), {code: 'ENOENT'});
        }
        const found = real(
          of.replace(SHARE, () => root),
          ...args.slice(1)
        );
        if (question === 'readlinkSync' && of === door) return SHARE;
        return question === 'realpathSync'
          ? String(found).replace(root, () => SHARE)
          : found;
      };
      const spy = vi.spyOn(nodeFs, question).mockImplementation(answer);
      if (question === 'realpathSync') Object.assign(spy, {native: answer});
    }
    syncBuiltinESMExports();
  });

  it.each([
    ['real/a.md', true],
    ['alias/a.md', true],
    ['not-there/a.md', true],
    ['out/a.md', false],
    ['../elsewhere/a.md', false],
  ])(
    'holds what lies in it, and not what a link takes out: %s, %s',
    (file, expected) => {
      // Act
      const inside = isInside(door, path.join(door, file));

      // Assert
      expect(inside).toBe(expected);
    }
  );

  it('says of a link in it that it leads outside', () => {
    // Act
    const leads = [
      leadsOutside(door, 'out/a.md'),
      leadsOutside(door, 'alias/a.md'),
    ];

    // Assert
    expect(leads).toEqual([true, false]);
  });

  it('has the real path of a file behind a link in it', () => {
    // Act
    const real = realPathOf(path.join(door, 'alias', 'a.md'), door);

    // Assert
    expect(real).toBe(String.raw`\\host\share\project\real\a.md`);
  });

  it('asks nothing of another share that a link in it leads to', () => {
    // Arrange
    const readlink = nodeFs.readlinkSync;
    vi.spyOn(nodeFs, 'readlinkSync').mockImplementation(file =>
      path.basename(String(file)) === 'out'
        ? String.raw`\\other\share`
        : readlink(file)
    );
    syncBuiltinESMExports();

    // Act
    const inside = isInside(door, path.join(door, 'out', 'a.md'));

    // Assert
    expect(inside).toBe(false);
    expect(asked.filter(file => !file.startsWith(SHARE))).toEqual([]);
    expect(asked).not.toContain(String.raw`\\host\share\project\out\a.md`);
  });
});

describe('leadsOutside', () => {
  beforeEach(() => {
    fs.mkdirSync(path.join(root, 'docs'));
    fs.writeFileSync(path.join(root, 'docs', 'a.md'), 'a\n');
    fs.writeFileSync(path.join(outside, 'a.md'), 'a\n');
    linkTo(outside, 'out');
    linkTo(outside, 'deep/out');
    linkTo(path.join(outside, 'not-yet'), 'gone');
    linkTo(path.join(root, 'docs'), 'in');
  });

  it.each([
    ['out/a.md', true],
    ['out', true],
    ['deep/out/a.md', true],
    ['out/not-there.md', true],
    ['gone/a.md', true],
    ['in/a.md', false],
    ['in/not-there.md', false],
    ['docs/a.md', false],
    ['docs/not-there.md', false],
    ['not-there/a.md', false],
  ])(
    'is true only where a link takes the path out of the root: %s, %s',
    (relative, expected) => {
      // Arrange
      const file = relative;

      // Act
      const leads = leadsOutside(root, file);

      // Assert
      expect(leads).toBe(expected);
    }
  );

  it('asks the disk with lstat alone where no link is on the way', () => {
    // Arrange
    const asked = watchDisk();

    // Act
    const leads = leadsOutside(root, 'docs/a.md');

    // Assert
    expect(leads).toBe(false);
    expect([...new Set(asked.map(({question}) => question))]).toEqual([
      'lstatSync',
    ]);
  });
});

describe('readSmallFile', () => {
  it.each([
    ['of fewer bytes than the limit', 7, 'äöü'],
    ['of as many bytes as the limit', 6, 'äöü'],
    ['of one byte more than the limit', 5, null],
  ])('gives the text of a file %s, or null', (_, maxBytes, expected) => {
    // Arrange
    const file = path.join(root, 'small.txt');
    fs.writeFileSync(file, 'äöü');

    // Act
    const text = readSmallFile(file, maxBytes);

    // Assert
    expect(text).toBe(expected);
  });

  it('gives an empty text for an empty file, which is not null', () => {
    // Arrange
    const file = path.join(root, 'empty.txt');
    fs.writeFileSync(file, '');

    // Act
    const text = readSmallFile(file, 0);

    // Assert
    expect(text).toBe('');
  });

  it('gives null for what is no ordinary file, and for one that is not there', () => {
    // Arrange
    linkTo(outside, 'link');
    const files = [root, path.join(root, 'link'), path.join(root, 'none.txt')];

    // Act
    const texts = files.map(file => readSmallFile(file, 100));

    // Assert
    expect(texts).toEqual([null, null, null]);
  });

  it.runIf(fileLinksCanBeMade())('gives null for a link to a file', () => {
    // Arrange
    fs.writeFileSync(path.join(root, 'small.txt'), 'text');
    const link = path.join(root, 'link.txt');
    fs.symlinkSync(path.join(root, 'small.txt'), link, 'file');

    // Act
    const text = readSmallFile(link, 100);

    // Assert
    expect(text).toBeNull();
  });

  // /dev/null stands for /dev/zero, whose size is 0 as well and which never ends.
  it.runIf(!ON_WINDOWS)('gives null for a device', () => {
    // Arrange
    const device = '/dev/null';

    // Act
    const text = readSmallFile(device, 100);

    // Assert
    expect(text).toBeNull();
  });
});

describe('ignoresCase', () => {
  const platform = process.platform;

  afterEach(() => {
    Object.defineProperty(process, 'platform', {value: platform});
  });

  it.each([
    ['win32', false, true],
    ['darwin', false, true],
    ['linux', false, false],
    ['linux', true, true],
  ])(
    'says whether letter case may not matter: %s, in the sandbox %s, %s',
    (system, isSandbox, expected) => {
      // Arrange
      Object.defineProperty(process, 'platform', {value: system});
      vi.stubEnv(ENV.sandbox, isSandbox ? '1' : undefined);
      setSandboxProbeForTests(() => isSandbox);

      // Act
      const ignores = ignoresCase();

      // Assert
      expect(ignores).toBe(expected);
    }
  );
});
