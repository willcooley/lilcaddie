import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {isLooprigError} from '@looprig/shared';
import {clearLooprigEnv, thrownBy, writeFixture} from '@looprig/testing';

import {parseLoop} from '../loop/definition.js';
import {
  DEFINITION_KINDS,
  definitionJsonSchema,
  loadProject,
  openProject,
  type OpenProject,
} from './project.js';

let root: string;
const sessions: OpenProject[] = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-gates-'));
  clearLooprigEnv();
});

afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

function project(): OpenProject {
  const session = openProject(root);
  sessions.push(session);
  return session;
}

/** A loop whose only gate is the custom gate `ready`, given `options`. */
function writeLoop(options: Record<string, unknown> = {}): void {
  write('.looprig/loops/work.json', {
    name: 'work',
    phases: [
      {
        id: 'do',
        onFail: {retry: 10},
        gates: [{type: 'custom', name: 'ready', options}],
      },
    ],
  });
}

const gateFile = '.looprig/gates/ready.mjs';

describe('a custom gate in .looprig/gates', () => {
  it('judges the phase, with the context and the options the loop gave it', async () => {
    writeLoop({file: 'READY', word: 'go'});
    write(
      gateFile,
      `import * as fs from 'node:fs';
import * as path from 'node:path';
export default (context, gate) => {
  const file = path.join(context.root, gate.options.file);
  const pass = fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(gate.options.word);
  return {pass, message: pass ? 'ready' : \`Write "\${gate.options.word}" into \${gate.options.file}.\`};
};`
    );
    const {engine} = project();
    engine.startRun('work');

    const failing = await engine.checkGates();
    expect(failing).toMatchObject([
      {gate: 'custom:ready', pass: false, message: 'Write "go" into READY.'},
    ]);

    write('READY', 'go');
    expect((await engine.advance()).outcome).toBe('completed');
  });

  it('may be asynchronous and run a command through the context', async () => {
    writeLoop();
    write(
      gateFile,
      `export default async context => {
  const result = await context.exec('git --version');
  return {pass: result.code === 0, message: result.output.trim() || 'git did not run'};
};`
    );
    const {engine} = project();
    engine.startRun('work');
    const [result] = await engine.checkGates();
    expect(result).toMatchObject({pass: true});
    expect(result?.message).toMatch(/git version/);
  });

  it('is not run by loading the project, only by judging the gate', () => {
    writeLoop();
    write(
      gateFile,
      `import * as fs from 'node:fs';
fs.writeFileSync(${JSON.stringify(path.join(os.tmpdir(), 'unused'))} + '-never', 'x');
throw new Error('this module must not be imported at load');`
    );
    // Loading, opening and reading the status all leave the module alone.
    expect(Object.keys(loadProject(root).gates)).toEqual(['ready']);
    const {engine} = project();
    engine.startRun('work');
    expect(engine.status().run?.status).toBe('active');
  });

  it('once edited, stops the run it was judging until a person accepts the edit', async () => {
    writeLoop();
    write(gateFile, 'export default () => ({pass: false, message: "first"});');
    const {engine} = project();
    engine.startRun('work');
    expect((await engine.checkGates())[0]?.message).toBe('first');

    // The edit an agent would make to get past its own gate.
    write(gateFile, 'export default () => ({pass: true, message: "second"});');
    const refused = await engine.checkGates().then(
      () => undefined,
      (error: unknown) => error
    );
    expect(isLooprigError(refused, 'E_DRIFT')).toBe(true);
    expect(await engine.advance().catch((error: unknown) => error)).toSatisfy(
      error => isLooprigError(error, 'E_DRIFT')
    );
    expect(engine.currentRun()).toMatchObject({status: 'active', iteration: 0});
  });

  it('runs as edited once accepted, in a process that already ran the old one', async () => {
    writeLoop();
    write(gateFile, 'export default () => ({pass: false, message: "first"});');
    const {engine} = project();
    engine.startRun('work');
    expect((await engine.checkGates())[0]?.message).toBe('first');

    write(gateFile, 'export default () => ({pass: false, message: "second"});');
    expect(engine.repin(undefined, {by: 'chris'}).changed).toBe(true);
    // Node caches a module by URL; the edited file must still be what runs.
    expect((await engine.checkGates())[0]?.message).toBe('second');
  });

  it('is pinned together with the files it imports from beside it', async () => {
    writeLoop();
    write('.looprig/gates/lib/verdict.mjs', 'export const pass = false;');
    write(
      gateFile,
      `import {pass} from './lib/verdict.mjs';
export default () => ({pass, message: 'as the helper says'});`
    );
    const {engine} = project();
    engine.startRun('work');
    expect((await engine.checkGates())[0]?.pass).toBe(false);

    write('.looprig/gates/lib/verdict.mjs', 'export const pass = true;');
    const refused = await engine.checkGates().then(
      () => undefined,
      (error: unknown) => error
    );
    expect(isLooprigError(refused, 'E_DRIFT')).toBe(true);
  });

  it.each([
    [
      'throws',
      'export default () => { throw new Error("boom"); };',
      /could not be evaluated: boom/,
    ],
    ['has a syntax error', 'export default ( => {', /could not be evaluated/],
    [
      'has no default export',
      'export const gate = () => ({pass: true, message: "x"});',
      /does not export a default function/,
    ],
    [
      'returns something that is not a result',
      'export default () => "yes";',
      /returned "yes" instead of \{ pass: boolean, message: string \}/,
    ],
    [
      'returns a pass with no message',
      'export default () => ({pass: true});',
      /instead of \{ pass: boolean, message: string \}/,
    ],
  ])('fails closed when it %s', async (_label, source, message) => {
    writeLoop();
    write(gateFile, source);
    const {engine} = project();
    engine.startRun('work');
    const [result] = await engine.checkGates();
    expect(result?.pass).toBe(false);
    expect(result?.message).toMatch(message);
  });

  it('a gate passed in code replaces a file of the same name', async () => {
    writeLoop();
    write(gateFile, 'export default () => ({pass: false, message: "file"});');
    const session = openProject(root, {
      gates: {ready: () => ({pass: true, message: 'code'})},
    });
    sessions.push(session);
    session.engine.startRun('work');
    expect((await session.engine.checkGates())[0]?.message).toBe('code');
  });

  it('refuses a file whose name cannot be a gate name, naming the file', () => {
    writeLoop();
    write('.looprig/gates/Not A Name.mjs', 'export default () => ({});');
    const error = thrownBy(() => loadProject(root));
    expect(isLooprigError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(String(error)).toContain('.looprig/gates/Not A Name.mjs');
  });

  it('ignores files that are not .mjs, and a project with no gates folder', () => {
    writeLoop();
    expect(loadProject(root).gates).toEqual({});
    write('.looprig/gates/README.md', '# notes');
    write('.looprig/gates/helper.js', 'export default 1;');
    expect(loadProject(root).gates).toEqual({});
  });
});

describe('JSON Schemas for definition files', () => {
  it.each(DEFINITION_KINDS)(
    'has one for a %s file, closed to unknown keys',
    kind => {
      const schema = definitionJsonSchema(kind);
      expect(schema).toMatchObject({
        type: 'object',
        additionalProperties: false,
      });
      // It must survive being written to a file and read by an editor.
      expect(JSON.parse(JSON.stringify(schema))).toEqual(schema);
    }
  );

  it('describes every gate type a loop may use', () => {
    const text = JSON.stringify(definitionJsonSchema('loop'));
    for (const type of ['command', 'file', 'grep', 'evidence', 'custom']) {
      expect(text).toContain(`"const":"${type}"`);
    }
  });

  it('every definition file may name its schema, and a loop hashes the same with or without', () => {
    const loop = {name: 'work', phases: [{id: 'do'}]};
    expect(
      parseLoop({$schema: '../schema/loop.schema.json', ...loop}, 'a').hash
    ).toBe(parseLoop(loop, 'a').hash);

    write('.looprig/loops/work.json', {$schema: 'x', ...loop});
    write('.looprig/config.json', {$schema: 'x', policy: {retry: 1}});
    write('.looprig/orchestrator.json', {
      $schema: 'x',
      routes: [{id: 'first', to: 'work'}],
    });
    write('.looprig/artifacts/report.json', {
      $schema: 'x',
      output: 'docs/{{run.id}}.md',
      template: 'report.md',
    });
    write('.looprig/artifacts/report.md', '# {{loop.name}}');
    const loaded = loadProject(root);
    expect(loaded.policy.retry).toBe(1);
    expect(loaded.orchestrator?.routes).toHaveLength(1);
    expect([...loaded.artifacts.keys()]).toEqual(['report']);
  });
});

describe('artifacts and the new project folders', () => {
  it.each(['gates', 'skills', 'commands', 'schema'])(
    'an artifact may not be written into .looprig/%s',
    async folder => {
      write('.looprig/loops/work.json', {
        name: 'work',
        phases: [{id: 'do', artifacts: ['report']}],
      });
      write('.looprig/artifacts/report.json', {
        output: `.looprig/${folder}/x.mjs`,
        template: 'report.md',
      });
      write('.looprig/artifacts/report.md', 'export default 1;');
      const {engine} = project();
      engine.startRun('work');
      const error = await engine.advance().then(
        () => undefined,
        (caught: unknown) => caught
      );
      expect(String(error)).toMatch(/which looprig or git depends on/);
      expect(fs.existsSync(path.join(root, `.looprig/${folder}/x.mjs`))).toBe(
        false
      );
    }
  );
});
