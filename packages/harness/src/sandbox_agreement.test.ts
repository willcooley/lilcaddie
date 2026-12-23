import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  forgetTrust,
  openProject,
  recordTrust,
  trustProblem,
} from '@lilcaddie/core';
import {
  ENV,
  SANDBOX_AGREEMENT_FILE_NAME,
  SANDBOX_AGREEMENT_FOLDER,
  errorChain,
  isLilCaddieError,
  setSandboxAgreementFolderForTests,
  setSandboxProbeForTests,
} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {
  clearHelperEndpoint,
  runInSandbox,
  sandboxHelperName,
  sandboxRunArgs,
  type SandboxRunOptions,
} from './sandbox.js';

allowLongTests();

const CODE = 'A'.repeat(22);
const NOW = '2026-03-01T11:00:00.000Z';
const USER = {uid: 1000, gid: 1000};

/** The containers a sandboxed repository starts: a person's own command, and an agent's session. */
const CONTAINERS: ReadonlyArray<
  [string, Pick<SandboxRunOptions, 'command' | 'home' | 'human'>]
> = [
  [
    'a person’s command',
    {command: ['lilcaddie', 'clubhouse', 'send'], home: 'none', human: true},
  ],
  ['an agent’s session', {command: ['claude']}],
];

/** The helper a repository's sandboxed commands are run in, as `lilcaddie` starts it in the background. */
const HELPER: Pick<
  SandboxRunOptions,
  'command' | 'home' | 'state' | 'repository' | 'serve'
> = {
  command: ['lilcaddie', 'sandbox', 'serve'],
  state: 'volume',
  home: 'none',
  repository: 'read',
  serve: true,
};

/** Stands in for Docker running a container with these arguments. */
type Container = (dockerArgs: readonly string[]) => Promise<number>;

/** Every folder a test made, removed after it. */
let made: string[];
/** The host's own home, whose lilcaddie directory keeps what the person agreed to. */
let hostHome: string;
/** The repository as the host has it. */
let hostRoot: string;
/** The same repository as the container sees it, at another path. */
let containerRoot: string;
let server: http.Server;
let address: string;
/** The runs of the records the stand-in for the organisation's server received. */
let received: string[];

function folder(prefix: string): string {
  const created = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  made.push(created);
  return created;
}

beforeEach(async () => {
  made = [];
  clearLilCaddieEnv();
  hostHome = stubHome();
  made.push(hostHome);
  vi.stubEnv(ENV.now, NOW);
  received = [];
  server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      response.writeHead(200, {'content-type': 'application/json'});
      if (request.url === '/api/records') {
        const record: unknown = JSON.parse(
          Buffer.concat(chunks).toString('utf8')
        );
        const run =
          typeof record === 'object' && record !== null && 'run' in record
            ? record.run
            : null;
        received.push(
          typeof run === 'object' && run !== null && 'id' in run
            ? String(run.id)
            : ''
        );
        response.end('{"mark":"signed"}');
        return;
      }
      response.end('{"checkout":"c1","repository":"shop"}');
    });
  });
  // Real containers are separate processes, each with connections of its own; here they run in turn in one process
  // and share the client's pool of connections. Node's own keep-alive of five seconds would let the stand-in close a
  // connection while the next container's start, slow under load, is about to reuse it. It is kept open longer than
  // any test here takes, and closed after each test.
  server.keepAliveTimeout = 120_000;
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const bound = server.address();
  address = `http://127.0.0.1:${typeof bound === 'object' && bound !== null ? bound.port : 0}`;
  hostRoot = folder('lilcaddie-agreement-host-');
  containerRoot = path.join(
    folder('lilcaddie-agreement-container-'),
    'workspace'
  );
  writeFixture(hostRoot, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [{id: 'do', gates: [{type: 'evidence', kind: 'built'}]}],
  });
  const session = openProject(hostRoot, {actor: 'cli:chris'});
  try {
    await session.engine.linkCheckout({server: address, code: CODE});
    session.engine.setForwardLevel('results');
  } finally {
    session.close();
  }
});

