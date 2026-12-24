import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {readDefinitions, type Definitions} from '@lilcaddie/core';
import {isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {actingView, perform} from './act.js';

allowLongTests();

const LOOP = '.lilcaddie/loops/release.json';
const recordSchema = z.object({
  repositories: z.record(z.string(), z.object({digest: z.string()})),
});

const loopRunning = (run: string): string =>
  JSON.stringify({
    name: 'release',
    phases: [{id: 'ship', gates: [{type: 'command', run}]}],
  });
const FIRST = loopRunning('echo first');
const SECOND = loopRunning('echo second');

let root: string;
let home: string;
let digests: {readonly first: string; readonly second: string};

beforeEach(() => {
  clearLilCaddieEnv();
  home = stubHome();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-act-shown-'));
  writeFixture(root, LOOP, SECOND);
  const second = readDefinitions(root).digest;
  writeFixture(root, LOOP, FIRST);
  digests = {first: readDefinitions(root).digest, second};
});

afterEach(() => {
  readAsItIs();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

/** Does `wasRead` after each time the file of the loop is read. */
function afterEachReading(wasRead: () => void): void {
  const absolute = path.join(root, LOOP);
  const {readFileSync, openSync, closeSync} = fs;
  const opened = new Set<number>();
  const isIt = (where: unknown): boolean =>
    typeof where === 'string' && path.relative(absolute, where) === '';
  vi.spyOn(fs, 'readFileSync').mockImplementation((where, options) => {
    const content = readFileSync(where, options);
    if (isIt(where)) wasRead();
    return content;
  });
  vi.spyOn(fs, 'openSync').mockImplementation((where, flags, mode) => {
    const descriptor = openSync(where, flags, mode);
    if (isIt(where)) opened.add(descriptor);
    return descriptor;
  });
  vi.spyOn(fs, 'closeSync').mockImplementation(descriptor => {
    closeSync(descriptor);
    if (opened.delete(descriptor)) wasRead();
  });
  syncBuiltinESMExports();
}

/** Has the disk hold the two loops by turns: after each time the file is read, the other one is there. */
function changedBetweenReadings(): void {
  let isFirst = true;
  afterEachReading(() => {
    isFirst = !isFirst;
    writeFixture(root, LOOP, isFirst ? FIRST : SECOND);
  });
}

/** Has the disk hold the first loop until its file was read so many times, and the second one from then on. */
function changedOnceAfter(readings: number): void {
  let count = 0;
  afterEachReading(() => {
    count += 1;
    if (count === readings) writeFixture(root, LOOP, SECOND);
  });
}

function readAsItIs(): void {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
}

/** The digests kept for the repository; none where nothing was recorded. */
function digestsKept(): string[] {
  const file = path.join(home, '.lilcaddie', 'trusted.json');
  if (!fs.existsSync(file)) return [];
  const {repositories} = recordSchema.parse(
    JSON.parse(fs.readFileSync(file, 'utf8'))
  );
  return Object.entries(repositories)
    .filter(([key]) => !key.startsWith('commands:'))
    .map(([, agreed]) => agreed.digest);
}

describe('definitions that change while the page asks about them', () => {
  it('are listed with the digest of the ones listed, and no other', () => {
    // Arrange: the file changes once, after a reading of it that is another one each time.
    const readings = [1, 2, 3, 4, 5, 6];

    // Act
    const shown = readings.map(count => {
      readAsItIs();
      writeFixture(root, LOOP, FIRST);
      changedOnceAfter(count);
      const {trust} = actingView(root, true);
      return {digest: trust?.digest, wouldRun: trust?.wouldRun};
    });

    // Assert
    const first = {
      digest: digests.first,
      wouldRun: ['release / ship: runs `echo first`'],
    };
    const second = {
      digest: digests.second,
      wouldRun: ['release / ship: runs `echo second`'],
    };
    const ofOneReading = shown.map(({wouldRun}) =>
      wouldRun?.[0] === first.wouldRun[0] ? first : second
    );
    expect(shown).toEqual(ofOneReading);
    // It changed before what is shown was read, and after it.
    expect([shown.at(0), shown.at(-1)]).toEqual([second, first]);
  });

  it('are never agreed to in place of the ones the page showed', async () => {
    // Arrange
    changedBetweenReadings();
    let refused: string | null = null;

    // Act
    try {
      await perform(
        root,
        {by: 'pat'},
        {action: 'trust', digest: digests.first}
      );
    } catch (error) {
      refused = isLilCaddieError(error) ? error.code : String(error);
    }

    // Assert
    expect({refused, kept: digestsKept()}).toEqual(
      refused === null
        ? {refused: null, kept: [digests.first]}
        : {refused: 'E_DRIFT', kept: []}
    );
  });

  it('are given, as they were agreed to, to what is done after the agreement', async () => {
    // Arrange: agreeing reads the first loop twice, and the disk has the second one from then on.
    changedOnceAfter(2);
    const given: Array<{root: string; digest: string | undefined}> = [];
    const agreed = (at: string, definitions?: Definitions): null => {
      given.push({root: at, digest: definitions?.digest});
      return null;
    };

    // Act
    await perform(
      root,
      {by: 'pat', agreed},
      {action: 'trust', digest: digests.first}
    );

    // Assert
    expect(given).toEqual([{root, digest: digests.first}]);
  });

  it('are refused with what the engine said of them as the reason', async () => {
    // Arrange
    writeFixture(root, LOOP, SECOND);
    let refused: unknown = null;

    // Act
    try {
      await perform(
        root,
        {by: 'pat'},
        {action: 'trust', digest: digests.first}
      );
    } catch (error) {
      refused = error;
    }

    // Assert
    expect(String(refused)).toContain('has changed since the page showed it');
    const reason = refused instanceof Error ? refused.cause : null;
    expect(isLilCaddieError(reason, 'E_DRIFT')).toBe(true);
    expect(String(reason)).not.toContain('since the page showed it');
  });
});

describe('definitions of which a file can no longer be read', () => {
  it('are refused for that reason, and not as changed since the page showed them', async () => {
    // Arrange
    const absolute = path.join(root, LOOP);
    const {readFileSync} = fs;
    vi.spyOn(fs, 'readFileSync').mockImplementation((where, options) => {
      if (typeof where === 'string' && path.relative(absolute, where) === '') {
        throw Object.assign(new Error('EACCES: permission denied'), {
          code: 'EACCES',
        });
      }
      return readFileSync(where, options);
    });
    syncBuiltinESMExports();
    let refused: unknown = null;

    // Act
    try {
      await perform(
        root,
        {by: 'pat'},
        {action: 'trust', digest: digests.first}
      );
    } catch (error) {
      refused = error;
    }

    // Assert
    expect(String(refused)).toContain(`${LOOP} of ${root} cannot be read`);
    expect(String(refused)).not.toContain('since the page showed it');
    expect(isLilCaddieError(refused, 'E_STORE')).toBe(true);
    expect(digestsKept()).toEqual([]);
  });
});
