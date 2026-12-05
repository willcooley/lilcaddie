import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {writeFixture} from '@lilcaddie/testing';

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/pr-synced.mjs', import.meta.url)
);
const STATUS = 'git status --porcelain';
const MERGING = 'git rev-parse -q --verify MERGE_HEAD';
const VIEW = 'gh pr view --json number,url,state,baseRefName,headRefOid';
const FETCH = 'git fetch origin main';
const CONTAINED = 'git merge-base --is-ancestor FETCH_HEAD HEAD';
const PULL = 'https://github.com/acme/web/pull/7';

const outcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string(),
  evaluated: z.boolean().optional(),
  evidence: z.unknown().optional(),
});
type Outcome = z.infer<typeof outcomeSchema>;

interface Said {
  readonly code: number;
  readonly timedOut: boolean;
  readonly output: string;
}

const says = (output: string, code = 0): Said => ({
  code,
  timedOut: false,
  output,
});

const pullRequest = (fields: Readonly<Record<string, unknown>> = {}): Said =>
  says(
    JSON.stringify({
      number: 7,
      url: PULL,
      state: 'OPEN',
      baseRefName: 'main',
      headRefOid: 'abc123',
      ...fields,
    })
  );

const SYNCED: Readonly<Record<string, Said>> = {
  [STATUS]: says(''),
  [MERGING]: says('', 1),
  [VIEW]: pullRequest(),
  [FETCH]: says('From github.com:acme/web\n * branch main -> FETCH_HEAD'),
  [CONTAINED]: says(''),
};

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-pr-synced-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

async function loadGate(): Promise<
  (context: unknown, gate: unknown) => unknown
> {
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('pr-synced.mjs has no default export to run.');
  }
  return gate as (context: unknown, gate: unknown) => unknown;
}

interface Asked {
  readonly answers?: Readonly<Record<string, Said>>;
  readonly changed?: readonly string[] | null;
  readonly options?: Readonly<Record<string, unknown>>;
}

async function judge({
  answers = {},
  changed = [],
  options = {},
}: Asked = {}): Promise<Outcome & {readonly ran: readonly string[]}> {
  const gate = await loadGate();
  const ran: string[] = [];
  const said = {...SYNCED, ...answers};
  const context = {
    root,
    exec: (command: string): Promise<Said> => {
      ran.push(command);
      return Promise.resolve(said[command] ?? says('unexpected command', 2));
    },
    outputs: () => ({}),
    changes: () => changed,
    memories: () => [],
  };
  const returned: unknown = await gate(context, {
    type: 'custom',
    name: 'pr-synced',
    id: 'pr-synced',
    options,
  });
  return {...outcomeSchema.parse(returned), ran};
}

describe('a branch that holds its pull request’s base', () => {
  it('passes, having asked git and the code host these five things in order', async () => {
    // Act
    const outcome = await judge();

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('latest commit of origin/main');
    expect(outcome.ran).toEqual([STATUS, MERGING, VIEW, FETCH, CONTAINED]);
    expect(outcome.evidence).toMatchObject({base: 'main', remote: 'origin'});
  });

  it('fetches from the remote the loop names', async () => {
    // Arrange
    const answers = {'git fetch upstream main': says('')};

    // Act
    const outcome = await judge({answers, options: {remote: 'upstream'}});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.ran).toContain('git fetch upstream main');
  });

  it('passes with a file in the tree that only quotes a conflict marker’s first half', async () => {
    // Arrange
    writeFixture(
      root,
      'docs/git.md',
      'A conflict starts with:\n<<<<<<< HEAD\n'
    );

    // Act
    const outcome = await judge({changed: ['docs/git.md', 'gone.ts']});

    // Assert
    expect(outcome.pass).toBe(true);
  });
});

describe('a branch that is not brought up to date', () => {
  it('fails naming the files still unmerged, and asks nothing further', async () => {
    // Arrange
    const answers = {
      [STATUS]: says('UU src/login.ts\nAA src/new.ts\n M src/other.ts\n'),
    };

    // Act
    const outcome = await judge({answers});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('2 file(s) still hold an unresolved');
    expect(outcome.message).toContain('src/login.ts, src/new.ts');
    expect(outcome.message).not.toContain('src/other.ts');
    expect(outcome.ran).toEqual([STATUS]);
  });

  it('fails when the merge is resolved and not committed', async () => {
    // Arrange
    const answers = {[MERGING]: says('9f2c1e0')};

    // Act
    const outcome = await judge({answers});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('merge is still in progress');
  });

  it('fails when a file changed in the phase was committed with its conflict markers', async () => {
    // Arrange
    writeFixture(
      root,
      'src/login.ts',
      'a\n<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> main\nb\n'
    );
    writeFixture(root, 'src/fine.ts', 'export const fine = 1;\n');

    // Act
    const outcome = await judge({changed: ['src/login.ts', 'src/fine.ts']});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('still hold conflict markers');
    expect(outcome.message).toContain('src/login.ts');
    expect(outcome.message).not.toContain('src/fine.ts');
  });

  it('fails when the base has a commit the branch does not hold, saying what to merge', async () => {
    // Arrange
    const answers = {[CONTAINED]: says('', 1)};

    // Act
    const outcome = await judge({answers});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBeUndefined();
    expect(outcome.message).toContain('does not hold the latest commit');
    expect(outcome.message).toContain('git merge FETCH_HEAD');
  });

  it('fails for a pull request that is already merged', async () => {
    // Arrange
    const answers = {[VIEW]: pullRequest({state: 'MERGED'})};

    // Act
    const outcome = await judge({answers});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('is merged');
  });
});

describe('a branch that cannot be judged', () => {
  it('is not judged outside a git working tree', async () => {
    // Arrange
    const answers = {
      [STATUS]: says('fatal: not a git repository', 128),
    };

    // Act
    const outcome = await judge({answers});

    // Assert
    expect(outcome).toMatchObject({pass: false, evaluated: false});
    expect(outcome.message).toContain('needs a git working tree');
  });

  it('is not judged when the base cannot be fetched, and shows what git said', async () => {
    // Arrange
    const answers = {
      [FETCH]: says('fatal: unable to access the remote', 128),
    };

    // Act
    const outcome = await judge({answers});

    // Assert
    expect(outcome).toMatchObject({pass: false, evaluated: false});
    expect(outcome.message).toContain('unable to access the remote');
    expect(outcome.ran).not.toContain(CONTAINED);
  });

  it('never puts a base name it cannot trust into a command', async () => {
    // Arrange
    const answers = {[VIEW]: pullRequest({baseRefName: 'main; rm -rf .'})};

    // Act
    const outcome = await judge({answers});

    // Assert
    expect(outcome).toMatchObject({pass: false, evaluated: false});
    expect(outcome.ran).toEqual([STATUS, MERGING, VIEW]);
  });

  it('refuses a remote name it cannot trust, before running anything', async () => {
    // Act
    const outcome = await judge({options: {remote: 'origin && whoami'}});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('cannot name a git remote');
    expect(outcome.ran).toEqual([]);
  });

  it('skips the search for markers when what changed cannot be told', async () => {
    // Act
    const outcome = await judge({changed: null});

    // Assert
    expect(outcome.pass).toBe(true);
  });
});
