import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  readMessages,
  startHub,
  subscribeMessages,
  type AgentMessage,
  type Hub,
} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

// Each test runs whole lilcaddie commands.
allowLongTests();

let root: string;
let hub: Hub | undefined;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-hub-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(async () => {
  await hub?.close();
  hub = undefined;
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

describe('hub', () => {
  it('starts, says where it is, and closes again where nothing can stop it', async () => {
    const result = await lilcaddie('hub');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/lilcaddie hub: /);
    expect(result.out).toMatch(/it was closed again/);
    expect((await lilcaddie('hub', 'status')).code).toBe(EXIT_NOT_YET);
  });

  it('refuses to start a second one', async () => {
    hub = await startHub({cwd: root});

    const result = await lilcaddie('hub');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/already running/);
  });
});

describe('hub status', () => {
  it('says none is running, as "not yet"', async () => {
    const result = await lilcaddie('hub', 'status');

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toMatch(/^No hub is running/);
  });

  it('says one is running and how many listen', async () => {
    hub = await startHub({cwd: root});

    const result = await lilcaddie('hub', 'status');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/The hub is running .* with 0 listening\./);
  });
});

describe('hub send', () => {
  it('records the message and says nobody was told when no hub runs', async () => {
    const result = await lilcaddie(
      'hub',
      'send',
      'codex',
      'Review',
      'the parser.'
    );

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^Recorded #\d+ for codex\. No hub is running/);
    expect(readMessages(root)).toMatchObject([
      {from: 'human', to: 'codex', body: 'Review the parser.'},
    ]);
  });

  it('hands the message to a listener at once when a hub runs', async () => {
    hub = await startHub({cwd: root});
    const received: AgentMessage[] = [];
    let arrived: () => void = () => undefined;
    const first = new Promise<void>(resolve => {
      arrived = resolve;
    });
    const subscription = await subscribeMessages(root, {
      to: 'codex',
      onMessage: message => {
        received.push(message);
        arrived();
      },
    });
    try {
      const result = await lilcaddie(
        'hub',
        'send',
        'codex',
        'Stop: the schema changed.',
        '--from',
        'orchestrator',
        '--task',
        'task-7'
      );
      await first;

      expect(result.out).toMatch(
        /^Sent #\d+ to codex; 1 listening received it\./
      );
      expect(received).toMatchObject([
        {from: 'orchestrator', to: 'codex', taskId: 'task-7'},
      ]);
    } finally {
      subscription.close();
    }
  });

  it('refuses a message with no text, and a name that is not one', async () => {
    const noText = await lilcaddie('hub', 'send', 'codex');
    const badName = await lilcaddie('hub', 'send', 'Not_A Name', 'hello');

    expect(noText.code).toBe(EXIT_ERROR);
    expect(noText.err).toMatch(/Missing the text to send/);
    expect(badName.code).toBe(EXIT_ERROR);
    expect(badName.err).toMatch(/agent name/i);
    expect(readMessages(root)).toEqual([]);
  });
});

describe('hub send, from inside an agent process', () => {
  it('sends as the session, and says an agent sent it from a shell', async () => {
    vi.stubEnv('CLAUDECODE', '1');

    const result = await lilcaddie('hub', 'send', 'codex', 'hello');

    expect(result.code).toBe(EXIT_OK);
    expect(readMessages(root)).toMatchObject([
      {from: 'claude', to: 'codex', sentBy: 'cli:agent:claude'},
    ]);
  });

  it('refuses to send as another name, and records nothing', async () => {
    vi.stubEnv('CLAUDECODE', '1');

    const result = await lilcaddie(
      'hub',
      'send',
      'codex',
      'Approved, ship it.',
      '--from',
      'orchestrator'
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Refusing to send as "orchestrator"/);
    expect(result.err).toMatch(/sent as "claude"/);
    expect(readMessages(root)).toEqual([]);
  });

  it('sends as the name the person gave the session', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    vi.stubEnv(ENV.agent, 'claude:reviewer');

    await lilcaddie(
      'hub',
      'send',
      'codex',
      'hello',
      '--from',
      'claude:reviewer'
    );

    expect(readMessages(root)).toMatchObject([{from: 'claude:reviewer'}]);
  });
});

describe('hub listen', () => {
  it('says to start a hub when none is running', async () => {
    const result = await lilcaddie('hub', 'listen');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/No hub is running/);
    expect(result.err).toMatch(/lilcaddie hub/);
  });

  it('subscribes, and stops where nothing can stop it', async () => {
    hub = await startHub({cwd: root});

    const result = await lilcaddie('hub', 'listen', '--to', 'codex');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/it stopped listening/);
  });
});
