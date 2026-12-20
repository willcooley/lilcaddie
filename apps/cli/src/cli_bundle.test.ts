import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, parseBundle, recordTrust} from '@lilcaddie/core';
import type {RunId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

const LOOP = {
  name: 'ship',
  phases: [
    {id: 'build', gates: [{type: 'evidence', kind: 'built'}]},
    {id: 'ship', gates: [{type: 'approval'}]},
  ],
};

/** The checkout a run is done and exported in. */
let worktree: string;
/** The project that is handed the bundle. */
let main: string;
let home: string;

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  worktree = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-bundle-wt-'));
  main = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-bundle-main-'));
  for (const root of [worktree, main]) {
    writeFixture(root, '.lilcaddie/loops/ship.json', LOOP);
  }
});

afterEach(async () => {
  await closeClubhouse();
  vi.unstubAllEnvs();
  for (const folder of [worktree, main, home]) {
    fs.rmSync(folder, {recursive: true, force: true});
  }
});

const inWorktree = (...argv: string[]) => runIn(worktree, argv);
const inMain = (...argv: string[]) => runIn(main, argv);
const asAgentInMain = (...argv: string[]) =>
  runIn(main, argv, undefined, undefined, undefined, true);

const bundleFile = (): string => path.join(main, 'handed-over.json');
const originsFile = (): string => path.join(main, '.lilcaddie', 'origins.json');

/** A run in the worktree that a person approved without a signing key, and that completed. */
async function completedRun(): Promise<RunId> {
  const session = openProject(worktree, {actor: 'cli:chris'});
  try {
    const run = session.engine.startRun('ship', {goal: 'Ship the thing'});
    session.engine.addEvidence({kind: 'built', summary: 'Built it.'});
    await session.engine.advance();
    await session.engine.advance();
    session.engine.approveRun(undefined, {by: 'chris'});
    await session.engine.advance();
    return run.id;
  } finally {
    session.close();
  }
}

/** The completed run's bundle as `lilcaddie bundle export` writes it in the worktree, put where the main project reads it. */
async function sealedBundle(): Promise<void> {
  await inWorktree(
    'bundle',
    'export',
    await completedRun(),
    '--out',
    bundleFile()
  );
}

/** The completed run's bundle with no seal, put where the main project reads it. */
async function unsealedBundle(): Promise<void> {
  const run = await completedRun();
  const session = openProject(worktree, {actor: 'cli:chris'});
  try {
    const bundle = session.engine.exportBundle(run);
    fs.writeFileSync(bundleFile(), JSON.stringify(bundle));
  } finally {
    session.close();
  }
}

function worktreeKey(): string {
  const session = openProject(worktree, {actor: 'cli:chris'});
  try {
    return session.engine.origin().publicKey;
  } finally {
    session.close();
  }
}

/** A stand-in for the organisation's server, which links any code and takes any record; null where none runs. */
let clubhouse: http.Server | null = null;
/** How many records the stand-in was sent. */
let recordsSent = 0;

async function closeClubhouse(): Promise<void> {
  const server = clubhouse;
  clubhouse = null;
  if (server === null) return;
  server.closeAllConnections();
  await new Promise<void>(resolve => {
    server.close(() => {
      resolve();
    });
  });
}

/** Links the main project to the stand-in at the level "results", and a person agrees to its files. */
async function linkedMain(): Promise<void> {
  recordsSent = 0;
  const server = http.createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      response.writeHead(200, {'content-type': 'application/json'});
      if (request.url === '/api/records') {
        recordsSent += 1;
        response.end('{"mark":"signed"}');
        return;
      }
      response.end('{"checkout":"c1","repository":"shop"}');
    });
  });
  clubhouse = server;
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const bound = server.address();
  const address = `http://127.0.0.1:${typeof bound === 'object' && bound !== null ? bound.port : 0}`;
  const session = openProject(main, {actor: 'cli:chris'});
  try {
    await session.engine.linkCheckout({server: address, code: 'A'.repeat(22)});
    session.engine.setForwardLevel('results');
  } finally {
    session.close();
  }
  recordTrust(main);
}

/** The run and state of each record the main project holds to send. */
function mainRecords(): Array<{run: string; state: string}> {
  const session = openProject(main, {actor: 'cli:chris'});
  try {
    return session.engine.sentRecords().map(({run, state}) => ({run, state}));
  } finally {
    session.close();
  }
}

describe('lilcaddie bundle export', () => {
  it('writes the run’s record with the seal of the checkout it was exported in', async () => {
    // Arrange
    const run = await completedRun();

    // Act
    const exported = await inWorktree(
      'bundle',
      'export',
      run,
      '--out',
      bundleFile()
    );

    // Assert
    const written = parseBundle(fs.readFileSync(bundleFile(), 'utf8'));
    expect(exported.code).toBe(EXIT_OK);
    expect(written.run.id).toBe(run);
    expect(written.origin?.checkout).toMatch(/^[0-9a-f]{16,64}$/);
    expect(written.origin?.key).toBe(worktreeKey());
  });
});

