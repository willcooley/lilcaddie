import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  openProject,
  parseBundle,
  recordTrust,
  type RunBundle,
} from '@lilcaddie/core';
import {
  sandboxBundleDirectory,
  sandboxRunStateVolume,
  type SandboxRunOptions,
} from '@lilcaddie/harness';
import type {WorkId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {
  importOwnRecord,
  takeOwnRecord,
  type DockerEnded,
} from './commands/sandbox.js';

allowLongTests();

const TAG = '2026-12-05t13-11-38-718z';

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-own-record-'));
  clearLilCaddieEnv();
  home = stubHome();
  writeFixture(root, '.lilcaddie/loops/quick.json', {
    name: 'quick',
    phases: [{id: 'do'}],
  });
});

afterEach(async () => {
  await closeClubhouse();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

interface Recorded {
  readonly status: string;
  readonly bundle: string;
}

async function aRun(
  ends: 'completed' | 'escalated' | 'aborted'
): Promise<Recorded> {
  const session = openProject(root, {actor: 'test'});
  try {
    const run = session.engine.startRun('quick', {goal: 'Do it'});
    if (ends === 'completed') await session.engine.advance();
    if (ends === 'aborted') session.engine.abort();
    return {
      status: JSON.stringify({
        run: {
          id: run.id,
          loop: 'quick',
          status: ends,
          reason:
            ends === 'escalated' ? 'This phase needs human approval.' : null,
        },
        pendingDecisions: [],
      }),
      bundle: JSON.stringify(session.engine.exportBundle(run.id)),
    };
  } finally {
    session.close();
  }
}

function sandbox(answers: {
  readonly status: Partial<DockerEnded>;
  readonly bundle?: Partial<DockerEnded>;
  readonly removal?: Partial<DockerEnded>;
}): {
  readonly asked: string[][];
  readonly said: string[];
  err(text: string): void;
  docker(args: readonly string[]): Promise<DockerEnded>;
} {
  const asked: string[][] = [];
  const said: string[] = [];
  const ended = (answer: Partial<DockerEnded> = {}): DockerEnded => ({
    code: EXIT_OK,
    out: '',
    err: '',
    ...answer,
  });
  return {
    asked,
    said,
    err: text => said.push(text),
    docker: args => {
      asked.push([...args]);
      if (args[0] === 'volume') return Promise.resolve(ended(answers.removal));
      return Promise.resolve(
        ended(
          args.join(' ').includes('bundle export')
            ? answers.bundle
            : answers.status
        )
      );
    },
  };
}

function take(
  docker: ReturnType<typeof sandbox>
): ReturnType<typeof takeOwnRecord> {
  const onCopy: SandboxRunOptions = {
    root: path.join(root, 'copy'),
    command: ['true'],
    state: 'volume',
    recordOf: root,
    ownRecord: TAG,
  };
  return takeOwnRecord(
    docker,
    args => docker.docker(args),
    onCopy,
    root,
    sandboxRunStateVolume(root, TAG),
    () => Promise.resolve()
  );
}

const removals = (docker: ReturnType<typeof sandbox>): string[][] =>
  docker.asked.filter(args => args[0] === 'volume');

describe('what a run that had a record of its own leaves when it ends', () => {
  it('brings back the bundle of a run that completed, keeps it, and removes the run’s record', async () => {
    const run = await aRun('completed');
    const docker = sandbox({
      status: {out: run.status},
      bundle: {out: run.bundle},
    });

    const left = await take(docker);

    expect(left.bundle?.run.status).toBe('completed');
    expect(left).toMatchObject({waits: null, removed: true});
    const kept = fs.readdirSync(sandboxBundleDirectory());
    expect(kept).toHaveLength(1);
    expect(
      fs.readFileSync(
        path.join(sandboxBundleDirectory(), kept[0] ?? ''),
        'utf8'
      )
    ).toBe(run.bundle);
    expect(docker.said[0]).toMatch(/\(completed, \d+ event\(s\)\) is kept in/);
    expect(removals(docker)).toEqual([
      ['volume', 'rm', sandboxRunStateVolume(root, TAG)],
    ]);
    expect(docker.said.join('\n')).not.toMatch(/did not complete/);
  });

  it('keeps the record of a run that stopped for a person, and says which run waits and why', async () => {
    const run = await aRun('escalated');
    const docker = sandbox({
      status: {out: run.status},
      bundle: {out: run.bundle},
    });

    const left = await take(docker);

    expect(left.bundle?.run.status).not.toBe('completed');
    expect(left.removed).toBe(false);
    expect(left.waits).toMatchObject({
      id: left.bundle?.run.id,
      loop: 'quick',
      status: 'escalated',
      reason: 'This phase needs human approval.',
    });
    expect(removals(docker)).toEqual([]);
    expect(docker.said.join('\n')).toMatch(
      /has stopped and waits for you: This phase needs/
    );
  });

  it('removes the record of a run that ended without completing: its bundle is what is kept of it', async () => {
    const run = await aRun('aborted');
    const docker = sandbox({
      status: {out: run.status},
      bundle: {out: run.bundle},
    });

    const left = await take(docker);

    expect(left.bundle?.run.status).toBe('aborted');
    expect(left).toMatchObject({waits: null, removed: true});
    expect(removals(docker)).toHaveLength(1);
    expect(fs.readdirSync(sandboxBundleDirectory())).toHaveLength(1);
  });

  it('removes a record nothing was written to', async () => {
    const docker = sandbox({status: {out: ''}});

    const left = await take(docker);

    expect(left.bundle).toBeNull();
    expect(removals(docker)).toHaveLength(1);
    expect(docker.said).toEqual([]);
  });

  it('removes a record that has a database and no run, and says its notes go with it', async () => {
    const docker = sandbox({
      status: {out: JSON.stringify({run: null, pendingDecisions: []})},
    });

    const left = await take(docker);

    expect(left).toMatchObject({bundle: null, waits: null, removed: true});
    expect(removals(docker)).toHaveLength(1);
    expect(docker.said.join(' ')).toMatch(/no run was started/);
  });

  it('keeps the record, and says why, when the sandbox could not write the bundle', async () => {
    const run = await aRun('completed');
    const docker = sandbox({
      status: {out: run.status},
      bundle: {code: EXIT_ERROR, err: 'no space left on device\n'},
    });

    const left = await take(docker);

    expect(left.bundle).toBeNull();
    expect(removals(docker)).toEqual([]);
    expect(docker.said[0]).toMatch(
      /was not brought back: the sandbox could not write it \(no space left on device\)/
    );
    expect(fs.existsSync(sandboxBundleDirectory())).toBe(false);
  });

  it('takes what the sandbox printed as data: a bundle that is not one is not kept, and the record stays', async () => {
    const run = await aRun('completed');
    const docker = sandbox({
      status: {out: run.status},
      bundle: {out: '{"format":"something-else"}'},
    });

    const left = await take(docker);

    expect(left.bundle).toBeNull();
    expect(removals(docker)).toEqual([]);
    expect(docker.said[0]).toMatch(/was not brought back/);
    expect(fs.existsSync(sandboxBundleDirectory())).toBe(false);
  });

  it('keeps the record when Docker could not be asked where the run stands', async () => {
    const docker = sandbox({
      status: {code: EXIT_ERROR, out: '', err: 'the input device is not a TTY'},
    });

    const left = await take(docker);

    expect(left.bundle).toBeNull();
    expect(removals(docker)).toEqual([]);
    expect(docker.said.join('\n')).toMatch(/that record is kept/);
    expect(docker.said[0]).toMatch(
      /could not be asked where its run stands: the input device is not a TTY/
    );
  });

  it('says so when the record of a completed run could not be removed', async () => {
    const run = await aRun('completed');
    const docker = sandbox({
      status: {out: run.status},
      bundle: {out: run.bundle},
      removal: {code: EXIT_ERROR, err: 'volume is in use'},
    });

    await take(docker);

    expect(docker.said.at(-1)).toMatch(/could not be removed/);
  });
});

describe('asking a run’s own record where its run stands', () => {
  it('asks again where Docker did not answer, so that a run that waits is still noted', async () => {
    const stopped = await aRun('escalated');
    const docker = sandbox({
      status: {out: stopped.status},
      bundle: {out: stopped.bundle},
    });
    let asks = 0;
    const flaky = {
      ...docker,
      docker: (args: readonly string[]): Promise<DockerEnded> => {
        const status =
          args[0] !== 'volume' && !args.join(' ').includes('bundle export');
        if (status) asks += 1;
        return status && asks === 1
          ? Promise.resolve({
              code: EXIT_ERROR,
              out: '',
              err: 'the daemon is busy',
            })
          : docker.docker(args);
      },
    };

    const left = await take(flaky);

    expect(asks).toBe(2);
    expect(left.waits).toMatchObject({status: 'escalated'});
    expect(docker.said.join('\n')).not.toMatch(/could not be asked/);
  });

  it('gives up after three tries, keeps the record, and says a waiting run is not listed', async () => {
    const docker = sandbox({
      status: {code: EXIT_ERROR, out: '', err: 'the daemon is gone'},
    });

    const left = await take(docker);

    expect(docker.asked).toHaveLength(3);
    expect(left).toEqual({bundle: null, waits: null, removed: false});
    expect(docker.said.join('\n')).toMatch(
      /could not be read after 3 tries.*not listed by `lilcaddie sandbox kept`/s
    );
  });
});

/** A stand-in for the organisation's server, which links any code and takes any record; null where none runs. */
let clubhouse: http.Server | null = null;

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

/** Links the repository to the stand-in at the level "results", and a person agrees to its files. */
async function linkedRepository(): Promise<void> {
  const server = http.createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      response.writeHead(200, {'content-type': 'application/json'});
      response.end(
        request.url === '/api/records'
          ? '{"mark":"signed"}'
          : '{"checkout":"c1","repository":"shop"}'
      );
    });
  });
  clubhouse = server;
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const bound = server.address();
  const address = `http://127.0.0.1:${typeof bound === 'object' && bound !== null ? bound.port : 0}`;
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    await session.engine.linkCheckout({server: address, code: 'A'.repeat(22)});
    session.engine.setForwardLevel('results');
  } finally {
    session.close();
  }
  recordTrust(root);
}

