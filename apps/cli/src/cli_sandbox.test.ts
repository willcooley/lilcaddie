import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV} from '@looprig/shared';
import {
  allowLongTests,
  clearLooprigEnv,
  standInSandbox,
  stubHome,
} from '@looprig/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {type SandboxRequest} from './command.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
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
      /npm install -g --prefix \/opt\/harness --before=\S+ @anthropic-ai\/claude-code@\S+ @openai\/codex@\S+ /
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
    expect(result.out).not.toContain('looprig-sandbox-home');
    expect(result.out).not.toMatch(/API_KEY|TOKEN/);
    expect(result.out).toMatch(/looprig-sandbox:local looprig-mcp$/);
  });

  it('mounts the repository read-only, but for where looprig writes its reports', async () => {
    fs.mkdirSync(path.join(root, '.looprig', 'artifacts'));
    fs.writeFileSync(
      path.join(root, '.looprig', 'artifacts', 'report.json'),
      JSON.stringify({output: '.looprig/reports/{{run.id}}.md'})
    );

    const result = await looprig('sandbox', 'mcp', '--print');

    expect(result.out).toMatch(/target=\/workspace,readonly/);
    expect(result.out).toMatch(
      /target=\/workspace\/\.looprig\/reports(?!,readonly)/
    );
    const bound = await looprig('sandbox', 'mcp', '--print', '--state', 'bind');
    expect(bound.out).toMatch(
      /target=\/workspace\/\.looprig\/state(?!,readonly)/
    );
    const whole = await looprig(
      'sandbox',
      'mcp',
      '--print',
      '--writable-repository'
    );
    expect(whole.out).not.toContain('readonly');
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
      '--in-place',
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
      '--in-place',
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
      '--in-place',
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
      '--in-place',
      '--docker',
      'looprig-no-such-container-program',
      '--',
      'true'
    );
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Could not find/);
    expect(result.err).toMatch(/needs Docker/);
    expect(fs.existsSync(marker())).toBe(false);
    const activity = await looprig('activity');
    expect(activity.out).toMatch(/ERROR cli:sandbox run/);
  });

  it.each([
    [['sandbox', 'run'], /no command to run/],
    [['sandbox', 'run', '--docker', '', '--', 'sh'], /--docker must name/],
    [['sandbox', 'run', '--pids', 'many', '--', 'sh'], /--pids must be/],
    [['sandbox', 'run', '--cpus', 'lots', '--', 'sh'], /number of processors/],
    [
      ['sandbox', 'run', '--in-place', '--branch', 'x', '--', 'sh'],
      /--branch says what a copy is given.*there is no copy/,
    ],
    [
      ['sandbox', 'run', '--in-place', '--committed-only', '--', 'sh'],
      /there is no copy/,
    ],
    [
      ['sandbox', 'run', '--in-place', '--include', '.env', '--', 'sh'],
      /there is no copy/,
    ],
    [['sandbox', 'run', '--in-place', '--copy', '--', 'sh'], /one of the two/],
    [
      ['sandbox', 'run', '--state', 'bind', '--', 'sh'],
      /--state is about the repository itself.*--in-place/,
    ],
    [
      ['sandbox', 'run', '--copy', '--writable-definitions', '--', 'sh'],
      /takes --in-place/,
    ],
    [
      ['sandbox', 'run', '--allow-host', 'example.com', '--', 'sh'],
      /goes with --network allow/,
    ],
    [
      [
        'sandbox',
        'run',
        '--network',
        'allow',
        '--allow-host',
        '10.0.0.1',
        '--',
        'sh',
      ],
      /not the name of a host/,
    ],
    [['sandbox', 'run', '--idle', 'soon', '--', 'sh'], /--idle must be/],
    [
      [
        'sandbox',
        'run',
        '--in-place',
        '--network',
        'allow',
        '--print',
        '--',
        'sh',
      ],
      /starts a proxy beside it/,
    ],
    [
      ['sandbox', 'mcp', '--network', 'allow', '--print'],
      /cannot be on the network "allow"/,
    ],
    [
      ['sandbox', 'run', '--copy', '--branch', 'a..b', '--', 'sh'],
      /not a name looprig will give a branch/,
    ],
    [['sandbox', 'run', '--print', '--', 'sh'], /this run is more than one/],
    [['sandbox', 'run', '--', 'sh'], /nothing to copy/],
    [['sandbox', 'run', '--copy', '--', 'sh'], /nothing to copy/],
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
    standInSandbox();
    const nested = await looprig('sandbox', 'run', '--', 'sh');
    expect(nested.code).toBe(EXIT_ERROR);
    expect(nested.err).toMatch(/already inside the sandbox/);
    const key = await looprig('key', 'init', '--no-passphrase');
    expect(key.code).toBe(EXIT_ERROR);
    expect(key.err).toContain(ENV.sandbox);
  });
});

describe('looprig sandbox scan and proxy', () => {
  it('says what does the scanning when it is not installed, and scans nothing', async () => {
    const result = await looprig(
      'sandbox',
      'scan',
      '--scanner',
      'looprig-no-such-scanner'
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Could not find "looprig-no-such-scanner"/);
    expect(result.err).toMatch(/Trivy/);
  });

  it('refuses a scanner that reads as an option', async () => {
    const result = await looprig('sandbox', 'scan', '--scanner', '');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/--scanner must name a program/);
  });

  it('starts the proxy only in the sandbox, and only for hosts that are names', async () => {
    const outside = await looprig('sandbox', 'proxy', '--allow', 'example.com');
    expect(outside.code).toBe(EXIT_ERROR);
    expect(outside.err).toMatch(/This is not the sandbox/);

    standInSandbox();
    const address = await looprig('sandbox', 'proxy', '--allow', '127.0.0.1');
    expect(address.code).toBe(EXIT_ERROR);
    expect(address.err).toMatch(/not the name of a host/);
  });
});

describe('a repository that keeps its record in the sandbox', () => {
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
      (await there.run(['sandbox', 'run', '--in-place', '--print', '--', 'sh']))
        .out
    ).toMatch(/^docker run/);
    expect((await there.run(['status', '--help'])).out).toMatch(
      /looprig status/
    );
    standInSandbox();
    await there.run(['loops']);
    expect(there.asked).toEqual([]);
  });

  it('takes the record so far along when it is switched on', async () => {
    await looprig('loops');
    expect(fs.existsSync(path.join(stateDir(), 'looprig.db'))).toBe(true);
    const stuck = await looprig('sandbox', 'on');
    expect(stuck.code).toBe(EXIT_ERROR);
    expect(stuck.err).toMatch(/could not be taken into the sandbox/);
    expect(stuck.err).toMatch(/--fresh/);
    expect(fs.existsSync(setting())).toBe(false);
    const refusing = sandbox(1);
    expect((await refusing.run(['sandbox', 'on'])).code).toBe(EXIT_ERROR);
    expect(fs.existsSync(setting())).toBe(false);
    const there = sandbox();
    const on = await there.run(['sandbox', 'on']);
    expect(on.code).toBe(EXIT_OK);
    expect(on.out).toMatch(/history comes with it/);
    expect(there.asked.map(request => request.argv)).toEqual([
      ['sandbox', 'adopt'],
    ]);
    expect(fs.existsSync(setting())).toBe(true);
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

    fs.rmSync(stateDir(), {recursive: true, force: true});
    fs.writeFileSync(setting(), '{"state":"somewhere"}');
    const there = sandbox();
    const hook = await there.run(['hook', 'claude', 'stop'], '{}');
    expect(hook.code).toBe(EXIT_OK);
    expect(hook.err).toMatch(/not a sandbox setting/);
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
