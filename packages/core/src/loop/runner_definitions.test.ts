import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
  writeToFile,
} from '@lilcaddie/testing';

import {recordTrust} from '../project/trust.js';
import {startCommandRunner, type CommandRunner} from './runner.js';

allowLongTests();

const OTHER = 'f'.repeat(64);
const LOOP = '.lilcaddie/loops/work.json';
const AGREED_AT = '2026-12-22T10:00:00.000Z';
/** What a person is to do about anything they have not agreed to. */
const HINT =
  'A person reads what its loops, its gates and the rule check would run, then runs `lilcaddie trust` in their own terminal.';
const NOT_SAID = {
  error:
    'Nothing was run. The sandbox runs an older lilcaddie, which does not say what it loaded.',
  hint: "Build the sandbox's image again.",
};

const loop = (title: string): unknown => ({
  name: 'work',
  description: title,
  phases: [{id: 'do', gates: [{type: 'file', path: 'README.md'}]}],
});

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

let root: string;
let home: string;
const runners: CommandRunner[] = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-runner-defs-'));
  clearLilCaddieEnv();
  home = stubHome();
  vi.stubEnv(ENV.now, AGREED_AT);
  writeFixture(root, LOOP, loop('Agreed'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const runner of runners.splice(0)) await runner.close();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

async function ask(
  what: 'agreement' | 'exec',
  body: Readonly<Record<string, unknown>>,
  requireTrust = true
): Promise<Answer> {
  const runner = await startCommandRunner(root, {requireTrust});
  runners.push(runner);
  const answer = await fetch(`${runner.localAddress}/${what}`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(body),
  });
  return {status: answer.status, body: await answer.json()};
}

/** The refusal in the runner's own words, where its disk no longer holds what was agreed to. */
const changedHere = (): unknown => ({
  error: `Nothing was run. What ${root} defines under .lilcaddie/ has changed since a person agreed to run it (on ${AGREED_AT}).`,
  hint: HINT,
});

const ran = (): boolean => fs.existsSync(path.join(root, 'RAN'));
const COMMAND = writeToFile('RAN', 'yes');

describe('a runner asked about the definitions a sandbox loaded', () => {
  const about = (definitions: string) => ({about: 'definitions', definitions});

  it('says they may be used where they are the ones agreed to, and still there', async () => {
    // Arrange
    const {digest} = recordTrust(root);

    // Act
    const answer = await ask('agreement', about(digest));

    // Assert
    expect(answer).toEqual({status: 200, body: {problem: null}});
  });

  it('says why not where they are others than the ones agreed to', async () => {
    // Arrange
    recordTrust(root);

    // Act
    const answer = await ask('agreement', about(OTHER));

    // Assert
    expect(answer).toMatchObject({
      status: 200,
      body: {
        problem: expect.stringContaining(
          'has changed since a person agreed'
        ) as string,
      },
    });
  });

  it('says why not where the agreed ones were loaded and its own disk now holds others', async () => {
    // Arrange
    const {digest} = recordTrust(root);
    writeFixture(root, LOOP, loop('Changed'));

    // Act
    const answer = await ask('agreement', about(digest));

    // Assert
    expect(answer).toMatchObject({
      status: 200,
      body: {problem: expect.stringMatching(/./) as string},
    });
  });

  it('says why not where nobody agreed to anything', async () => {
    // Arrange
    const {digest} = recordTrust(root);
    fs.rmSync(path.join(home, '.lilcaddie'), {recursive: true});

    // Act
    const answer = await ask('agreement', about(digest));

    // Assert
    expect(answer).toMatchObject({
      status: 200,
      body: {
        problem: expect.stringContaining('Nobody has yet agreed') as string,
      },
    });
  });

  it('says they may be used where it waits for no agreement', async () => {
    // Arrange
    const waitsForNone = false;

    // Act
    const answer = await ask('agreement', about(OTHER), waitsForNone);

    // Assert
    expect(answer).toEqual({status: 200, body: {problem: null}});
  });
});