afterEach(async () => {
  setSandboxAgreementFolderForTests(null);
  setSandboxProbeForTests(null);
  server.closeAllConnections();
  await new Promise<void>(resolve => {
    server.close(() => {
      resolve();
    });
  });
  vi.unstubAllEnvs();
  for (const each of made) fs.rmSync(each, {recursive: true, force: true});
});

/** What the container is given at the folder it reads the host's agreement from, if anything. */
interface AgreementMount {
  /** The host's folder, or null where the mount has none, as an empty `tmpfs` has none. */
  readonly source: string | null;
  readonly readOnly: boolean;
}

function agreementMount(dockerArgs: readonly string[]): AgreementMount | null {
  const mount = dockerArgs
    .filter((_value, index) => dockerArgs[index - 1] === '--mount')
    .map(value => value.split(','))
    .find(parts =>
      ['target', 'destination', 'dst'].some(key =>
        parts.includes(`${key}=${SANDBOX_AGREEMENT_FOLDER}`)
      )
    );
  if (mount === undefined) return null;
  const source = mount
    .find(part => part.startsWith('source=') || part.startsWith('src='))
    ?.replace(/^(source|src)=/, '');
  return {
    source: source ?? null,
    readOnly: mount.includes('readonly') || mount.includes('ro'),
  };
}

/** The host's options for a container of the kind named, on the host's repository. */
function hostOptions(
  container: Pick<SandboxRunOptions, 'command' | 'home' | 'human'>
): SandboxRunOptions {
  return {...container, root: hostRoot, user: USER};
}

/** The host's options for the repository's helper. */
function helperOptions(): SandboxRunOptions {
  return {
    ...HELPER,
    root: hostRoot,
    user: USER,
    detach: {name: sandboxHelperName(hostRoot)},
  };
}

/** Each way the host starts a container of the repository: `run` stands in for Docker running it. */
const STARTED: ReadonlyArray<[string, (run: Container) => Promise<number>]> = [
  ...CONTAINERS.map(
    ([name, container]): [string, (run: Container) => Promise<number>] => [
      name,
      run => runInSandbox(hostOptions(container), run),
    ]
  ),
  [
    'the repository’s helper',
    run => Promise.resolve().then(() => run(sandboxRunArgs(helperOptions()))),
  ],
];

/** The repository as the container sees it: the same files, under another path. */
function mountRepository(): void {
  fs.cpSync(hostRoot, containerRoot, {recursive: true});
}

/** What the container was given, and the run that ended in it. */
interface Seen {
  mount: AgreementMount | null;
  /** What the folder the container reads the host's agreement from held as it started. */
  given: string[] | null;
  run: string | null;
}

const nothingSeen = (): Seen => ({mount: null, given: null, run: null});

/** The container while it runs, as what is done in it sees it. */
interface Inside {
  /** The container's own home. */
  readonly home: string;
  /** The folder lilcaddie in the container reads the host's agreement from. */
  readonly agreementFolder: string;
  /** False where that folder is mounted read-only, so that nothing in the container can write in it. */
  readonly agreementFolderWritable: boolean;
}

/**
 * Stands in for the container while Docker would run it: lilcaddie there reads the host's agreement from the folder
 * mounted at its place, or, where none is, from a folder of the container's own; it has a home of its own, and ends a
 * run in the repository as it sees it. `during` is what happens, in the container or on the host, before the run ends.
 */
function inContainer(
  seen: Seen,
  during: (inside: Inside) => void = () => undefined
): Container {
  return async dockerArgs => {
    seen.mount = agreementMount(dockerArgs);
    const agreementFolder =
      seen.mount?.source ?? folder('lilcaddie-agreement-in-container-');
    seen.given = fs.readdirSync(agreementFolder);
    setSandboxAgreementFolderForTests(agreementFolder);
    standInSandbox();
    const home = stubHome();
    made.push(home);
    during({
      home,
      agreementFolder,
      agreementFolderWritable: seen.mount?.readOnly !== true,
    });
    const session = openProject(containerRoot, {actor: 'cli:chris'});
    try {
      seen.run = session.engine.startRun('work', {goal: 'Do it'}).id;
      session.engine.addEvidence({kind: 'built', summary: 'Built it.'});
      await session.engine.advance();
      return 0;
    } finally {
      session.close();
    }
  };
}

