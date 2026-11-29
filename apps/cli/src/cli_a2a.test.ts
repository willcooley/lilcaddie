import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {hubHealth, startHub, type Hub} from '@looprig/core';
import {readA2aInfo, startA2a, type A2aServer} from '@looprig/core/a2a';
import {clearLooprigEnv, writeFixture} from '@looprig/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

let root: string;
let hub: Hub | undefined;
let server: A2aServer | undefined;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-a2a-'));
  clearLooprigEnv();
  writeFixture(root, '.looprig/loops/idle.json', {
    name: 'idle',
    phases: [{id: 'only'}],
  });
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  await hub?.close();
  hub = undefined;
  vi.unstubAllEnvs();
  // Fails on Windows if a command left the store open or a server running.
  fs.rmSync(root, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);

describe('a2a', () => {
  it('starts, says where the agents are and where the token is, and closes again where nothing can stop it', async () => {
    const result = await looprig('a2a', '--port', '0');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/looprig A2A: http:\/\/127\.0\.0\.1:\d+\//);
    expect(result.out).toMatch(
      /agents\/claude\/\.well-known\/agent-card\.json/
    );
    expect(result.out).toMatch(/\.looprig\/state\/a2a\.json/);
    expect(result.out).toMatch(/It started the hub as well/);
    expect(result.out).toMatch(/it was closed again/);
    // Nothing is left behind: no note, and no hub.
    expect(readA2aInfo(root)).toBeNull();
    expect(await hubHealth(root)).toBeNull();
  });

  it('does not print the token', async () => {
    server = await startA2a({cwd: root, port: 0});
    const {token} = server;
    await server.close();
    server = undefined;

    const result = await looprig('a2a', '--port', '0');

    expect(result.out).not.toContain(token);
    expect(result.out).not.toMatch(/[0-9a-f]{64}/);
  });

  it('uses a hub that is already running, and leaves it running', async () => {
    hub = await startHub({cwd: root});

    const result = await looprig('a2a', '--port', '0');

    expect(result.out).toMatch(/using the hub that was already running/);
    expect(await hubHealth(root)).not.toBeNull();
  });

  it('says so when the port is taken', async () => {
    server = await startA2a({cwd: root, port: 0});

    const result = await looprig('a2a', '--port', String(server.port));

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/already in use/);
  });
});
