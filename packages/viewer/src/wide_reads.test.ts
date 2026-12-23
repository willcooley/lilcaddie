import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type * as workerThreads from 'node:worker_threads';

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {errorChain, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {fleetView} from './fleet.js';
import {startWideReads, type WideReads} from './wide_reads.js';

/** The threads that were started, and whether the machine has room for another. */
const threads = vi.hoisted(() => ({
  started: new Array<workerThreads.Worker>(),
  hasRoom: true,
}));
vi.mock('node:worker_threads', async importOriginal => {
  const original = await importOriginal<typeof workerThreads>();
  return {
    ...original,
    Worker: class extends original.Worker {
      constructor(
        ...given: ConstructorParameters<typeof workerThreads.Worker>
      ) {
        if (!threads.hasRoom) throw new Error('No room for a thread.');
        super(...given);
        threads.started.push(this);
      }
    },
  };
});

allowLongTests();

const LISTEN = "import {parentPort} from 'node:worker_threads';\n";

let root: string;
let home: string;
let reads: WideReads | undefined;

beforeEach(() => {
  clearLilCaddieEnv();
  threads.started.length = 0;
  threads.hasRoom = true;
  home = stubHome();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-wide-'));
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(async () => {
  await reads?.close();
  reads = undefined;
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const thrownAsync = (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => null,
    (error: unknown) => error
  );

/** Why a read was refused, or that nothing became of it within a second of when it should have. */
const refusalSoon = (refusal: Promise<unknown>): Promise<unknown> => {
  let giveUp: NodeJS.Timeout | undefined;
  const waiting = new Promise<string>(resolve => {
    giveUp = setTimeout(resolve, 1_000, 'still waiting');
  });
  return Promise.race([refusal, waiting]).finally(() => {
    clearTimeout(giveUp);
  });
};

/** A stand-in for the thread that reads, to have it fail in a chosen way. */
function script(body: string): string {
  writeFixture(root, 'reader.mjs', LISTEN + body);
  return path.join(root, 'reader.mjs');
}

describe('a view across checkouts', () => {
  it('is the one its own function gives', async () => {
    // Arrange
    reads = startWideReads();
    const expected = fleetView(root);

    // Act
    const view = await reads.read({view: 'fleet', root});

    // Assert
    expect(view).toMatchObject({
      agents: expected.agents,
      truncated: expected.truncated,
    });
  });

  it('is refused with the code, the words and the hint of what refused it', async () => {
    // Arrange
    reads = startWideReads({
      script: script(
        "parentPort.on('message', ({id}) => parentPort.postMessage({id, ok: false, code: 'E_NOT_FOUND', message: 'No such checkout.', hint: 'Choose another.'}));"
      ),
    });

    // Act
    const refused = await thrownAsync(reads.read({view: 'fleet', root}));

    // Assert
    expect(isLilCaddieError(refused, 'E_NOT_FOUND')).toBe(true);
    expect(refused).toMatchObject({
      message: 'No such checkout.\n→ Choose another.',
      hint: 'Choose another.',
    });
  });

  it('is refused where the reading stops half way, and the next one is read again', async () => {
    // Arrange
    reads = startWideReads({
      script: script(
        [
          "import * as fs from 'node:fs';",
          "const mark = new URL('./stopped', import.meta.url);",
          "parentPort.on('message', ({id}) => {",
          '  if (fs.existsSync(mark)) {',
          "    parentPort.postMessage({id, ok: true, view: 'read'});",
          '    return;',
          '  }',
          "  fs.writeFileSync(mark, '');",
          '  process.exit(3);',
          '});',
        ].join('\n')
      ),
    });

    // Act
    const stopped = await thrownAsync(reads.read({view: 'usage', root}));

    // Assert
    expect(isLilCaddieError(stopped, 'E_STORE')).toBe(true);
    expect(await reads.read({view: 'usage', root})).toBe('read');
  });

  it('is refused once it has taken as long as it may', async () => {
    // Arrange
    reads = startWideReads({
      script: script("parentPort.on('message', () => undefined);"),
      limitMs: 200,
    });

    // Act
    const late = await thrownAsync(reads.read({view: 'usage', root}));

    // Assert
    expect(isLilCaddieError(late, 'E_STORE')).toBe(true);
    expect(String(late)).toContain(
      'The checkouts were not read within 0.2 seconds.\n→ '
    );
  });

  it('is refused with what the thread stopped of as the reason', async () => {
    // Arrange
    reads = startWideReads({
      script: script(
        "parentPort.on('message', () => { throw new Error('The disk is gone.'); });"
      ),
    });

    // Act
    const stopped = await thrownAsync(reads.read({view: 'usage', root}));

    // Assert
    expect(isLilCaddieError(stopped, 'E_STORE')).toBe(true);
    expect(errorChain(stopped)).toContain(
      'The thread that reads the checkouts stopped before it answered.'
    );
    expect(errorChain(stopped)).toContain('The disk is gone.');
  });

  it('is refused where what the thread answered cannot be taken apart here', async () => {
    // Arrange: the platform tells of such an answer with this event, and gives no message.
    reads = startWideReads({
      script: script("parentPort.on('message', () => undefined);"),
    });
    const reading = thrownAsync(reads.read({view: 'usage', root}));

    // Act
    threads.started[0]?.emit('messageerror', new Error('Not a message.'));

    // Assert
    const refused = await refusalSoon(reading);
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(errorChain(refused)).toContain('Not a message.');
  });

  it('is refused where the thread answers another question than the one it was asked', async () => {
    // Arrange
    reads = startWideReads({
      script: script(
        "parentPort.on('message', ({id}) => parentPort.postMessage({id: id + 1, ok: true, view: 'of another'}));"
      ),
    });

    // Act
    const refused = await thrownAsync(reads.read({view: 'usage', root}));

    // Assert
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(String(refused)).toContain(
      'The thread that reads the checkouts stopped before it answered.'
    );
  });

  it('is refused when the viewer closes, and none is read after that', async () => {
    // Arrange
    reads = startWideReads({
      script: script("parentPort.on('message', () => undefined);"),
    });
    const waiting = thrownAsync(reads.read({view: 'usage', root}));

    // Act
    await reads.close();

    // Assert
    expect(isLilCaddieError(await waiting, 'E_STORE')).toBe(true);
    const after = await thrownAsync(reads.read({view: 'usage', root}));
    expect(isLilCaddieError(after, 'E_STORE')).toBe(true);
  });
});

describe('the views waiting for the thread', () => {
  /** A thread that takes a moment over each view, and answers with all it has begun and ended until then. */
  const SLOW_READER = [
    'const did = [];',
    "parentPort.on('message', ({id, ask}) => {",
    '  did.push(`began ${ask.view}`);',
    '  setTimeout(() => {',
    '    did.push(`ended ${ask.view}`);',
    '    parentPort.postMessage({id, ok: true, view: [...did]});',
    '  }, 50);',
    '});',
  ].join('\n');

  it('are read one at a time, in the order they were asked for', async () => {
    // Arrange
    const reading = startWideReads({script: script(SLOW_READER)});
    reads = reading;

    // Act
    const views = await Promise.all([
      reading.read({view: 'usage', root}),
      reading.read({view: 'fleet', root}),
      reading.read({view: 'applications', root}),
    ]);

    // Assert
    expect(views).toEqual([
      ['began usage', 'ended usage'],
      ['began usage', 'ended usage', 'began fleet', 'ended fleet'],
      [
        'began usage',
        'ended usage',
        'began fleet',
        'ended fleet',
        'began applications',
        'ended applications',
      ],
    ]);
  });

  it('are read once for all who ask the same before the reading begins', async () => {
    // Arrange
    const reading = startWideReads({script: script(SLOW_READER)});
    reads = reading;

    // Act
    const [, first, second] = await Promise.all([
      reading.read({view: 'usage', root}),
      reading.read({view: 'fleet', root}),
      reading.read({view: 'fleet', root}),
    ]);

    // Assert
    const once = ['began usage', 'ended usage', 'began fleet', 'ended fleet'];
    expect(first).toEqual(once);
    expect(second).toEqual(once);
  });

  it('are read again for one who asks once the reading has begun, for what may have changed since', async () => {
    // Arrange
    const reading = startWideReads({script: script(SLOW_READER)});
    reads = reading;

    // Act
    const [begun, after] = await Promise.all([
      reading.read({view: 'usage', root}),
      reading.read({view: 'usage', root}),
    ]);

    // Assert
    expect(begun).toEqual(['began usage', 'ended usage']);
    expect(after).toEqual([
      'began usage',
      'ended usage',
      'began usage',
      'ended usage',
    ]);
  });

  it('are kept apart where they are of different checkouts', async () => {
    // Arrange
    const reading = startWideReads({
      script: script(
        "parentPort.on('message', ({id, ask}) => parentPort.postMessage({id, ok: true, view: ask.checkout ?? 'root'}));"
      ),
    });
    reads = reading;

    // Act
    const views = await Promise.all([
      reading.read({view: 'usage', root}),
      reading.read({view: 'work', root, checkout: null}),
      reading.read({view: 'work', root, checkout: 'aaaaaaaaaaaa'}),
      reading.read({view: 'work', root, checkout: 'bbbbbbbbbbbb'}),
    ]);

    // Assert
    expect(views).toEqual(['root', 'root', 'aaaaaaaaaaaa', 'bbbbbbbbbbbb']);
  });

  it('are read in the next thread where the one before them takes too long, which alone is refused', async () => {
    // Arrange
    const reading = startWideReads({
      script: script(
        [
          "parentPort.on('message', ({id, ask}) => {",
          "  if (ask.view === 'usage') return;",
          '  parentPort.postMessage({id, ok: true, view: `read ${ask.view}`});',
          '});',
        ].join('\n')
      ),
      limitMs: 2_000,
    });
    reads = reading;

    // Act
    const [late, ...behind] = await Promise.all([
      thrownAsync(reading.read({view: 'usage', root})),
      reading.read({view: 'fleet', root}).catch(String),
      reading.read({view: 'applications', root}).catch(String),
    ]);

    // Assert
    expect(isLilCaddieError(late, 'E_STORE')).toBe(true);
    expect(String(late)).toContain(
      'The checkouts were not read within 2 seconds.'
    );
    expect(behind).toEqual(['read fleet', 'read applications']);
  });

  /** A thread that dies of the views in `deadly`, and answers any other. */
  const dyingOf = (...deadly: readonly string[]): string =>
    [
      "import * as fs from 'node:fs';",
      "import {threadId} from 'node:worker_threads';",
      "const threads = new URL('./threads/', import.meta.url);",
      'fs.mkdirSync(threads, {recursive: true});',
      "fs.writeFileSync(new URL(String(threadId), threads), '');",
      "parentPort.on('message', ({id, ask}) => {",
      `  if (${JSON.stringify(deadly)}.includes(ask.view)) process.exit(3);`,
      '  parentPort.postMessage({id, ok: true, view: `read ${ask.view}`});',
      '});',
    ].join('\n');
  const STOPPED =
    'The thread that reads the checkouts stopped before it answered.';

  it('are read in the next thread where the one before them has its thread die, which alone is refused', async () => {
    // Arrange
    const reading = startWideReads({script: script(dyingOf('usage'))});
    reads = reading;

    // Act
    const [died, ...behind] = await Promise.all([
      thrownAsync(reading.read({view: 'usage', root})),
      reading.read({view: 'fleet', root}).catch(String),
      reading.read({view: 'applications', root}).catch(String),
    ]);

    // Assert
    expect(isLilCaddieError(died, 'E_STORE')).toBe(true);
    expect(String(died)).toContain(STOPPED);
    expect(behind).toEqual(['read fleet', 'read applications']);
  });

  it('are refused once a second thread has died before them, and one asked for after that is read', async () => {
    // Arrange: the last would be read by a third thread.
    const reading = startWideReads({script: script(dyingOf('usage', 'fleet'))});
    reads = reading;

    // Act
    const refused = await Promise.all([
      thrownAsync(reading.read({view: 'usage', root})),
      thrownAsync(reading.read({view: 'fleet', root})),
      thrownAsync(reading.read({view: 'applications', root})),
    ]);

    // Assert
    expect(refused.map(error => isLilCaddieError(error, 'E_STORE'))).toEqual([
      true,
      true,
      true,
    ]);
    expect(String(refused[2])).toContain(STOPPED);
    expect(fs.readdirSync(path.join(root, 'threads'))).toHaveLength(2);
    expect(await reading.read({view: 'applications', root})).toBe(
      'read applications'
    );
  });

  it('are all refused where the next thread cannot be started', async () => {
    // Arrange: the first thread dies of the first view, and there is no room for a second one.
    const reading = startWideReads({script: script(dyingOf('usage'))});
    reads = reading;
    const died = thrownAsync(reading.read({view: 'usage', root}));
    const behind = [
      thrownAsync(reading.read({view: 'fleet', root})),
      thrownAsync(reading.read({view: 'applications', root})),
    ];
    threads.hasRoom = false;

    // Act
    await died;

    // Assert
    const told: unknown = expect.stringContaining(
      'The thread that reads the checkouts could not be started.'
    );
    expect(await Promise.all(behind.map(refusalSoon))).toMatchObject([
      {code: 'E_STORE', message: told},
      {code: 'E_STORE', message: told},
    ]);
  });

  it('are refused with the one before them where their time counts from when they were asked for', async () => {
    // Arrange: the first is never answered, and the second would be at once.
    const reading = startWideReads({
      script: script(
        [
          "parentPort.on('message', ({id, ask}) => {",
          "  if (ask.view === 'usage') return;",
          '  parentPort.postMessage({id, ok: true, view: `read ${ask.view}`});',
          '});',
        ].join('\n')
      ),
      limitMs: 1_000,
      limitFrom: 'asked',
    });
    reads = reading;

    // Act
    const late = await Promise.all([
      thrownAsync(reading.read({view: 'usage', root})),
      thrownAsync(reading.read({view: 'fleet', root})),
    ]);

    // Assert
    expect(late.map(error => isLilCaddieError(error, 'E_STORE'))).toEqual([
      true,
      true,
    ]);
    expect(String(late[1])).toContain(
      'The checkouts were not read within 1 seconds.'
    );
  });

  it('are all refused when the viewer closes, begun or not', async () => {
    // Arrange
    const reading = startWideReads({
      script: script("parentPort.on('message', () => undefined);"),
    });
    reads = reading;
    const waiting = Promise.all([
      thrownAsync(reading.read({view: 'usage', root})),
      thrownAsync(reading.read({view: 'fleet', root})),
    ]);

    // Act
    await reading.close();

    // Assert
    const told =
      'The viewer closed before the checkouts were read.\n→ Start it again with `lilcaddie view`.';
    expect(await waiting).toMatchObject([{message: told}, {message: told}]);
  });
});