/** The bundle of a run that completed on a record of its own, kept apart from the repository's, as it comes back. */
async function broughtBack(): Promise<RunBundle> {
  const own = fs.mkdtempSync(
    path.join(os.tmpdir(), 'lilcaddie-own-record-run-')
  );
  try {
    writeFixture(own, '.lilcaddie/loops/quick.json', {
      name: 'quick',
      phases: [{id: 'do'}],
    });
    const session = openProject(own, {actor: 'test'});
    try {
      const run = session.engine.startRun('quick', {goal: 'Do it'});
      await session.engine.advance();
      return parseBundle(JSON.stringify(session.engine.exportBundle(run.id)));
    } finally {
      session.close();
    }
  } finally {
    fs.rmSync(own, {recursive: true, force: true});
  }
}

/** The run and state of each record the repository holds to send. */
function recordsToSend(): Array<{run: string; state: string}> {
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    return session.engine.sentRecords().map(({run, state}) => ({run, state}));
  } finally {
    session.close();
  }
}

/** Adds a piece of work to the repository's queue, dropped where `dropped`, and gives its id. */
function work(dropped: boolean): WorkId {
  const session = openProject(root, {actor: 'cli:chris'});
  try {
    const item = session.engine.addWork({goal: 'Do it'});
    if (dropped) session.engine.dropWork(item.id);
    return item.id;
  } finally {
    session.close();
  }
}

