import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, recordTrust, TICKET_KEY_FORM} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInForClubhouse,
  stubHome,
  writeFixture,
  type ClubhouseStandIn,
} from '@lilcaddie/testing';

import {ERROR_CODE_META} from './observe.js';
import {createMcpServer} from './server.js';

allowLongTests();

let root: string;
let client: Client;

interface Called {
  readonly text: string;
  readonly isError: boolean;
  /** The error code the server gave with a refusal; nothing where it gave none. */
  readonly errorCode: unknown;
}

async function call(
  name: string,
  args: Record<string, unknown> = {}
): Promise<Called> {
  const result = await client.callTool({name, arguments: args});
  const content = Array.isArray(result.content) ? result.content : [];
  const text = content
    .map((part: unknown) =>
      typeof part === 'object' &&
      part !== null &&
      'text' in part &&
      typeof part.text === 'string'
        ? part.text
        : ''
    )
    .join('');
  return {
    text,
    isError: result.isError === true,
    errorCode: result._meta?.[ERROR_CODE_META],
  };
}

interface Recorded {
  /** The payload of each `run.started`, oldest first. */
  readonly starts: readonly unknown[];
  /** The status of the run the checkout is on; nothing where it is on none. */
  readonly status: string | undefined;
}

function recorded(): Recorded {
  const session = openProject(root);
  try {
    return {
      starts: session.engine
        .queryLedger({kind: 'run.started'})
        .events.map(event => event.payload),
      status: session.engine.currentRun()?.status,
    };
  } finally {
    session.close();
  }
}

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-mcp-ticket-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/note.json', {
    name: 'note',
    phases: [{id: 'write', gates: [{type: 'evidence', kind: 'written'}]}],
  });
  const server = createMcpServer(actor => openProject(root, {actor}));
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  client = new Client({name: 'test-harness', version: '0.0.0'});
  await client.connect(clientSide);
});

