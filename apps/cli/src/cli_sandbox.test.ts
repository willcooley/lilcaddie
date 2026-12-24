import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {recordTrust} from '@lilcaddie/core';
import {ENV} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  stubHome,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {type SandboxRequest} from './command.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-sandbox-'));
  clearLilCaddieEnv();
  home = stubHome();
  fs.mkdirSync(path.join(root, '.lilcaddie', 'loops'), {recursive: true});
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  fs.rmSync(home, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);
const marker = () => path.join(root, '.lilcaddie', 'state', 'SANDBOX_ACTIVE');

describe('lilcaddie sandbox build', () => {
  it('--print shows the Dockerfile and the build command, and builds nothing', async () => {
    const result = await lilcaddie(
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
      /docker build --tag lilcaddie-sandbox:local "<context>"$/
    );
  });

  it('refuses a harness it does not know', async () => {
    const result = await lilcaddie('sandbox', 'build', '--harness', 'cursor');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Unknown harness "cursor"/);
  });

  it('says to build lilcaddie first when run from source', async () => {
    const result = await lilcaddie('sandbox', 'build');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/not the built lilcaddie/);
    expect(result.err).toMatch(/pnpm build/);
  });
});

describe('lilcaddie sandbox mcp', () => {
  it('serves the tools from the sandbox, with a store of its own and no terminal', async () => {
    const result = await lilcaddie('sandbox', 'mcp', '--print');
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /^docker run --rm --pull=never --init --interactive /
    );
    expect(result.out).not.toContain('--tty');
    expect(result.out).toMatch(
      /type=volume,source=lilcaddie-state-[0-9a-f]{16},target=\/lilcaddie-state/
    );
    expect(result.out).toContain(
      `--env ${ENV.db}=/lilcaddie-state/lilcaddie.db`
    );
    expect(result.out).not.toContain('lilcaddie-sandbox-home');
    expect(result.out).not.toMatch(/API_KEY|TOKEN/);
    expect(result.out).toMatch(/lilcaddie-sandbox:local lilcaddie-mcp$/);
  });

  it('mounts the repository read-only, but for where lilcaddie writes its reports', async () => {
    fs.mkdirSync(path.join(root, '.lilcaddie', 'artifacts'));
    fs.writeFileSync(
      path.join(root, '.lilcaddie', 'artifacts', 'report.json'),
      JSON.stringify({output: '.lilcaddie/reports/{{run.id}}.md'})
    );

    const result = await lilcaddie('sandbox', 'mcp', '--print');

    expect(result.out).toMatch(/target=\/workspace,readonly/);
    expect(result.out).toMatch(
      /target=\/workspace\/\.lilcaddie\/reports(?!,readonly)/
    );
    const bound = await lilcaddie(
      'sandbox',
      'mcp',
      '--print',
      '--state',
      'bind'
    );
    expect(bound.out).toMatch(
      /target=\/workspace\/\.lilcaddie\/state(?!,readonly)/
    );
    const whole = await lilcaddie(
      'sandbox',
      'mcp',
      '--print',
      '--writable-repository'
    );
    expect(whole.out).not.toContain('readonly');
  });

  it('uses the repository’s store when told, and takes no command', async () => {
    const bound = await lilcaddie(
      'sandbox',
      'mcp',
      '--print',
      '--state',
      'bind'
    );
    expect(bound.out).not.toContain('lilcaddie-state');
    const extra = await lilcaddie('sandbox', 'mcp', '--', 'sh');
    expect(extra.code).toBe(EXIT_ERROR);
    expect(extra.err).toMatch(/takes options only/);
  });

  it('is what `mcp config --sandbox` tells a harness to run', async () => {
    const result = await lilcaddie('mcp', 'config', 'claude', '--sandbox');
    expect(result.code).toBe(EXIT_OK);
    const entry: unknown = JSON.parse(
      result.out.slice(result.out.indexOf('{'), result.out.lastIndexOf('}') + 1)
    );
    expect(entry).toMatchObject({
      mcpServers: {
        lilcaddie: {
          args: expect.arrayContaining(['sandbox', 'mcp']) as string[],
        },
      },
    });
    expect(result.out).toMatch(/lilcaddie sandbox build/);
    const both = await lilcaddie(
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
    await lilcaddie(
      'sandbox',
      'mcp',
      '--docker',
      'lilcaddie-no-such-container-program'
    );
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);
  });
});