describe('a run that had a record of its own, noted in the repository’s record', () => {
  it('has its record queued to be sent, where the repository is linked', async () => {
    // Arrange
    await linkedRepository();
    const bundle = await broughtBack();
    const said: string[] = [];

    // Act
    importOwnRecord({err: text => said.push(text)}, root, bundle);

    // Assert
    expect(recordsToSend()).toEqual([{run: bundle.run.id, state: 'waiting'}]);
  });

  it('has its record queued, where its work is marked done on it', async () => {
    // Arrange
    await linkedRepository();
    const bundle = await broughtBack();
    const item = work(false);
    const said: string[] = [];

    // Act
    importOwnRecord({err: text => said.push(text)}, root, bundle, item);

    // Assert
    expect(recordsToSend()).toEqual([{run: bundle.run.id, state: 'waiting'}]);
  });

  it('has its record queued, where its work could not be marked done on it', async () => {
    // Arrange
    await linkedRepository();
    const bundle = await broughtBack();
    const item = work(true);
    const said: string[] = [];

    // Act
    importOwnRecord({err: text => said.push(text)}, root, bundle, item);

    // Assert
    expect(said.join('\n')).toContain('was not marked done on it');
    expect(recordsToSend()).toEqual([{run: bundle.run.id, state: 'waiting'}]);
  });
});

/** The ways a run that had a record of its own is noted: on its own, or as proof of a piece of work, done or dropped. */
const NOTED: ReadonlyArray<[string, () => WorkId | null]> = [
  ['on its own', () => null],
  ['for work it is marked done on', () => work(false)],
  ['for work that could not be marked done on it', () => work(true)],
];

describe('what is said of the record of a run that had a record of its own, once it is noted', () => {
  it.each(NOTED)(
    'says, of a run noted %s, that its record waits to be sent at the next send, or with `lilcaddie clubhouse send`, where the repository is linked',
    async (_noted, forWork) => {
      // Arrange
      await linkedRepository();
      const bundle = await broughtBack();
      const item = forWork();
      const said: string[] = [];

      // Act
      importOwnRecord({err: text => said.push(text)}, root, bundle, item);

      // Assert
      const text = said.join('\n');
      expect(text).toContain(`run ${bundle.run.id} is noted`);
      expect(text).toContain('Its record waits to be sent');
      expect(text).toContain('at the next send');
      expect(text).toContain('lilcaddie clubhouse send');
    }
  );

  it.each(NOTED)(
    'says nothing of sending a run noted %s, where the repository is not linked',
    async (_noted, forWork) => {
      // Arrange
      recordTrust(root);
      const bundle = await broughtBack();
      const item = forWork();
      const said: string[] = [];

      // Act
      importOwnRecord({err: text => said.push(text)}, root, bundle, item);

      // Assert
      const text = said.join('\n');
      expect(text).toContain(`run ${bundle.run.id} is noted`);
      expect(text).not.toMatch(/send|sent/i);
      expect(recordsToSend()).toEqual([]);
    }
  );
});