/** Does `action` on the host, outside the sandbox and with the host's home, while a container runs. */
function asHost(inside: Inside, action: () => void): void {
  vi.stubEnv(ENV.sandbox, undefined);
  setSandboxProbeForTests(null);
  vi.stubEnv(ENV.userHome, hostHome);
  vi.stubEnv(ENV.home, path.join(hostHome, '.lilcaddie'));
  try {
    action();
  } finally {
    vi.stubEnv(ENV.userHome, inside.home);
    vi.stubEnv(ENV.home, path.join(inside.home, '.lilcaddie'));
    standInSandbox();
  }
}

/** The states of the records of the repository as the container sees it. */
function containerRecordStates(): string[] {
  const session = openProject(containerRoot, {actor: 'cli:chris'});
  try {
    return session.engine.sentRecords().map(record => record.state);
  } finally {
    session.close();
  }
}

/** Every file in the host's home with "agreement" in its path below the home, by its real path. */
function agreementFiles(): string[] {
  return fs
    .readdirSync(hostHome, {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile())
    .map(entry => path.join(entry.parentPath, entry.name))
    .filter(file => /agreement/i.test(path.relative(hostHome, file)))
    .map(file => fs.realpathSync(file))
    .sort();
}

/** The real path of the agreement file in the folder a container is given. */
function agreementFileIn(mount: AgreementMount | null): string {
  return fs.realpathSync(
    path.join(mount?.source ?? '', SANDBOX_AGREEMENT_FILE_NAME)
  );
}

/** A home for the host whose folder has a comma in its name, which Docker cannot mount. */
function useHomeWithComma(): void {
  hostHome = folder('lilcaddie-home,with-comma-');
  vi.stubEnv(ENV.userHome, hostHome);
  vi.stubEnv(ENV.home, path.join(hostHome, '.lilcaddie'));
}

async function refusalOf(action: () => Promise<unknown>): Promise<unknown> {
  try {
    await action();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('a sandboxed repository a person agreed to on the host', () => {
  it.each(CONTAINERS)(
    'sends the record of a run that ends in %s, the agreement mounted read-only',
    async (_container, container) => {
      // Arrange
      recordTrust(hostRoot);
      mountRepository();
      const seen = nothingSeen();

      // Act
      await runInSandbox(hostOptions(container), inContainer(seen));

      // Assert
      expect(seen.mount?.readOnly).toBe(true);
      expect(received).toEqual([seen.run]);
      expect(containerRecordStates()).toEqual(['sent']);
    }
  );
});

describe('a sandboxed repository nobody agreed to on the host', () => {
  it.each(CONTAINERS)(
    'holds the record of a run that ends in %s',
    async (_container, container) => {
      // Arrange
      mountRepository();
      const seen = nothingSeen();

      // Act
      await runInSandbox(hostOptions(container), inContainer(seen));

      // Assert
      expect(received).toEqual([]);
      expect(containerRecordStates()).toEqual(['waiting']);
    }
  );

  it.each(CONTAINERS)(
    'holds the record of a run that ends in %s, whatever an agent there writes or sets',
    async (_container, container) => {
      // Arrange: the agreement a container was given while the person agreed, which they then withdrew.
      recordTrust(hostRoot);
      let copied: string | null = null;
      await runInSandbox(hostOptions(container), dockerArgs => {
        const source = agreementMount(dockerArgs)?.source ?? null;
        copied =
          source === null
            ? null
            : fs.readFileSync(
                path.join(source, SANDBOX_AGREEMENT_FILE_NAME),
                'utf8'
              );
        return Promise.resolve(0);
      });
      forgetTrust(hostRoot);
      mountRepository();
      const agentWrites = (inside: Inside): void => {
        // A record of agreement in the container's home, which LILCADDIE_HOME names, as `lilcaddie trust` writes one.
        recordTrust(containerRoot);
        // The agreement it was given before, copied into the repository, the container's home, and the folder the
        // host's agreement is read from, where the container can write there.
        const name = SANDBOX_AGREEMENT_FILE_NAME;
        for (const place of [
          path.join(containerRoot, '.lilcaddie', name),
          path.join(containerRoot, name),
          path.join(inside.home, name),
          path.join(inside.home, '.lilcaddie', name),
          ...(inside.agreementFolderWritable
            ? [path.join(inside.agreementFolder, name)]
            : []),
        ]) {
          if (copied !== null) fs.writeFileSync(place, copied);
        }
        vi.stubEnv(ENV.sandboxHuman, '1');
      };
      const seen = nothingSeen();

      // Act
      await runInSandbox(
        hostOptions(container),
        inContainer(seen, agentWrites)
      );

      // Assert
      expect(copied).not.toBeNull();
      expect(received).toEqual([]);
      expect(containerRecordStates()).toEqual(['waiting']);
    }
  );

  it.each(STARTED)(
    'gives %s an empty folder, mounted read-only, where the host’s agreement is read from',
    async (_container, start) => {
      // Arrange
      mountRepository();
      const seen = nothingSeen();

      // Act
      await start(inContainer(seen));

      // Assert
      expect(seen.mount?.readOnly).toBe(true);
      expect(seen.given).toEqual([]);
      expect(received).toEqual([]);
    }
  );
});

describe('a container already running when the person changes their mind on the host', () => {
  it.each(STARTED)(
    'sends the record of a run that ends in %s, started before the person agreed',
    async (_container, start) => {
      // Arrange
      mountRepository();
      const seen = nothingSeen();
      const personAgrees = (inside: Inside): void => {
        asHost(inside, () => {
          recordTrust(hostRoot);
        });
      };

      // Act
      await start(inContainer(seen, personAgrees));

      // Assert
      expect(received).toEqual([seen.run]);
      expect(containerRecordStates()).toEqual(['sent']);
    }
  );

  it.each(STARTED)(
    'holds the record of a run that ends in %s, where the person withdrew their agreement after it started',
    async (_container, start) => {
      // Arrange
      recordTrust(hostRoot);
      mountRepository();
      const seen = nothingSeen();
      const personWithdraws = (inside: Inside): void => {
        asHost(inside, () => {
          forgetTrust(hostRoot);
        });
      };

      // Act
      await start(inContainer(seen, personWithdraws));

      // Assert
      expect(received).toEqual([]);
      expect(containerRecordStates()).toEqual(['waiting']);
    }
  );

  it.each(STARTED)(
    'holds the record of a run that ends in %s, where what the repository defines changed since the person agreed',
    async (_container, start) => {
      // Arrange
      recordTrust(hostRoot);
      writeFixture(hostRoot, '.lilcaddie/loops/other.json', {
        name: 'other',
        phases: [{id: 'do', gates: [{type: 'evidence', kind: 'built'}]}],
      });
      mountRepository();
      const seen = nothingSeen();

      // Act
      await start(inContainer(seen));

      // Assert
      expect(seen.mount?.readOnly).toBe(true);
      expect(received).toEqual([]);
      expect(containerRecordStates()).toEqual(['waiting']);
    }
  );
});

describe('the repository’s helper', () => {
  it('is given, read-only, the folder any other container of the repository is given', async () => {
    // Arrange
    recordTrust(hostRoot);
    let commandMount: AgreementMount | null = null;
    await runInSandbox(
      hostOptions({command: ['lilcaddie', 'status'], home: 'none'}),
      dockerArgs => {
        commandMount = agreementMount(dockerArgs);
        return Promise.resolve(0);
      }
    );

    // Act
    const helperArgs = sandboxRunArgs(helperOptions());

    // Assert
    expect(commandMount).toMatchObject({readOnly: true});
    expect(agreementMount(helperArgs)).toEqual(commandMount);
  });

  it('leaves no agreement file of its own once the helpers are stopped, and the person’s agreement stands', () => {
    // Arrange
    recordTrust(hostRoot);
    const mount = agreementMount(sandboxRunArgs(helperOptions()));

    // Act
    clearHelperEndpoint(hostRoot);

    // Assert
    expect(agreementFiles()).toEqual([agreementFileIn(mount)]);
    expect(trustProblem(hostRoot)).toBeNull();
  });
});

describe('a container that is not the helper', () => {
  it.each(CONTAINERS)(
    'is given no agreement file of its own: while %s runs, the host keeps only the repository’s',
    async (_container, container) => {
      // Arrange
      recordTrust(hostRoot);
      mountRepository();
      const seen = nothingSeen();
      let whileRunning: string[] = [];
      const hostLooks = (): void => {
        whileRunning = agreementFiles();
      };

      // Act
      await runInSandbox(hostOptions(container), inContainer(seen, hostLooks));

      // Assert
      expect(whileRunning).toEqual([agreementFileIn(seen.mount)]);
      expect(agreementFiles()).toEqual(whileRunning);
    }
  );
});

describe('a lilcaddie home whose folder has a comma', () => {
  it.each(STARTED)(
    'starts %s where nobody agreed, giving it an empty folder, read-only, from outside that home',
    async (_container, start) => {
      // Arrange
      useHomeWithComma();
      mountRepository();
      const seen = nothingSeen();

      // Act
      await start(inContainer(seen));

      // Assert
      expect(seen.mount?.readOnly).toBe(true);
      expect(seen.mount?.source ?? '').not.toContain(',');
      expect(seen.given).toEqual([]);
      expect(received).toEqual([]);
    }
  );

  it.each(STARTED)(
    'refuses %s where the person agreed, naming the folder, and starts nothing',
    async (_container, start) => {
      // Arrange
      useHomeWithComma();
      recordTrust(hostRoot);
      let started = false;

      // Act
      const refused = await refusalOf(() =>
        start(() => {
          started = true;
          return Promise.resolve(0);
        })
      );

      // Assert
      expect(isLilCaddieError(refused, 'E_INVALID_INPUT')).toBe(true);
      expect(errorChain(refused)).toContain(hostHome);
      expect(started).toBe(false);
    }
  );

  it.each(STARTED)(
    'starts %s where the person agreed to a repository with no Clubhouse setting, giving it an empty folder, read-only',
    async (_container, start) => {
      // Arrange
      useHomeWithComma();
      fs.rmSync(path.join(hostRoot, '.lilcaddie', 'clubhouse.json'));
      recordTrust(hostRoot);
      mountRepository();
      const seen = nothingSeen();

      // Act
      await start(inContainer(seen));

      // Assert
      expect(seen.mount?.readOnly).toBe(true);
      expect(seen.mount?.source ?? '').not.toContain(',');
      expect(seen.given).toEqual([]);
      expect(received).toEqual([]);
    }
  );
});

/** The host's record of what the person agreed to. */
const trustedFile = (): string =>
  path.join(hostHome, '.lilcaddie', 'trusted.json');

describe('a record of what the person agreed to that is gone or cannot be read on the host', () => {
  const SPOILED: ReadonlyArray<[string, () => void]> = [
    [
      'removed',
      () => {
        fs.rmSync(trustedFile());
      },
    ],
    [
      'not JSON',
      () => {
        fs.writeFileSync(trustedFile(), '{oops');
      },
    ],
  ];

  it.each(
    STARTED.flatMap(([container, start]) =>
      SPOILED.map(
        ([how, spoil]): [
          string,
          string,
          (run: Container) => Promise<number>,
          () => void,
        ] => [container, how, start, spoil]
      )
    )
  )(
    'gives %s, started once the record was %s after the person agreed, no agreement, and holds its run’s record',
    async (_container, _how, start, spoil) => {
      // Arrange
      recordTrust(hostRoot);
      spoil();
      mountRepository();
      const seen = nothingSeen();

      // Act
      await start(inContainer(seen));

      // Assert
      expect(seen.given).not.toContain(SANDBOX_AGREEMENT_FILE_NAME);
      expect(received).toEqual([]);
      expect(containerRecordStates()).toEqual(['waiting']);
    }
  );
});

const git = (cwd: string, ...args: string[]): void => {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd, stdio: 'ignore'}
  );
};

/**
 * Makes the host's repository a git repository and adds a worktree of it, with the same link to the server, and
 * makes that worktree the repository the containers are started on. Gives the main checkout.
 */
function startOnAWorktree(): string {
  const main = hostRoot;
  writeFixture(main, '.gitignore', '.lilcaddie/state/\n');
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'add', '.');
  git(main, 'commit', '-q', '-m', 'base');
  const worktree = `${main}-piece`;
  made.push(worktree);
  git(main, 'worktree', 'add', '-q', '-b', 'work/piece', worktree);
  fs.cpSync(
    path.join(main, '.lilcaddie', 'state'),
    path.join(worktree, '.lilcaddie', 'state'),
    {recursive: true}
  );
  hostRoot = worktree;
  return main;
}