describe('a runner asked about the project’s own commands', () => {
  it.each([
    ['by name', {about: 'commands'}],
    ['by an empty question, as an older sandbox asks', {}],
  ])('says they may be run once a person agreed: %s', async (_how, body) => {
    // Arrange
    recordTrust(root);

    // Act
    const answer = await ask('agreement', body);

    // Assert
    expect(answer).toEqual({status: 200, body: {problem: null}});
  });

  it.each([
    ['by name', {about: 'commands'}],
    ['by an empty question, as an older sandbox asks', {}],
  ])('says why not where nobody agreed: %s', async (_how, body) => {
    // Arrange
    const nobodyAgreed = body;

    // Act
    const answer = await ask('agreement', nobodyAgreed);

    // Assert
    expect(answer).toMatchObject({
      status: 200,
      body: {
        problem: expect.stringContaining('Nobody has yet agreed') as string,
      },
    });
  });
});

describe('a command sent with the definitions it comes from', () => {
  it('is run where they are the ones agreed to, and still there', async () => {
    // Arrange
    const {digest} = recordTrust(root);

    // Act
    const answer = await ask('exec', {command: COMMAND, definitions: digest});

    // Assert
    expect(answer).toMatchObject({status: 200, body: {code: 0}});
    expect(ran()).toBe(true);
  });

  it('is refused, and not run, where they are others than the ones agreed to', async () => {
    // Arrange
    recordTrust(root);

    // Act
    const answer = await ask('exec', {command: COMMAND, definitions: OTHER});

    // Assert
    expect(answer).toEqual({
      status: 403,
      body: {
        error:
          'Nothing was run. The definitions the sandbox loaded are not the ones a person agreed to.',
        hint: HINT,
      },
    });
    expect(ran()).toBe(false);
  });

  it('is refused, and not run, where the agreed ones were loaded and the runner’s disk now holds others', async () => {
    // Arrange
    const {digest} = recordTrust(root);
    writeFixture(root, LOOP, loop('Changed'));

    // Act
    const answer = await ask('exec', {command: COMMAND, definitions: digest});

    // Assert
    expect(answer).toEqual({status: 403, body: changedHere()});
    expect(ran()).toBe(false);
  });

  it.each([
    ['a loop', {}],
    ['a rule pack', {packCommand: true}],
  ])(
    'is refused, and not run, where a command of %s does not say which',
    async (_whose, marked) => {
      // Arrange
      recordTrust(root);

      // Act
      const answer = await ask('exec', {command: COMMAND, ...marked});

      // Assert
      expect(answer).toEqual({status: 403, body: NOT_SAID});
      expect(ran()).toBe(false);
    }
  );

  it.each([
    ['others', {definitions: OTHER}],
    ['none', {}],
  ])(
    'is run where the runner waits for no agreement, whatever it names: %s',
    async (_what, named) => {
      // Arrange
      const waitsForNone = false;

      // Act
      const answer = await ask(
        'exec',
        {command: COMMAND, ...named},
        waitsForNone
      );

      // Assert
      expect(answer).toMatchObject({status: 200, body: {code: 0}});
      expect(ran()).toBe(true);
    }
  );

  it('is refused for the runner’s own reason first, though it does not say which', async () => {
    // Arrange
    recordTrust(root);
    writeFixture(root, LOOP, loop('Changed'));

    // Act
    const answer = await ask('exec', {command: COMMAND});

    // Assert
    expect(answer).toEqual({status: 403, body: changedHere()});
    expect(ran()).toBe(false);
  });

  it('need not say which where it is the project’s own', async () => {
    // Arrange
    recordTrust(root);

    // Act
    const answer = await ask('exec', {command: COMMAND, projectCommand: true});

    // Assert
    expect(answer).toMatchObject({status: 200, body: {code: 0}});
    expect(ran()).toBe(true);
  });
});
