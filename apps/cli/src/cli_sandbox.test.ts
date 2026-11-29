import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@looprig/shared';
import {clearLooprigEnv} from '@looprig/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-sandbox-'));
  clearLooprigEnv();
  fs.mkdirSync(path.join(root, '.looprig', 'loops'), {recursive: true});
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const looprig = (...argv: string[]) => runIn(root, argv);
const marker = () => path.join(root, '.looprig', 'state', 'SANDBOX_ACTIVE');

describe('looprig sandbox build', () => {
  it('--print shows the Dockerfile and the build command, and builds nothing', async () => {
    const result = await looprig(
      'sandbox',
      'build',
      '--print',
      '--harness',
      'claude',
      '--harness',
      'codex'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^FROM node:/);
    expect(result.out).toContain(
      'npm install -g @anthropic-ai/claude-code @openai/codex'
    );
    expect(result.out).toMatch(
      /docker build --tag looprig-sandbox:local "<context>"$/
    );
  });

  it('refuses a harness it does not know', async () => {
    const result = await looprig('sandbox', 'build', '--harness', 'cursor');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Unknown harness "cursor"/);
  });

  it('says to build looprig first when run from source', async () => {
    // The tests run the source, which has no bundle to put in an image.
    const result = await looprig('sandbox', 'build');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/not the built looprig/);
    expect(result.err).toMatch(/pnpm build/);
  });
});

describe('looprig sandbox mcp', () => {
  it('serves the tools from the sandbox, with a store of its own and no terminal', async () => {
    const result = await looprig('sandbox', 'mcp', '--print');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^docker run --rm --init --interactive /);
    expect(result.out).not.toContain('--tty');
    expect(result.out).toMatch(
      /type=volume,source=looprig-state-[0-9a-f]{16},target=\/looprig-state/
    );
    expect(result.out).toContain(`--env ${ENV.db}=/looprig-state/looprig.db`);
    // It logs in to nothing, so no home is kept, and no key is asked for.
    expect(result.out).not.toContain('looprig-sandbox-home');
    expect(result.out).not.toMatch(/API_KEY|TOKEN/);
    expect(result.out).toMatch(/looprig-sandbox:local looprig-mcp$/);
  });

  it('uses the repository’s store when told, and takes no command', async () => {
    const bound = await looprig('sandbox', 'mcp', '--print', '--state', 'bind');
    expect(bound.out).not.toContain('looprig-state');
    const extra = await looprig('sandbox', 'mcp', '--', 'sh');
    expect(extra.code).toBe(EXIT_ERROR);
    expect(extra.err).toMatch(/takes options only/);
  });

  it('is what `mcp config --sandbox` tells a harness to run', async () => {
    const result = await looprig('mcp', 'config', 'claude', '--sandbox');
    expect(result.code).toBe(EXIT_OK);
    const entry: unknown = JSON.parse(
      result.out.slice(result.out.indexOf('{'), result.out.lastIndexOf('}') + 1)
    );
    expect(entry).toMatchObject({
      mcpServers: {
        looprig: {
          args: expect.arrayContaining(['sandbox', 'mcp']) as string[],
        },
      },
    });
    expect(result.out).toMatch(/looprig sandbox build/);
    const both = await looprig(
      'mcp',
      'config',
      'claude',
      '--sandbox',
      '--command',
      'node'
    );
    expect(both.code).toBe(EXIT_ERROR);
    expect(both.err).toMatch(/leave out --command/);
  });

  it('is not written to the repository’s record, which it does not use', async () => {
    await looprig(
      'sandbox',
      'mcp',
      '--docker',
      'looprig-no-such-container-program'
    );
    expect(fs.existsSync(path.join(root, '.looprig', 'state'))).toBe(false);
  });
});

describe('looprig sandbox run', () => {
  it('--print shows the docker command and starts nothing', async () => {
    const result = await looprig(
      'sandbox',
      'run',
      '--print',
      '--network',
      'none',
      '--',
      'claude',
      '-p',
      'say hi'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^docker run --rm --init /);
    expect(result.out).toContain('--network none');
    expect(result.out).toContain(`--env ${ENV.sandbox}=1`);
    expect(result.out).toMatch(/looprig-sandbox:local claude -p "say hi"$/);
    expect(fs.existsSync(marker())).toBe(false);
  });

  it('--state volume keeps the record in a volume of the sandbox’s own', async () => {
    const result = await looprig(
      'sandbox',
      'run',
      '--print',
      '--state',
      'volume',
      '--',
      'looprig',
      'status'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /type=volume,source=looprig-state-[0-9a-f]{16},target=\/looprig-state/
    );
    expect(result.out).toContain(`--env ${ENV.db}=/looprig-state/looprig.db`);
    const unknown = await looprig(
      'sandbox',
      'run',
      '--state',
      'elsewhere',
      '--',
      'sh'
    );
    expect(unknown.code).toBe(EXIT_ERROR);
    expect(unknown.err).toMatch(/not a place the sandbox can keep its record/);
  });

  it('says what is missing when the container program is not there, and gives the store back', async () => {
    const result = await looprig(
      'sandbox',
      'run',
      '--docker',
      'looprig-no-such-container-program',
      '--',
      'true'
    );
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Could not start/);
    expect(result.err).toMatch(/needs Docker/);
    expect(fs.existsSync(marker())).toBe(false);
    // The command itself was recorded: the store opens again.
    const activity = await looprig('activity');
    expect(activity.out).toMatch(/ERROR cli:sandbox run/);
  });

  it.each([
    [['sandbox', 'run'], /no command to run/],
    [['sandbox', 'run', '--docker', '', '--', 'sh'], /--docker must name/],
    [['sandbox', 'run', '--pids', 'many', '--', 'sh'], /--pids must be/],
    [
      ['sandbox', 'run', '--env', ENV.allowAgentApproval, '--', 'sh'],
      /not passed into the sandbox/,
    ],
  ])('refuses %j', async (argv, why) => {
    const result = await looprig(...argv);
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(why);
    expect(fs.existsSync(marker())).toBe(false);
  });

  it('is refused inside the sandbox, where approving is refused too', async () => {
    vi.stubEnv(ENV.sandbox, '1');
    const nested = await looprig('sandbox', 'run', '--', 'sh');
    expect(nested.code).toBe(EXIT_ERROR);
    expect(nested.err).toMatch(/already inside the sandbox/);
    const key = await looprig('key', 'init', '--no-passphrase');
    expect(key.code).toBe(EXIT_ERROR);
    expect(key.err).toContain(ENV.sandbox);
  });
});