describe('a container of a worktree, started before the person agreed to its repository', () => {
  it.each(STARTED)(
    'sends the record of a run that ends in %s, once the person agrees in the main checkout',
    async (_container, start) => {
      // Arrange
      const main = startOnAWorktree();
      mountRepository();
      const seen = nothingSeen();
      const personAgreesInMain = (inside: Inside): void => {
        asHost(inside, () => {
          recordTrust(main);
        });
      };

      // Act
      await start(inContainer(seen, personAgreesInMain));

      // Assert
      expect(received).toEqual([seen.run]);
      expect(containerRecordStates()).toEqual(['sent']);
    }
  );
});

/**
 * Makes the host's repository the first commit of a bare repository with two worktrees, each with the same link to the
 * server, and makes the second worktree the repository the containers are started on. Gives the first worktree.
 */
function startOnABareRepositorysWorktree(): string {
  const source = hostRoot;
  writeFixture(source, '.gitignore', '.lilcaddie/state/\n');
  git(source, 'init', '-q', '-b', 'main');
  git(source, 'add', '.');
  git(source, 'commit', '-q', '-m', 'base');
  const bare = `${source}-bare.git`;
  const one = `${source}-one`;
  const two = `${source}-two`;
  made.push(bare, one, two);
  git(source, 'clone', '-q', '--bare', source, bare);
  git(bare, 'worktree', 'add', '-q', one, 'main');
  git(bare, 'worktree', 'add', '-q', '-b', 'work/piece', two);
  for (const worktree of [one, two]) {
    fs.cpSync(
      path.join(source, '.lilcaddie', 'state'),
      path.join(worktree, '.lilcaddie', 'state'),
      {recursive: true}
    );
  }
  hostRoot = two;
  return one;
}