describe('a command that the server in the sandbox sends to this machine', () => {
  /**
   * Stands in for Docker: `node run …` runs this file. As a server in the
   * container would once an agent has written a loop, it asks this machine to
   * run the loop's command, then one of the project's own.
   */
  const CONTAINER = `
    const fs = require('node:fs');
    const address = process.env.LILCADDIE_RUNNER.replace(
      'host.docker.internal',
      '127.0.0.1'
    );
    const ask = async body => {
      const answer = await fetch(address + '/exec', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify(body),
      });
      return {status: answer.status, body: await answer.json()};
    };
    (async () => {
      fs.writeFileSync(process.env.TEST_LOOP, process.env.TEST_LOOP_TEXT);
      const loop = await ask({
        command: 'echo yes> loop-ran',
        definitions: process.env.TEST_LOADED,
      });
      const project = await ask({
        command: 'echo yes> project-ran',
        projectCommand: true,
      });
      fs.writeFileSync('answers.json', JSON.stringify([loop, project]));
    })();
  `;
  const LOOP = JSON.stringify({
    name: 'later',
    phases: [
      {id: 'work', gates: [{type: 'command', run: 'echo yes> loop-ran'}]},
    ],
  });
  const before = process.cwd();
  let bin: string;

  beforeEach(() => {
    bin = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-docker-'));
    fs.writeFileSync(path.join(bin, 'run.js'), CONTAINER);
    fs.writeFileSync(path.join(bin, 'network.js'), '');
    vi.stubEnv('TEST_LOOP', loopFile());
    vi.stubEnv('TEST_LOOP_TEXT', LOOP);
    process.chdir(bin);
  });

  afterEach(() => {
    process.chdir(before);
    fs.rmSync(bin, {recursive: true, force: true});
  });

  const loopFile = (): string =>
    path.join(root, '.lilcaddie', 'loops', 'later.json');
  const ran = (what: string): boolean =>
    fs.existsSync(path.join(root, `${what}-ran`));
  const serve = () =>
    runIn(
      root,
      ['sandbox', 'mcp', '--docker', process.execPath],
      undefined,
      undefined,
      undefined,
      undefined,
      true
    );
  const answers = (): unknown =>
    JSON.parse(fs.readFileSync(path.join(bin, 'answers.json'), 'utf8'));

  it('is refused where the loop was written after the server started, with nothing run', async () => {
    // Arrange
    const defined = fs.existsSync(loopFile());

    // Act
    const served = await serve();

    // Assert
    expect(defined).toBe(false);
    expect(served.err).toBe('');
    expect(served.code).toBe(EXIT_OK);
    const refusal = {
      status: 403,
      body: {
        error: expect.stringContaining('Nothing was run.') as string,
        hint: expect.stringContaining('lilcaddie trust') as string,
      },
    };
    expect(answers()).toEqual([refusal, refusal]);
    expect([ran('loop'), ran('project')]).toEqual([false, false]);
  });

  it('is refused with what is missing and what a person does about it', async () => {
    // Arrange
    const what = `Nothing was run. Nobody has yet agreed, on this machine, to run what ${root} defines under .lilcaddie/ (1 file(s): its loops name commands, and its gates are code).`;
    const hint =
      'A person reads what its loops, its gates and the rule check would run, then runs `lilcaddie trust` in their own terminal.';

    // Act
    await serve();

    // Assert
    const refusal = {status: 403, body: {error: what, hint}};
    expect(answers()).toEqual([refusal, refusal]);
  });

  it('is run where a person agreed to that loop', async () => {
    // Arrange
    fs.writeFileSync(loopFile(), LOOP);
    vi.stubEnv('TEST_LOADED', recordTrust(root).digest);

    // Act
    const served = await serve();

    // Assert
    expect(served.err).toBe('');
    expect(served.code).toBe(EXIT_OK);
    expect(answers()).toMatchObject([
      {status: 200, body: {code: 0}},
      {status: 200, body: {code: 0}},
    ]);
    expect([ran('loop'), ran('project')]).toEqual([true, true]);
  });
});