describe('lilcaddie bundle verify', () => {
  it('exits 2 with --require-origin on a bundle that is not sealed, saying so', async () => {
    // Arrange
    await unsealedBundle();

    // Act
    const verified = await inMain(
      'bundle',
      'verify',
      bundleFile(),
      '--require-origin'
    );

    // Assert
    expect(verified.code).toBe(EXIT_NOT_YET);
    expect(verified.out).toContain('The bundle is not sealed');
  });

  it('exits 2 with --require-origin on a bundle sealed by a checkout that is not enrolled, saying so', async () => {
    // Arrange
    await sealedBundle();

    // Act
    const verified = await inMain(
      'bundle',
      'verify',
      bundleFile(),
      '--require-origin'
    );

    // Assert
    expect(verified.code).toBe(EXIT_NOT_YET);
    expect(verified.out).toContain(
      'sealed by a checkout this project does not know'
    );
  });

  it('exits 0 with --require-origin once the sealing checkout is enrolled, naming it', async () => {
    // Arrange
    await sealedBundle();
    await inMain('bundle', 'enroll', 'laptop', '--', worktreeKey());

    // Act
    const verified = await inMain(
      'bundle',
      'verify',
      bundleFile(),
      '--require-origin'
    );

    // Assert
    expect(verified.code).toBe(EXIT_OK);
    expect(verified.out).toContain('which this project knows as "laptop"');
  });

  it('exits 2 with --require-signed where an approval is not signed and no approver is enrolled', async () => {
    // Arrange
    await sealedBundle();

    // Act
    const verified = await inMain(
      'bundle',
      'verify',
      bundleFile(),
      '--require-signed'
    );

    // Assert
    expect(verified.code).toBe(EXIT_NOT_YET);
    expect(verified.out).toMatch(/approval\.granted\) is not signed/);
  });

  it('exits 0 without --require-signed on the same bundle, saying only consistency was proved', async () => {
    // Arrange
    await sealedBundle();

    // Act
    const verified = await inMain('bundle', 'verify', bundleFile());

    // Assert
    expect(verified.code).toBe(EXIT_OK);
    expect(verified.out).toContain('proved: consistency only.');
  });

  it('says in its --json document what was proved and which checkout sealed the bundle', async () => {
    // Arrange
    await sealedBundle();
    const seal = parseBundle(fs.readFileSync(bundleFile(), 'utf8')).origin;

    // Act
    const verified = await inMain('bundle', 'verify', bundleFile(), '--json');

    // Assert
    expect(verified.code).toBe(EXIT_OK);
    expect(seal?.checkout).toMatch(/^[0-9a-f]{16,64}$/);
    expect(JSON.parse(verified.out) as unknown).toMatchObject({
      schema: 'lilcaddie.bundle/1',
      ok: true,
      signed: 0,
      unsigned: 1,
      proved: 'consistency',
      origin: {checkout: seal?.checkout, known: null},
      problems: [],
    });
  });

  it('says in its --json document that nothing was proved where the bundle does not hold', async () => {
    // Arrange
    await sealedBundle();

    // Act
    const verified = await inMain(
      'bundle',
      'verify',
      bundleFile(),
      '--require-signed',
      '--json'
    );

    // Assert
    expect(verified.code).toBe(EXIT_NOT_YET);
    expect(JSON.parse(verified.out) as unknown).toMatchObject({
      schema: 'lilcaddie.bundle/1',
      ok: false,
      proved: null,
    });
  });
});

describe('lilcaddie bundle origin', () => {
  it('prints this checkout’s id and its public key', async () => {
    // Act
    const printed = await inWorktree('bundle', 'origin');

    // Assert
    expect(printed.code).toBe(EXIT_OK);
    expect(printed.out).toMatch(/^checkout [0-9a-f]{16,64}$/m);
    expect(printed.out).toContain(worktreeKey().trimEnd());
    expect(printed.out).toContain('-----BEGIN PUBLIC KEY-----');
  });
});

describe('lilcaddie bundle enroll', () => {
  it('refuses an agent as a person’s to do, and writes no list of checkouts', async () => {
    // Arrange
    const key = worktreeKey();

    // Act
    const enrolled = await asAgentInMain(
      'bundle',
      'enroll',
      'laptop',
      '--',
      key
    );

    // Assert
    expect(enrolled.code).toBe(EXIT_ERROR);
    expect(enrolled.err).toContain('is for a person');
    expect(fs.existsSync(originsFile())).toBe(false);
  });

  it('enrolls the checkout for a person, and tells them to run lilcaddie trust again', async () => {
    // Arrange
    const key = worktreeKey();

    // Act
    const enrolled = await inMain('bundle', 'enroll', 'laptop', '--', key);

    // Assert
    expect(enrolled.code).toBe(EXIT_OK);
    expect(enrolled.out).toContain('Enrolled that checkout as "laptop"');
    expect(enrolled.out).toContain('lilcaddie trust');
    expect(fs.readFileSync(originsFile(), 'utf8')).toContain('"laptop"');
  });
});

describe('lilcaddie bundle import', () => {
  it('takes in a run done in another checkout without queueing its record, where the project is linked', async () => {
    // Arrange
    await linkedMain();
    await sealedBundle();

    // Act
    const imported = await inMain('bundle', 'import', bundleFile());

    // Assert
    expect(imported.code).toBe(EXIT_OK);
    expect(mainRecords()).toEqual([]);
    expect(recordsSent).toBe(0);
  });
});