describe('a container of one worktree of a bare repository, started before the person agreed in another', () => {
  it.each(STARTED)(
    'sends the record of a run that ends in %s, once the person agrees in the other worktree',
    async (_container, start) => {
      // Arrange
      const other = startOnABareRepositorysWorktree();
      mountRepository();
      const seen = nothingSeen();
      const personAgreesInTheOther = (inside: Inside): void => {
        asHost(inside, () => {
          recordTrust(other);
        });
      };

      // Act
      await start(inContainer(seen, personAgreesInTheOther));

      // Assert
      expect(received).toEqual([seen.run]);
      expect(containerRecordStates()).toEqual(['sent']);
    }
  );
});

/** A later time than `NOW`, for a person agreeing again after an earlier agreement. */
const LATER = '2026-03-01T12:00:00.000Z';

/** The checkouts of one repository, each agreed to as it defined things then. */
interface Checkouts {
  readonly main: string;
  readonly worktree: string;
}

/**
 * Makes the host's repository a git repository with a worktree, as `startOnAWorktree` does, and changes the loop
 * the worktree defines, so that the two checkouts define different things.
 */
function twoCheckoutsThatDiffer(): Checkouts {
  const main = startOnAWorktree();
  const worktree = hostRoot;
  writeFixture(worktree, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [{id: 'make', gates: [{type: 'evidence', kind: 'built'}]}],
  });
  return {main, worktree};
}