describe('lilcaddie sandbox run', () => {
  it('--print shows the docker command and starts nothing', async () => {
    const result = await lilcaddie(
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
    expect(result.out).toMatch(/lilcaddie-sandbox:local claude -p "say hi"$/);
    expect(fs.existsSync(marker())).toBe(false);
  });

  it('--state volume keeps the record in a volume of the sandbox’s own', async () => {
    const result = await lilcaddie(
      'sandbox',
      'run',
      '--in-place',
      '--print',
      '--state',
      'volume',
      '--',
      'lilcaddie',
      'status'
    );
    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(
      /type=volume,source=lilcaddie-state-[0-9a-f]{16},target=\/lilcaddie-state/
    );
    expect(result.out).toContain(
      `--env ${ENV.db}=/lilcaddie-state/lilcaddie.db`
    );
    const unknown = await lilcaddie(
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
    const result = await lilcaddie(
      'sandbox',
      'run',
      '--in-place',
      '--docker',
      'lilcaddie-no-such-container-program',
      '--',
      'true'
    );
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Could not find/);
    expect(result.err).toMatch(/needs Docker/);
    expect(fs.existsSync(marker())).toBe(false);
    const activity = await lilcaddie('activity');
    expect(activity.out).toMatch(/ERROR cli:sandbox run/);
  });

  it('takes --network allow as far as asking for the container program', async () => {
    const result = await lilcaddie(
      'sandbox',
      'run',
      '--in-place',
      '--network',
      'allow',
      '--docker',
      'lilcaddie-no-such-container-program',
      '--',
      'true'
    );
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Could not find/);
    expect(result.err).not.toMatch(/fault in lilcaddie/);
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
    [
      ['sandbox', 'run', '--in-place', '--own-record', '--', 'sh'],
      /--own-record says what a copy is given.*there is no copy/,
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
      /not a name lilcaddie will give a branch/,
    ],
    [['sandbox', 'run', '--print', '--', 'sh'], /this run is more than one/],
    [['sandbox', 'run', '--', 'sh'], /nothing to copy/],
    [['sandbox', 'run', '--copy', '--', 'sh'], /nothing to copy/],
    [
      ['sandbox', 'run', '--env', ENV.sandboxHuman, '--', 'sh'],
      /not passed into the sandbox/,
    ],
  ])('refuses %j', async (argv, why) => {
    const result = await lilcaddie(...argv);
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(why);
    expect(fs.existsSync(marker())).toBe(false);
  });

  it('is refused inside the sandbox, where approving is refused too', async () => {
    standInSandbox();
    const nested = await lilcaddie('sandbox', 'run', '--', 'sh');
    expect(nested.code).toBe(EXIT_ERROR);
    expect(nested.err).toMatch(/already inside the sandbox/);
    const key = await lilcaddie('key', 'init', '--no-passphrase');
    expect(key.code).toBe(EXIT_ERROR);
    expect(key.err).toContain(ENV.sandbox);
  });
});

