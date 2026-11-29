import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@looprig/shared';
import {allowLongTests, clearLooprigEnv, stubHome} from '@looprig/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {type SandboxRequest} from './command.js';
import {runIn} from './testing/run.js';

// Each test runs whole commands against a project it has just set up.
allowLongTests();

let root: string;
/** Stands in for the home directory: nothing here may touch the real one. */
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-cli-sandbox-'));
  clearLooprigEnv();
  home = stubHome();
  fs.mkdirSync(path.join(root, '.looprig', 'loops'), {recursive: true});
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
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
    expect(result.out).toMatch(
      /npm install -g --before=\S+ @anthropic-ai\/claude-code@\S+ @openai\/codex@\S+ /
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
    expect(result.out).toMatch(
      /^docker run --rm --pull=never --init --interactive /
    );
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
    expect(result.out).toMatch(/^docker run --rm --pull=never --init /);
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
    expect(result.err).toMatch(/Could not find/);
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
      ['sandbox', 'run', '--env', ENV.sandboxHuman, '--', 'sh'],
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

describe('a repository that keeps its record in the sandbox', () => {
  /** A sandbox that notes what it was asked to run and exits as told. */
  function sandbox(exit = 0): {
    readonly asked: SandboxRequest[];
    run(argv: string[], stdin?: string): ReturnType<typeof runIn>;
  } {
    const asked: SandboxRequest[] = [];
    return {
      asked,
      run: (argv, stdin) =>
        runIn(root, argv, stdin, undefined, request => {
          asked.push(request);
          return Promise.resolve(exit);
        }),
    };
  }
  const stateDir = () => path.join(root, '.looprig', 'state');
  const setting = () => path.join(root, '.looprig', 'sandbox.json');

  it('is switched on and off, and says where the record is', async () => {
    const on = await looprig('sandbox', 'on');
    expect(on.code).toBe(EXIT_OK);
    expect(on.out).toMatch(/Docker volume looprig-state-[0-9a-f]{16}/);
    expect(JSON.parse(fs.readFileSync(setting(), 'utf8'))).toEqual({
      state: 'volume',
    });
    expect((await looprig('sandbox', 'on')).out).toMatch(/nothing changed/);
    const off = await looprig('sandbox', 'off');
    expect(off.out).toMatch(/repository’s own store again/);
    expect(fs.existsSync(setting())).toBe(false);
    expect((await looprig('sandbox', 'off')).out).toMatch(/nothing changed/);
  });

  it('runs the commands that use the record there, and never opens the store here', async () => {
    await looprig('sandbox', 'on');
    fs.rmSync(stateDir(), {recursive: true, force: true});
    const there = sandbox(2);
    const status = await there.run(['status']);
    const added = await there.run([
      'evidence',
      'add',
      'note',
      'seen it',
      '--data',
      'more',
    ]);
    // Its exit code is the command's.
    expect(status.code).toBe(2);
    expect(added.code).toBe(2);
    expect(there.asked.map(request => request.argv)).toEqual([
      ['status'],
      ['evidence', 'add', 'note', 'seen it', '--data', 'more'],
    ]);
    expect(there.asked[0]?.image).toBeUndefined();
    expect(there.asked[0]?.input).toBeUndefined();
    expect(path.resolve(there.asked[0]?.root ?? '')).toBe(path.resolve(root));
    expect(fs.existsSync(stateDir())).toBe(false);
  });

  it('runs here what sets a repository up, and what is asked from inside the sandbox', async () => {
    await looprig('sandbox', 'on');
    const there = sandbox();
    expect((await there.run(['mcp', 'config', 'claude'])).code).toBe(EXIT_OK);
    expect(
      (await there.run(['sandbox', 'run', '--print', '--', 'sh'])).out
    ).toMatch(/^docker run/);
    expect((await there.run(['status', '--help'])).out).toMatch(
      /looprig status/
    );
    vi.stubEnv(ENV.sandbox, '1');
    await there.run(['loops']);
    expect(there.asked).toEqual([]);
  });

  it('takes the record so far along when it is switched on', async () => {
    // A record here first: a command run before the switch.
    await looprig('loops');
    expect(fs.existsSync(path.join(stateDir(), 'looprig.db'))).toBe(true);
    // With nothing to start the sandbox, it says so and changes nothing.
    const stuck = await looprig('sandbox', 'on');
    expect(stuck.code).toBe(EXIT_ERROR);
    expect(stuck.err).toMatch(/could not be taken into the sandbox/);
    expect(stuck.err).toMatch(/--fresh/);
    expect(fs.existsSync(setting())).toBe(false);
    // A sandbox that refuses leaves it unchanged too.
    const refusing = sandbox(1);
    expect((await refusing.run(['sandbox', 'on'])).code).toBe(EXIT_ERROR);
    expect(fs.existsSync(setting())).toBe(false);
    // One that takes it: asked to adopt, then the switch is made.
    const there = sandbox();
    const on = await there.run(['sandbox', 'on']);
    expect(on.code).toBe(EXIT_OK);
    expect(on.out).toMatch(/history comes with it/);
    expect(there.asked.map(request => request.argv)).toEqual([
      ['sandbox', 'adopt'],
    ]);
    expect(fs.existsSync(setting())).toBe(true);
    // Switching on again asks for nothing.
    await there.run(['sandbox', 'on']);
    expect(there.asked).toHaveLength(1);
  });

  it('--fresh leaves the record behind, and setup will not do so silently', async () => {
    await looprig('loops');
    const there = sandbox();
    const setup = await there.run([
      'setup',
      '--sandbox',
      '--harness',
      'claude',
      '--no-hooks',
    ]);
    expect(setup.code).toBe(EXIT_ERROR);
    expect(setup.err).toMatch(/looprig sandbox on/);
    expect(fs.existsSync(setting())).toBe(false);
    const on = await there.run(['sandbox', 'on', '--fresh']);
    expect(on.code).toBe(EXIT_OK);
    expect(there.asked).toEqual([]);
    expect(fs.existsSync(setting())).toBe(true);
  });

  it('adopting is the sandbox’s to do, not a person’s', async () => {
    const result = await looprig('sandbox', 'adopt');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/not the sandbox/);
  });

  it('runs the viewer there, with its port published here', async () => {
    await looprig('sandbox', 'on');
    const there = sandbox();
    await there.run(['view', '--no-open']);
    await there.run(['view', '--no-open', '--port', '5005']);
    expect(there.asked.map(({argv, publish}) => ({argv, publish}))).toEqual([
      {
        argv: ['view', '--port', '4747', '--no-open', '--listen', '0.0.0.0'],
        publish: 4747,
      },
      {
        argv: ['view', '--port', '5005', '--no-open', '--listen', '0.0.0.0'],
        publish: 5005,
      },
    ]);
  });

  it('uses the repository’s own store when it has no such setting', async () => {
    const there = sandbox();
    expect((await there.run(['loops'])).code).toBe(EXIT_OK);
    expect(there.asked).toEqual([]);
  });

  it('sends a person’s approval there as a person’s, with their keys', async () => {
    await looprig('sandbox', 'on');
    const there = sandbox();
    expect((await there.run(['approve', '--note', 'looks right'])).code).toBe(
      EXIT_OK
    );
    await there.run(['status']);
    expect(
      there.asked.map(({argv, human, keys}) => ({argv, human, keys}))
    ).toEqual([
      {argv: ['approve', '--note', 'looks right'], human: true, keys: true},
      // A person's, but with no use for a key.
      {argv: ['status'], human: true, keys: false},
    ]);
  });

  it('sends an agent’s commands there as an agent’s, and never with keys', async () => {
    await looprig('sandbox', 'on');
    vi.stubEnv('CLAUDECODE', '1');
    const there = sandbox();
    await there.run(['approve']);
    await there.run(['status']);
    expect(
      there.asked.map(({argv, human, keys}) => ({argv, human, keys}))
    ).toEqual([
      // Refused there, as it is here: the sandbox is told it is no person's.
      {argv: ['approve'], human: false, keys: false},
      {argv: ['status'], human: false, keys: false},
    ]);
  });

  it('sends a hook there with the repository’s paths as the container has them', async () => {
    await looprig('sandbox', 'on');
    const there = sandbox(1);
    const result = await there.run(
      ['hook', 'claude', 'pre-tool'],
      JSON.stringify({
        cwd: root,
        tool_name: 'Edit',
        tool_input: {file_path: path.join(root, 'src', 'a.ts')},
      })
    );
    // A hook exits 0 whatever happened.
    expect(result.code).toBe(EXIT_OK);
    expect(there.asked).toHaveLength(1);
    expect(there.asked[0]?.argv).toEqual(['hook', 'claude', 'pre-tool']);
    expect(JSON.parse(there.asked[0]?.input ?? '')).toEqual({
      cwd: '/workspace',
      tool_name: 'Edit',
      tool_input: {file_path: '/workspace/src/a.ts'},
    });
  });

  it('never lets a hook fail: not when the sandbox cannot start, nor on a broken setting', async () => {
    await looprig('sandbox', 'on');
    const failed = await runIn(
      root,
      ['hook', 'claude', 'stop'],
      '{}',
      undefined,
      () => Promise.reject(new Error('docker is not running'))
    );
    expect(failed.code).toBe(EXIT_OK);
    expect(failed.err).toMatch(
      /could not run in the sandbox: docker is not running/
    );

    // Switching it on was recorded here, by a command line with no sandbox
    // to run in. From now on nothing may be.
    fs.rmSync(stateDir(), {recursive: true, force: true});
    fs.writeFileSync(setting(), '{"state":"somewhere"}');
    const there = sandbox();
    const hook = await there.run(['hook', 'claude', 'stop'], '{}');
    expect(hook.code).toBe(EXIT_OK);
    expect(hook.err).toMatch(/not a sandbox setting/);
    // Any other command stops instead of using the wrong store.
    const status = await there.run(['status']);
    expect(status.code).toBe(EXIT_ERROR);
    expect(status.err).toMatch(/not a sandbox setting/);
    expect(there.asked).toEqual([]);
    expect(fs.existsSync(stateDir())).toBe(false);
  });

  it('setup --sandbox points the harness at the server there, and update keeps it so', async () => {
    const setup = await looprig(
      'setup',
      '--sandbox',
      '--harness',
      'claude',
      '--no-hooks'
    );
    expect(setup.code).toBe(EXIT_OK);
    expect(setup.out).toMatch(/record is kept in the sandbox/);
    expect(JSON.parse(fs.readFileSync(setting(), 'utf8'))).toEqual({
      state: 'volume',
    });
    const entry = (): unknown =>
      JSON.parse(fs.readFileSync(path.join(root, '.mcp.json'), 'utf8'));
    const wanted = {
      mcpServers: {
        looprig: {
          args: expect.arrayContaining(['sandbox', 'mcp']) as string[],
        },
      },
    };
    expect(entry()).toMatchObject(wanted);
    // Neither a later update nor a plain setup moves the server back.
    await looprig('update', '--harness', 'claude');
    expect(entry()).toMatchObject(wanted);
    await looprig('setup', '--harness', 'claude', '--no-hooks');
    expect(entry()).toMatchObject(wanted);
  });

  it('setup builds the code map in the sandbox, and writes no store here', async () => {
    const there = sandbox();
    const setup = await there.run([
      'setup',
      '--sandbox',
      '--harness',
      'claude',
      '--no-hooks',
    ]);
    expect(setup.code).toBe(EXIT_OK);
    expect(setup.out).toMatch(/Code map: built in the sandbox/);
    expect(there.asked.map(request => request.argv)).toEqual([['index']]);
    expect(fs.existsSync(stateDir())).toBe(false);
    // A sandbox that cannot start is said, and does not fail the setup.
    const failing = await runIn(
      root,
      ['update', '--harness', 'claude'],
      undefined,
      undefined,
      () => Promise.reject(new Error('docker is not running'))
    );
    expect(failing.code).toBe(EXIT_OK);
    expect(failing.out).toMatch(
      /Code map not built in the sandbox: docker is not running/
    );
    expect(fs.existsSync(stateDir())).toBe(false);
  });
});