/** Back on the host after a container stood in for: outside the sandbox, with the host's own home. */
function backOnHost(): void {
  vi.stubEnv(ENV.sandbox, undefined);
  vi.stubEnv(ENV.sandboxHuman, undefined);
  setSandboxProbeForTests(null);
  setSandboxAgreementFolderForTests(null);
  vi.stubEnv(ENV.userHome, hostHome);
  vi.stubEnv(ENV.home, path.join(hostHome, '.lilcaddie'));
}

/** What a container of one checkout did: the run that ended in it, and the states of that checkout's records. */
interface InCheckout {
  readonly run: string | null;
  readonly states: string[];
}

/** Starts a container of the kind `start` starts on `checkout`, as the container sees it at a path of its own. */
async function runInCheckout(
  checkout: string,
  start: (run: Container) => Promise<number>
): Promise<InCheckout> {
  hostRoot = checkout;
  containerRoot = path.join(
    folder('lilcaddie-agreement-container-'),
    'workspace'
  );
  mountRepository();
  const seen = nothingSeen();
  try {
    await start(inContainer(seen));
    return {run: seen.run, states: containerRecordStates()};
  } finally {
    backOnHost();
  }
}

/** Starts a container of the kind `start` starts on each of `checkouts` in turn, and gives what each did. */
async function runInEach(
  checkouts: readonly string[],
  start: (run: Container) => Promise<number>
): Promise<InCheckout[]> {
  const done: InCheckout[] = [];
  for (const checkout of checkouts) {
    done.push(await runInCheckout(checkout, start));
  }
  return done;
}

