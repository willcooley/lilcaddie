import {createPublicKey, verify} from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInForClubhouse,
  stubHome,
  writeFixture,
  type ClubhouseStandIn,
} from '@lilcaddie/testing';

import {openProject, type OpenProject} from '../project/project.js';
import {recordTrust} from '../project/trust.js';

allowLongTests();

const NOW = '2026-12-29T10:00:00.000Z';
const CODE = 'A'.repeat(22);
const TICKET = {
  key: 'T-12',
  title: 'Fix the door',
  description: 'It sticks.\nMost of all when it rains.',
};
const WORDS = {title: TICKET.title, description: TICKET.description};

let clubhouse: ClubhouseStandIn;
let root: string;
let home: string;
let session: OpenProject;

beforeEach(async () => {
  clearLilCaddieEnv();
  home = stubHome();
  vi.stubEnv(ENV.now, NOW);
  clubhouse = await standInForClubhouse();
  clubhouse.answerWith({status: 200, body: TICKET});
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-read-ticket-'));
  writeFixture(root, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [{id: 'do', gates: [{type: 'evidence', kind: 'built'}]}],
  });
  session = openProject(root, {actor: 'cli:chris'});
});

afterEach(async () => {
  session.close();
  await clubhouse.stop();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

async function linkedAt(level: 'off' | 'results' | 'full'): Promise<void> {
  await session.engine.linkCheckout({server: clubhouse.address, code: CODE});
  session.engine.setForwardLevel(level);
  recordTrust(root);
}

const readingSchema = z.object({message: z.string(), signature: z.string()});
const linkSchema = z.object({message: z.string()});
const keySchema = z.object({key: z.string()});

/** What a promise is refused with; nothing where it is kept. */
async function refusalOf(
  asked: Promise<unknown>
): Promise<{code: string; message: string; hint: string | undefined} | null> {
  try {
    await asked;
    return null;
  } catch (error) {
    if (!isLilCaddieError(error)) throw error;
    return {code: error.code, message: error.message, hint: error.hint};
  }
}

describe('starting on a ticket in a linked checkout', () => {
  it('asks the linked server for the ticket by its key, signed for that server, checkout and time', async () => {
    // Arrange
    await linkedAt('results');

    // Act
    await session.engine.startingOn({ticket: 'T-12'});

    // Assert
    const [reading, ...more] = clubhouse.readings();
    const sent = readingSchema.parse(JSON.parse(reading?.body ?? ''));
    const link = linkSchema.parse(JSON.parse(clubhouse.links()[0] ?? ''));
    const {key} = keySchema.parse(JSON.parse(link.message));
    expect(more).toEqual([]);
    expect(sent.message).toBe(
      `{"checkout":"c1","server":"${clubhouse.address}","ticket":"T-12","time":"${NOW}","type":"lilcaddie.ticket/1"}`
    );
    expect(
      verify(
        null,
        Buffer.from(sent.message, 'utf8'),
        createPublicKey({
          key: Buffer.from(key, 'base64url'),
          type: 'spki',
          format: 'der',
        }),
        Buffer.from(sent.signature, 'base64url')
      )
    ).toBe(true);
  });

  it('gives the title as the goal, and the words, where no goal is given', async () => {
    // Arrange
    await linkedAt('results');

    // Act
    const starting = await session.engine.startingOn({ticket: 'T-12'});

    // Assert
    expect(starting).toEqual({
      goal: 'Fix the door',
      ticket: 'T-12',
      ticketWords: WORDS,
      readFrom: clubhouse.address,
      warnings: [],
    });
  });

  it.each([
    ['an empty goal', ''],
    ['a goal of spaces', '  '],
  ])('takes %s as none', async (_what, goal) => {
    // Arrange
    await linkedAt('results');

    // Act
    const starting = await session.engine.startingOn({goal, ticket: 'T-12'});

    // Assert
    expect(starting.goal).toBe('Fix the door');
  });

  it('keeps the goal that is given, and gives the words', async () => {
    // Arrange
    await linkedAt('full');

    // Act
    const starting = await session.engine.startingOn({
      goal: 'Plane its edge',
      ticket: 'T-12',
    });

    // Assert
    expect(starting.goal).toBe('Plane its edge');
    expect(starting.ticketWords).toEqual(WORDS);
    expect(starting.warnings).toEqual([]);
  });

  it('asks nothing where no ticket is named', async () => {
    // Arrange
    await linkedAt('results');

    // Act
    const starting = await session.engine.startingOn({goal: 'Plane its edge'});

    // Assert
    expect(starting).toEqual({goal: 'Plane its edge', warnings: []});
    expect(clubhouse.readings()).toEqual([]);
  });

  it('refuses a text that is no key before it asks', async () => {
    // Arrange
    await linkedAt('results');

    // Act
    const refusal = await refusalOf(session.engine.startingOn({ticket: '12'}));

    // Assert
    expect(refusal?.code).toBe('E_INVALID_INPUT');
    expect(clubhouse.readings()).toEqual([]);
  });

  it('takes a title of 200 and a description of 10,000 characters, each written with two units', async () => {
    // Arrange
    await linkedAt('results');
    const title = '😀'.repeat(200);
    const description = '😀'.repeat(10_000);
    clubhouse.answerWith({
      status: 200,
      body: {key: 'T-12', title, description},
    });

    // Act
    const starting = await session.engine.startingOn({ticket: 'T-12'});

    // Assert
    expect(starting.ticketWords).toEqual({title, description});
  });

  it('takes an empty description', async () => {
    // Arrange
    await linkedAt('results');
    clubhouse.answerWith({status: 200, body: {...TICKET, description: ''}});

    // Act
    const starting = await session.engine.startingOn({ticket: 'T-12'});

    // Assert
    expect(starting.ticketWords).toEqual({
      title: 'Fix the door',
      description: '',
    });
  });
});

describe('the words lilcaddie keeps of a ticket', () => {
  it('hold what it takes for a secret replaced, in the title, the goal and the description', async () => {
    // Arrange
    await linkedAt('results');
    const secret = `ghp_${'a1B2'.repeat(9)}`;
    clubhouse.answerWith({
      status: 200,
      body: {
        key: 'T-12',
        title: `Use ${secret}`,
        description: `Log in with ${secret} first.`,
      },
    });

    // Act
    const starting = await session.engine.startingOn({ticket: 'T-12'});

    // Assert
    expect(JSON.stringify(starting)).not.toContain(secret);
    expect(starting.goal).toMatch(/^Use .+/);
    expect(starting.ticketWords?.title).toBe(starting.goal);
    expect(starting.ticketWords?.description).toMatch(/^Log in with .+ first/);
  });

  it('hold no character a reader would not see, but every line break and tab', async () => {
    // Arrange
    await linkedAt('results');
    clubhouse.answerWith({
      status: 200,
      body: {
        key: 'T-12',
        title: 'Fix\u202e the\u200b door',
        description:
          'One\u0007\r\n\ttwo\u202e\u2028three\u2029four\n\n  five\u{e0041}',
      },
    });

    // Act
    const starting = await session.engine.startingOn({ticket: 'T-12'});

    // Assert
    expect(starting.ticketWords).toEqual({
      title: 'Fix the door',
      description: 'One\n\ttwo\nthree\nfour\n\n  five',
    });
  });
});

describe('a ticket that is not read', () => {
  const unlike: ReadonlyArray<readonly [string, unknown]> = [
    ['the words of another ticket', {...TICKET, key: 'T-13'}],
    ['no title', {key: 'T-12', description: 'It sticks.'}],
    ['an empty title', {...TICKET, title: ''}],
    ['a title nothing is seen of', {...TICKET, title: '\u200b\u202e'}],
    ['a title of 201 characters', {...TICKET, title: 't'.repeat(201)}],
    [
      'a description of 10,001 characters',
      {...TICKET, description: 'd'.repeat(10_001)},
    ],
    ['no description', {key: 'T-12', title: 'Fix the door'}],
    ['a description that is no text', {...TICKET, description: 7}],
    ['a page', '<html><body>Welcome</body></html>'],
    ['more than 64 KiB', {...TICKET, more: 'm'.repeat(65_536)}],
  ];

  it.each(unlike)(
    'is one whose answer holds %s: refused where no goal is given',
    async (_what, body) => {
      // Arrange
      await linkedAt('results');
      clubhouse.answerWith({status: 200, body});

      // Act
      const refusal = await refusalOf(
        session.engine.startingOn({ticket: 'T-12'})
      );

      // Assert
      expect(refusal?.code).toBe('E_FETCH');
      expect(refusal?.message).toContain('T-12 was not read');
      expect(refusal?.hint).toContain('--goal');
      expect(refusal?.hint).toContain('Nothing was started');
    }
  );

  it('says what the server said of it, and that a goal can be given', async () => {
    // Arrange
    await linkedAt('results');
    const reason = 'No ticket is held under this key.';
    clubhouse.answerWith({status: 404, body: {reason}});

    // Act
    const refusal = await refusalOf(
      session.engine.startingOn({ticket: 'T-12'})
    );

    // Assert
    expect(refusal?.code).toBe('E_FETCH');
    expect(refusal?.message).toContain(reason);
    expect(refusal?.hint).toContain('--goal');
  });

  it('leaves the goal that is given, with a warning that says why', async () => {
    // Arrange
    await linkedAt('results');
    const reason = 'No ticket is held under this key.';
    clubhouse.answerWith({status: 404, body: {reason}});

    // Act
    const starting = await session.engine.startingOn({
      goal: 'Plane its edge',
      ticket: 'T-12',
    });

    // Assert
    expect(starting.goal).toBe('Plane its edge');
    expect(starting.ticket).toBe('T-12');
    expect(starting).not.toHaveProperty('ticketWords');
    expect(starting.warnings).toHaveLength(1);
    expect(starting.warnings[0]).toContain('T-12 was not read');
    expect(starting.warnings[0]).toContain(reason);
  });

  it('is one the server does not answer for within 5 seconds', async () => {
    // Arrange
    await linkedAt('results');
    clubhouse.answerWith(null);

    // Act
    const starting = await session.engine.startingOn({
      goal: 'Plane its edge',
      ticket: 'T-12',
    });

    // Assert
    expect(starting.warnings[0]).toContain(
      'The server did not answer within 5 seconds.'
    );
  });

  it('is one whose server cannot be reached', async () => {
    // Arrange
    await linkedAt('results');
    await clubhouse.stop();

    // Act
    const refusal = await refusalOf(
      session.engine.startingOn({ticket: 'T-12'})
    );

    // Assert
    expect(refusal?.code).toBe('E_FETCH');
    expect(refusal?.message).toContain('The server could not be asked');
  });

  it('is not asked for where the level is off', async () => {
    // Arrange
    await linkedAt('off');

    // Act
    const starting = await session.engine.startingOn({
      goal: 'Plane its edge',
      ticket: 'T-12',
    });

    // Assert
    expect(starting.warnings).toHaveLength(1);
    expect(starting.warnings[0]).toContain('is "off"');
    expect(clubhouse.readings()).toEqual([]);
  });

  it('is not asked for where the repository names another server than the checkout is linked to', async () => {
    // Arrange
    await linkedAt('results');
    writeFixture(root, '.lilcaddie/clubhouse.json', {
      level: 'results',
      server: 'https://elsewhere.example.com',
    });
    recordTrust(root);

    // Act
    const refusal = await refusalOf(
      session.engine.startingOn({ticket: 'T-12'})
    );

    // Assert
    expect(refusal?.message).toContain('https://elsewhere.example.com');
    expect(clubhouse.readings()).toEqual([]);
  });
});

describe('a checkout that is not linked', () => {
  it('starts with the goal given and no warning', async () => {
    // Arrange
    const asked = {goal: 'Plane its edge', ticket: 'T-12'};

    // Act
    const starting = await session.engine.startingOn(asked);

    // Assert
    expect(starting).toEqual({...asked, warnings: []});
    expect(clubhouse.readings()).toEqual([]);
  });

  it('is refused where no goal is given, saying that it is not linked and that a goal can be given', async () => {
    // Arrange
    const asked = {ticket: 'T-12'};

    // Act
    const refusal = await refusalOf(session.engine.startingOn(asked));

    // Assert
    expect(refusal?.code).toBe('E_INVALID_INPUT');
    expect(refusal?.message).toContain('not linked');
    expect(refusal?.hint).toContain('--goal');
  });
});

describe('what a run keeps of the ticket that was read', () => {
  it('is its words, with its start', async () => {
    // Arrange
    await linkedAt('results');
    const starting = await session.engine.startingOn({ticket: 'T-12'});

    // Act
    session.engine.startRun('work', starting);

    // Assert
    const [started] = session.engine.queryLedger({kind: 'run.started'}).events;
    expect(started?.payload).toMatchObject({
      goal: 'Fix the door',
      ticket: 'T-12',
      ticketWords: WORDS,
    });
  });

  it('stays out of its record at the level results, the key apart', async () => {
    // Arrange
    await linkedAt('results');
    const starting = await session.engine.startingOn({
      goal: 'Plane its edge',
      ticket: 'T-12',
    });
    session.engine.startRun('work', starting);

    // Act
    await session.engine.sendAfterRunMoved();

    // Assert
    const [record, ...more] = clubhouse.records();
    expect(starting.ticketWords).toEqual(WORDS);
    expect(more).toEqual([]);
    expect(record).toContain('"ticket":"T-12"');
    expect(record).not.toContain('ticketWords":{');
    expect(record).not.toContain('Fix the door');
    expect(record).not.toContain('It sticks.');
  });
});