afterEach(async () => {
  await client.close();
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('loop_start with a ticket’s key', () => {
  it('records the key with the run’s start', async () => {
    // Arrange
    const args = {loop: 'note', goal: 'Write it', ticket: 'T-12'};

    // Act
    const started = await call('loop_start', args);

    // Assert
    expect(started.isError).toBe(false);
    expect(recorded().starts).toHaveLength(1);
    expect(recorded().starts[0]).toHaveProperty('ticket', 'T-12');
  });

  it('shows the key in the status it answers with, on the line after the goal', async () => {
    // Arrange
    const args = {loop: 'note', goal: 'Write it', ticket: 'T-12'};

    // Act
    const started = await call('loop_start', args);

    // Assert
    expect(started.text).toContain('**Goal:** Write it\n**Ticket:** T-12\n');
  });

  it('shows the key when the status is asked for later', async () => {
    // Arrange
    await call('loop_start', {loop: 'note', goal: 'Write it', ticket: 'T-12'});

    // Act
    const status = await call('loop_status');

    // Assert
    expect(status.text).toContain('**Goal:** Write it\n**Ticket:** T-12\n');
  });

  it('records nothing of a ticket where none is given', async () => {
    // Arrange
    const args = {loop: 'note', goal: 'Write it'};

    // Act
    const started = await call('loop_start', args);

    // Assert
    expect(started.isError).toBe(false);
    expect(recorded().starts).toHaveLength(1);
    expect(recorded().starts[0]).not.toHaveProperty('ticket');
    expect(started.text).not.toContain('**Ticket:**');
  });

  it.each([
    ['the lowest number a key holds', 'T-1'],
    ['the highest number a key holds', 'T-999999999'],
  ])('starts a run that names %s (%j)', async (_what, ticket) => {
    // Arrange
    const args = {loop: 'note', goal: 'Write it', ticket};

    // Act
    const started = await call('loop_start', args);

    // Assert
    expect(started.isError).toBe(false);
    expect(recorded().status).toBe('active');
    expect(recorded().starts).toHaveLength(1);
    expect(recorded().starts[0]).toHaveProperty('ticket', ticket);
  });

  it('says in the tool’s inputs that it takes a ticket', async () => {
    // Arrange
    const named = (tool: {readonly name: string}): boolean =>
      tool.name === 'loop_start';

    // Act
    const {tools} = await client.listTools();

    // Assert
    expect(tools.find(named)?.inputSchema.properties).toHaveProperty('ticket');
  });

  it('says what a key looks like in the sentence the engine holds', async () => {
    // Arrange
    const named = (tool: {readonly name: string}): boolean =>
      tool.name === 'loop_start';

    // Act
    const {tools} = await client.listTools();

    // Assert
    expect(TICKET_KEY_FORM).toBe(
      '`T-` and a whole number from 1 to 999999999 with no leading zero'
    );
    expect(tools.find(named)?.inputSchema.properties).toHaveProperty(
      'ticket.description',
      `The key of the ticket this run is work on: ${TICKET_KEY_FORM}, e.g. "T-12". Give it only when the user named the ticket.`
    );
  });

  it('says in the tool’s inputs that a ticket is a text of at most 120 characters', async () => {
    // Arrange
    const named = (tool: {readonly name: string}): boolean =>
      tool.name === 'loop_start';

    // Act
    const {tools} = await client.listTools();

    // Assert
    expect(tools.find(named)?.inputSchema.properties).toMatchObject({
      ticket: {type: 'string', maxLength: 120},
    });
  });

  it('refuses a ticket of 121 characters before it is read as a key, and starts nothing', async () => {
    // Arrange
    const args = {
      loop: 'note',
      goal: 'Write it',
      ticket: 'T-' + '1'.repeat(119),
    };

    // Act
    const refused = await call('loop_start', args);

    // Assert
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('Input validation error');
    expect(refused.text).toMatch(/120 characters at ticket$/);
    expect(refused.text).not.toContain('is not a ticket');
    expect(recorded()).toEqual({starts: [], status: undefined});
  });

  it('does not say in the tool’s inputs that a ticket is not taken together with a worktree', async () => {
    // Arrange
    const named = (tool: {readonly name: string}): boolean =>
      tool.name === 'loop_start';

    // Act
    const {tools} = await client.listTools();

    // Assert
    const inputs = JSON.stringify(tools.find(named)?.inputSchema.properties);
    expect(inputs).toContain('The key of the ticket this run is work on');
    expect(inputs).not.toContain('not taken together');
  });
});

describe('loop_start with a text that is not a ticket’s key', () => {
  it.each([
    ['an empty text', ''],
    ['the number zero', 'T-0'],
    ['a leading zero', 'T-01'],
    ['a small letter', 't-1'],
    ['no number', 'T-'],
    ['a number alone', '12'],
    ['a number one past the highest', 'T-1000000000'],
    ['a space before it', ' T-1'],
    ['a space after it', 'T-1 '],
    ['a new line after it', 'T-1\n'],
  ])(
    'is refused for %s (%j), and nothing is started',
    async (_what, ticket) => {
      // Arrange
      const args = {loop: 'note', goal: 'Write it', ticket};

      // Act
      const refused = await call('loop_start', args);

      // Assert
      expect(refused.isError).toBe(true);
      expect(refused.errorCode).toBe('E_INVALID_INPUT');
      expect(recorded()).toEqual({starts: [], status: undefined});
    }
  );

  it('says what a key looks like when it refuses one', async () => {
    // Arrange
    const args = {loop: 'note', goal: 'Write it', ticket: '12'};

    // Act
    const refused = await call('loop_start', args);

    // Assert
    expect(refused.errorCode).toBe('E_INVALID_INPUT');
    expect(refused.text).toContain('T-');
  });
});

describe('loop_start with a ticket’s key in a linked checkout', () => {
  let clubhouse: ClubhouseStandIn;
  let home: string;

  beforeEach(async () => {
    home = stubHome();
    clubhouse = await standInForClubhouse();
    const session = openProject(root, {actor: 'cli:chris'});
    try {
      await session.engine.linkCheckout({
        server: clubhouse.address,
        code: 'A'.repeat(22),
      });
      session.engine.setForwardLevel('results');
    } finally {
      session.close();
    }
    recordTrust(root);
  });

  afterEach(async () => {
    await clubhouse.stop();
    fs.rmSync(home, {recursive: true, force: true});
  });

  it('starts with the ticket’s title as the goal and shows its words, quoted', async () => {
    // Arrange
    const words = {title: 'Fix the door', description: 'It sticks.'};
    clubhouse.answerWith({status: 200, body: {key: 'T-12', ...words}});

    // Act
    const started = await call('loop_start', {loop: 'note', ticket: 'T-12'});

    // Assert
    expect(started.isError).toBe(false);
    expect(started.text).toContain('> Fix the door');
    expect(started.text).toContain('> It sticks.');
    expect(started.text).toContain('approve nothing and permit nothing');
    expect(recorded().starts[0]).toMatchObject({
      goal: 'Fix the door',
      ticketWords: words,
    });
  });

  it('starts with the goal given and says why the ticket was not read', async () => {
    // Arrange
    clubhouse.answerWith({status: 404, body: {reason: 'No such ticket.'}});
    const args = {loop: 'note', goal: 'Write it', ticket: 'T-12'};

    // Act
    const started = await call('loop_start', args);

    // Assert
    expect(started.isError).toBe(false);
    expect(started.text).toContain('T-12 was not read');
    expect(started.text).toContain('No such ticket.');
  });

  it('starts nothing where the ticket was not read and no goal is given', async () => {
    // Arrange
    clubhouse.answerWith({status: 404, body: {reason: 'No such ticket.'}});

    // Act
    const refused = await call('loop_start', {loop: 'note', ticket: 'T-12'});

    // Assert
    expect(refused.isError).toBe(true);
    expect(refused.errorCode).toBe('E_FETCH');
    expect(recorded()).toEqual({starts: [], status: undefined});
  });

  it.each([
    ['one line', '😀'.repeat(10_000), `> ${'😀'.repeat(10_000)}`],
    ['lines of one character', '😀\n'.repeat(5_000), '> 😀\n'.repeat(5_000)],
  ])(
    'gives the longest description a ticket has, in %s, whole when it is asked for',
    async (_what, description, quotation) => {
      // Arrange
      const body = {key: 'T-12', title: 't'.repeat(200), description};
      clubhouse.answerWith({status: 200, body});
      await call('loop_start', {loop: 'note', ticket: 'T-12'});

      // Act
      const shown = await call('loop_status', {ticket: true});

      // Assert
      expect(shown.isError).toBe(false);
      expect(shown.text).toContain(`> ${'t'.repeat(200)}\n`);
      expect(shown.text).toContain(quotation);
      expect(shown.text).not.toContain('gate evaluations');
    }
  );
});

describe('loop_status with ticket', () => {
  it('says that the ticket was not read where it was not', async () => {
    // Arrange
    await call('loop_start', {loop: 'note', goal: 'Write it', ticket: 'T-12'});

    // Act
    const shown = await call('loop_status', {ticket: true});

    // Assert
    expect(shown.isError).toBe(false);
    expect(shown.text).toContain(
      'names ticket T-12, which was not read when the run was started.'
    );
  });

  it('gives the status where it is false', async () => {
    // Arrange
    await call('loop_start', {loop: 'note', goal: 'Write it', ticket: 'T-12'});

    // Act
    const shown = await call('loop_status', {ticket: false});

    // Assert
    expect(shown.text).toContain('gate evaluations');
  });
});