/** The orders in which a person agrees to the two checkouts: the first is agreed at `NOW`, the second later. */
const ORDERS: ReadonlyArray<
  [string, (checkouts: Checkouts) => readonly [string, string]]
> = [
  ['main checkout', ({main, worktree}) => [main, worktree]],
  ['worktree', ({main, worktree}) => [worktree, main]],
];

describe('two checkouts of one repository that define different things, each agreed to on the host', () => {
  it.each(
    STARTED.flatMap(([container, start]) =>
      ORDERS.map(
        ([first, order]): [
          string,
          string,
          (run: Container) => Promise<number>,
          (checkouts: Checkouts) => readonly [string, string],
        ] => [container, first, start, order]
      )
    )
  )(
    'sends the record of a run that ends in %s of each, where the person agreed to the %s first',
    async (_container, _first, start, order) => {
      // Arrange
      const checkouts = twoCheckoutsThatDiffer();
      const [agreedFirst, agreedSecond] = order(checkouts);
      recordTrust(agreedFirst);
      vi.stubEnv(ENV.now, LATER);
      recordTrust(agreedSecond);

      // Act
      const [inMain, inWorktree] = await runInEach(
        [checkouts.main, checkouts.worktree],
        start
      );

      // Assert
      expect(trustProblem(checkouts.main)).toBeNull();
      expect(trustProblem(checkouts.worktree)).toBeNull();
      expect(received).toEqual([inMain?.run, inWorktree?.run]);
      expect(inMain?.states).toEqual(['sent']);
      expect(inWorktree?.states).toEqual(['sent']);
    }
  );
});

/** Which of the two checkouts the person agreed to, and which they did not. */
const ONE_AGREED: ReadonlyArray<
  [string, (checkouts: Checkouts) => {agreed: string; notAgreed: string}]
> = [
  [
    'main checkout',
    ({main, worktree}) => ({agreed: main, notAgreed: worktree}),
  ],
  ['worktree', ({main, worktree}) => ({agreed: worktree, notAgreed: main})],
];

describe('two checkouts of one repository that define different things, only one agreed to on the host', () => {
  it.each(
    STARTED.flatMap(([container, start]) =>
      ONE_AGREED.map(
        ([which, pick]): [
          string,
          string,
          (run: Container) => Promise<number>,
          (checkouts: Checkouts) => {agreed: string; notAgreed: string},
        ] => [container, which, start, pick]
      )
    )
  )(
    'holds the record of a run that ends in %s only in the checkout not agreed to, where the person agreed to the %s',
    async (_container, _which, start, pick) => {
      // Arrange
      const {agreed, notAgreed} = pick(twoCheckoutsThatDiffer());
      recordTrust(agreed);

      // Act
      const [inAgreed, inNotAgreed] = await runInEach(
        [agreed, notAgreed],
        start
      );

      // Assert
      expect(trustProblem(notAgreed)).not.toBeNull();
      expect(received).toEqual([inAgreed?.run]);
      expect(inAgreed?.states).toEqual(['sent']);
      expect(inNotAgreed?.states).toEqual(['waiting']);
    }
  );
});