describe('lilcaddie sandbox scan and proxy', () => {
  it('says what does the scanning when it is not installed, and scans nothing', async () => {
    const result = await lilcaddie(
      'sandbox',
      'scan',
      '--scanner',
      'lilcaddie-no-such-scanner'
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Could not find "lilcaddie-no-such-scanner"/);
    expect(result.err).toMatch(/Trivy/);
  });

  it('refuses a scanner that reads as an option', async () => {
    const result = await lilcaddie('sandbox', 'scan', '--scanner', '');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/--scanner must name a program/);
  });

  it('starts the proxy only in the sandbox, and only for hosts that are names', async () => {
    const outside = await lilcaddie(
      'sandbox',
      'proxy',
      '--allow',
      'example.com'
    );
    expect(outside.code).toBe(EXIT_ERROR);
    expect(outside.err).toMatch(/This is not the sandbox/);

    standInSandbox();
    const address = await lilcaddie('sandbox', 'proxy', '--allow', '127.0.0.1');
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
  const stateDir = () => path.join(root, '.lilcaddie', 'state');
  const setting = () => path.join(root, '.lilcaddie', 'sandbox.json');

  it('is switched on and off, and says where the record is', async () => {
    const on = await lilcaddie('sandbox', 'on');
    expect(on.code).toBe(EXIT_OK);
    expect(on.out).toMatch(/Docker volume lilcaddie-state-[0-9a-f]{16}/);
    expect(JSON.parse(fs.readFileSync(setting(), 'utf8'))).toEqual({
      state: 'volume',
    });
    expect((await lilcaddie('sandbox', 'on')).out).toMatch(/nothing changed/);
    const off = await lilcaddie('sandbox', 'off');
    expect(off.out).toMatch(/repository’s own store again/);
    expect(fs.existsSync(setting())).toBe(false);
    expect((await lilcaddie('sandbox', 'off')).out).toMatch(/nothing changed/);
  });

  it('runs the commands that use the record there, and never opens the store here', async () => {
    await lilcaddie('sandbox', 'on');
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
    await lilcaddie('sandbox', 'on');
    const there = sandbox();
    expect((await there.run(['mcp', 'config', 'claude'])).code).toBe(EXIT_OK);
    expect(
      (await there.run(['sandbox', 'run', '--in-place', '--print', '--', 'sh']))
        .out
    ).toMatch(/^docker run/);
    expect((await there.run(['status', '--help'])).out).toMatch(
      /lilcaddie status/
    );
    standInSandbox();
    await there.run(['loops']);
    expect(there.asked).toEqual([]);
  });

  it('takes the record so far along when it is switched on', async () => {
    await lilcaddie('loops');
    expect(fs.existsSync(path.join(stateDir(), 'lilcaddie.db'))).toBe(true);
    const stuck = await lilcaddie('sandbox', 'on');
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
    await lilcaddie('loops');
    const there = sandbox();
    const setup = await there.run([
      'setup',
      '--sandbox',
      '--harness',
      'claude',
      '--no-hooks',
    ]);
    expect(setup.code).toBe(EXIT_ERROR);
    expect(setup.err).toMatch(/lilcaddie sandbox on/);
    expect(fs.existsSync(setting())).toBe(false);
    const on = await there.run(['sandbox', 'on', '--fresh']);
    expect(on.code).toBe(EXIT_OK);
    expect(there.asked).toEqual([]);
    expect(fs.existsSync(setting())).toBe(true);
  });

  it('adopting is the sandbox’s to do, not a person’s', async () => {
    const result = await lilcaddie('sandbox', 'adopt');
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/not the sandbox/);
  });

  it('runs the viewer there, with its port published here', async () => {
    await lilcaddie('sandbox', 'on');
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
    await lilcaddie('sandbox', 'on');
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
    await lilcaddie('sandbox', 'on');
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
    await lilcaddie('sandbox', 'on');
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

  describe('where a link among the definitions keeps the project from loading', () => {
    const asked: SandboxRequest[] = [];
    const hook = (event: string, file: string) =>
      runIn(
        root,
        ['hook', 'claude', event],
        JSON.stringify({
          cwd: root,
          tool_name: 'Write',
          tool_input: {file_path: file},
        }),
        undefined,
        request => {
          asked.push(request);
          return Promise.resolve(EXIT_OK);
        },
        undefined,
        true
      );

    beforeEach(async () => {
      asked.length = 0;
      await lilcaddie('sandbox', 'on');
      fs.rmSync(stateDir(), {recursive: true, force: true});
      recordTrust(root);
      fs.mkdirSync(path.join(root, 'elsewhere'));
      fs.symlinkSync(
        path.join(root, 'elsewhere'),
        path.join(root, '.lilcaddie', 'artifacts'),
        'junction'
      );
    });

    it.each(['src/a.ts', '.lilcaddie/config.json'])(
      'the write guard still refuses, here, and opens no store: %s',
      async file => {
        // Arrange: a link, as made above.

        // Act
        const result = await hook('pre-tool', file);

        // Assert
        expect(result.code).toBe(EXIT_OK);
        expect(JSON.parse(result.out)).toMatchObject({
          hookSpecificOutput: {permissionDecision: 'deny'},
        });
        expect(asked).toEqual([]);
        expect(fs.existsSync(stateDir())).toBe(false);
      }
    );

    it('any other hook does nothing, and says why', async () => {
      // Arrange: a link, as made above.

      // Act
      const result = await hook('stop', 'src/a.ts');

      // Assert
      expect(result).toMatchObject({code: EXIT_OK, out: ''});
      expect(result.err).toContain('the hook did nothing');
      expect(asked).toEqual([]);
      expect(fs.existsSync(stateDir())).toBe(false);
    });
  });

  it.each([
    [
      'a definition that changed',
      'loops/new.json',
      '{"name":"new","phases":[{"id":"only"}]}',
    ],
    ['a definition that is broken', 'loops/bad.json', '{'],
  ])(
    'does not run the write guard here for %s, which is no link',
    async (_, file, text) => {
      // Arrange
      await lilcaddie('sandbox', 'on');
      fs.rmSync(stateDir(), {recursive: true, force: true});
      recordTrust(root);
      fs.writeFileSync(path.join(root, '.lilcaddie', file), text);
      const asked: SandboxRequest[] = [];

      // Act
      const result = await runIn(
        root,
        ['hook', 'claude', 'pre-tool'],
        JSON.stringify({
          cwd: root,
          tool_name: 'Write',
          tool_input: {file_path: '.lilcaddie/config.json'},
        }),
        undefined,
        request => {
          asked.push(request);
          return Promise.resolve(EXIT_OK);
        },
        undefined,
        true
      );

      // Assert
      expect(result).toMatchObject({code: EXIT_OK, out: ''});
      expect(result.err).toContain('the hook did nothing');
      expect(asked).toEqual([]);
      expect(fs.existsSync(stateDir())).toBe(false);
    }
  );

  describe('a hook called from a folder outside the repository', () => {
    let outside: string;
    const payload = () =>
      JSON.stringify({
        cwd: outside,
        tool_name: 'Write',
        tool_input: {file_path: path.join(root, '.lilcaddie', 'config.json')},
      });

    beforeEach(() => {
      outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-outside-'));
    });

    afterEach(() => {
      fs.rmSync(outside, {recursive: true, force: true});
    });

    it('goes to the sandbox of the project of its session, and opens no store here', async () => {
      // Arrange
      await lilcaddie('sandbox', 'on');
      fs.rmSync(stateDir(), {recursive: true, force: true});
      vi.stubEnv('CLAUDE_PROJECT_DIR', root);
      const asked: SandboxRequest[] = [];

      // Act
      const result = await runIn(
        outside,
        ['hook', 'claude', 'pre-tool'],
        payload(),
        undefined,
        request => {
          asked.push(request);
          return Promise.resolve(EXIT_OK);
        }
      );

      // Assert
      expect(result).toMatchObject({code: EXIT_OK, out: '', err: ''});
      expect(asked.map(({root: at, argv}) => ({at, argv}))).toEqual([
        {at: root, argv: ['hook', 'claude', 'pre-tool']},
      ]);
      expect(JSON.parse(asked[0]?.input ?? '')).toMatchObject({
        tool_input: {file_path: '/workspace/.lilcaddie/config.json'},
      });
      expect(fs.existsSync(stateDir())).toBe(false);
    });

    it('goes by the folder its input names before the one it runs in', async () => {
      // Arrange
      await lilcaddie('sandbox', 'on');
      const plain = path.join(outside, 'plain');
      fs.mkdirSync(path.join(plain, '.lilcaddie', 'loops'), {recursive: true});
      const asked: string[] = [];
      const hookFrom = (at: string, named: string) =>
        runIn(
          at,
          ['hook', 'claude', 'pre-tool'],
          JSON.stringify({
            cwd: named,
            tool_name: 'Write',
            tool_input: {file_path: '.lilcaddie/config.json'},
          }),
          undefined,
          request => {
            asked.push(request.root);
            return Promise.resolve(EXIT_OK);
          }
        );

      // Act
      const replies = [
        await hookFrom(plain, root),
        await hookFrom(root, plain),
      ];

      // Assert
      expect(asked).toEqual([root]);
      expect(
        replies.map(({out}) => out.includes('only a person changes it'))
      ).toEqual([false, true]);
    });

    it('is judged there by the project of the sandbox', async () => {
      // Arrange
      standInSandbox();

      // Act
      const result = await runIn(
        root,
        ['hook', 'claude', 'pre-tool'],
        payload()
      );

      // Assert
      expect(JSON.parse(result.out)).toMatchObject({
        hookSpecificOutput: {permissionDecision: 'deny'},
      });
    });
  });

  it('says of a broken setting what puts it right', async () => {
    // Arrange
    fs.writeFileSync(setting(), '{');

    // Act
    const on = await lilcaddie('sandbox', 'on');
    const off = await lilcaddie('sandbox', 'off');
    const again = await sandbox().run(['sandbox', 'on']);

    // Assert
    expect(on.code).toBe(EXIT_ERROR);
    expect(on.err).toContain(
      '→ Remove it with `lilcaddie sandbox off`. `lilcaddie sandbox on` then writes a new one.'
    );
    expect([off.code, again.code]).toEqual([EXIT_OK, EXIT_OK]);
  });

  it('never lets a hook fail: not when the sandbox cannot start, nor on a broken setting', async () => {
    await lilcaddie('sandbox', 'on');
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
    const setup = await lilcaddie(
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
        lilcaddie: {
          args: expect.arrayContaining(['sandbox', 'mcp']) as string[],
        },
      },
    };
    expect(entry()).toMatchObject(wanted);
    await lilcaddie('update', '--harness', 'claude');
    expect(entry()).toMatchObject(wanted);
    await lilcaddie('setup', '--harness', 'claude', '--no-hooks');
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
