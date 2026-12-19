import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {gateTypeDeclarations} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  stubHome,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_NOT_YET, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;
let home: string | undefined;

const HAS_FILE = `export default async (context, gate) => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const wanted = String(gate.options.file ?? 'README.md');
  const found = fs.existsSync(path.join(context.root, wanted));
  return {
    pass: found,
    message: found ? \`\${wanted} is there.\` : \`Add \${wanted}.\`,
  };
};
`;

/** Says, as its message, what `context.runChanges()` gave it. */
const RUN_CHANGES = `export default context => ({
  pass: true,
  message: JSON.stringify(context.runChanges()),
});
`;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-gate-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [{id: 'do', gates: [{type: 'custom', name: 'has-file'}]}],
  });
  writeFixture(root, '.lilcaddie/gates/has-file.mjs', HAS_FILE);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
  if (home !== undefined) fs.rmSync(home, {recursive: true, force: true});
  home = undefined;
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

const writeCase = (name: string, content: unknown): void => {
  writeFixture(root, `.lilcaddie/gate-tests/has-file/${name}.json`, content);
};

describe('gate test', () => {
  it('runs a gate on each of its cases, in a folder that stands in for the repository', async () => {
    writeCase('present', {
      description: 'the file is there',
      options: {file: 'NOTES.md'},
      tree: 'present',
      expect: {pass: true, message: 'NOTES.md is there'},
    });
    writeFixture(root, '.lilcaddie/gate-tests/has-file/present/NOTES.md', 'x');
    writeCase('absent', {
      options: {file: 'NOTES.md'},
      tree: 'absent',
      expect: {pass: false, message: 'Add NOTES.md'},
    });
    fs.mkdirSync(path.join(root, '.lilcaddie/gate-tests/has-file/absent'));

    const result = await lilcaddie('gate', 'test', 'has-file');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/✓ absent/);
    expect(result.out).toMatch(/✓ present — the file is there/);
    expect(result.out).toMatch(
      /2 case\(s\); none answered other than expected/
    );
  });

  it('answers "not yet" when a gate does not answer as a case expects', async () => {
    writeCase('wrong', {options: {file: 'nowhere.txt'}, expect: {pass: true}});

    const result = await lilcaddie('gate', 'test', 'has-file', '--json');

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(JSON.parse(result.out) as unknown).toMatchObject({
      schema: 'lilcaddie.gate-test/1',
      ok: false,
      cases: [
        {
          name: 'wrong',
          met: false,
          why: 'expected the gate to pass, and it failed.',
          result: {pass: false, type: 'custom'},
        },
      ],
    });
  });

  it('records no result and opens no store: a passed case ends no phase', async () => {
    writeCase('here', {options: {file: '.lilcaddie/loops/work.json'}});
    await lilcaddie('start', 'work');

    const tried = await lilcaddie('gate', 'test', 'has-file', 'here');
    expect(tried.code).toBe(EXIT_OK);

    const events = await lilcaddie('ledger', 'query', '--kind', 'gates.*');
    expect(events.out).toMatch(/No matching events/);
    expect((await lilcaddie('check')).code).toBe(EXIT_NOT_YET);
  });

  it('takes nothing for the gate from the command line', async () => {
    writeCase('here', {});

    const result = await lilcaddie(
      'gate',
      'test',
      'has-file',
      'here',
      '--options',
      '{"file":"x"}'
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/usage: lilcaddie gate test/);
  });

  it('refuses a case whose tree is outside its own folder', async () => {
    writeCase('escape', {tree: '../../..'});

    const result = await lilcaddie('gate', 'test', 'has-file');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/"tree" must name a folder beside the case/);
  });

  it('says what to write for a gate with no cases, or no file', async () => {
    const none = await lilcaddie('gate', 'test', 'has-file');
    expect(none.code).toBe(EXIT_ERROR);
    expect(none.err).toMatch(/has no cases to try it on/);

    const unknown = await lilcaddie('gate', 'test', 'no-such-gate');
    expect(unknown.code).toBe(EXIT_ERROR);
    expect(unknown.err).toMatch(/There is no custom gate "no-such-gate"/);
  });

  it('runs nothing until a person has agreed to the definitions, cases included', async () => {
    home = stubHome();
    const marker = path.join(root, 'ran.txt');
    writeFixture(
      root,
      '.lilcaddie/gates/has-file.mjs',
      `export default async (context) => {
  const fs = await import('node:fs');
  fs.writeFileSync(${JSON.stringify(marker)}, 'ran');
  return {pass: true, message: 'ran'};
};
`
    );
    writeCase('here', {});

    const result = await runIn(
      root,
      ['gate', 'test', 'has-file'],
      undefined,
      undefined,
      undefined,
      false,
      true
    );

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/Nothing was run\. Nobody has yet agreed/);
    expect(fs.existsSync(marker)).toBe(false);
  });
});

describe('gate test, and what a case says the run changed', () => {
  /** Tries the one case of a gate that reports what `runChanges()` gave it. */
  const tried = async (stated: unknown): Promise<unknown> => {
    writeFixture(root, '.lilcaddie/gates/run-changes.mjs', RUN_CHANGES);
    writeFixture(root, '.lilcaddie/gate-tests/run-changes/only.json', stated);
    const result = await lilcaddie('gate', 'test', 'run-changes', '--json');
    return JSON.parse(result.out) as unknown;
  };

  it('gives the gate the files a case states as `runChanges`, not its `changes`', async () => {
    // Arrange
    const stated = {
      changes: ['src/a.js'],
      runChanges: ['src/a.js', 'src/b.js'],
    };

    // Act
    const report = await tried(stated);

    // Assert
    expect(report).toMatchObject({
      cases: [{name: 'only', result: {message: '["src/a.js","src/b.js"]'}}],
    });
  });

  it('gives the gate a case’s `changes` as what the run changed, where it states no `runChanges`', async () => {
    // Arrange
    const stated = {changes: ['src/a.js', 'src/c.js']};

    // Act
    const report = await tried(stated);

    // Assert
    expect(report).toMatchObject({
      cases: [{name: 'only', result: {message: '["src/a.js","src/c.js"]'}}],
    });
  });

  it('gives the gate null where a case states `runChanges` as null, whatever its `changes`', async () => {
    // Arrange
    const stated = {changes: ['src/a.js'], runChanges: null};

    // Act
    const report = await tried(stated);

    // Assert
    expect(report).toMatchObject({
      cases: [{name: 'only', result: {message: 'null'}}],
    });
  });
});

describe('schema --write', () => {
  it('writes the types a custom gate is written against, naming every member of its context', async () => {
    const result = await lilcaddie('schema', '--write');
    expect(result.code).toBe(EXIT_OK);
    const written = fs.readFileSync(
      path.join(root, '.lilcaddie/schema/gate.d.ts'),
      'utf8'
    );
    expect(written).toBe(gateTypeDeclarations());
    for (const member of [
      'root',
      'phase',
      'exec',
      'evidence',
      'outputs',
      'approvals',
      'approvalProblems',
      'artifact',
      'phaseSnapshot',
      'fingerprint',
      'changes',
      'memories',
    ]) {
      expect(written).toMatch(new RegExp(`^  (readonly )?${member}[(:]`, 'm'));
    }
  });
});

describe('rehearse', () => {
  const recorded = async (): Promise<string[]> =>
    [...(await lilcaddie('ledger', 'query')).out.matchAll(/^#\d+ \S+ (\S+)/gm)]
      .map(match => match[1] ?? '')
      .filter(kind => kind !== 'activity.recorded');

  it("judges a phase's gates on the tree as it is, and records no run", async () => {
    const before = await lilcaddie('rehearse', 'work');

    expect(before.code).toBe(EXIT_NOT_YET);
    expect(before.out).toContain(
      'Rehearsal of work/do, on the working tree as it is. No run, gate result or evidence was recorded.'
    );
    expect(before.out).toContain('✗ custom:has-file — Add README.md.');

    writeFixture(root, 'README.md', '# Here\n');
    const after = await lilcaddie('rehearse', 'work');

    expect(after.code).toBe(EXIT_OK);
    expect(after.out).toContain('✓ custom:has-file — README.md is there.');
    const kinds = await recorded();
    expect(kinds).not.toContain('run.started');
    expect(kinds).not.toContain('gates.evaluated');
  });

  it('leaves a record that exists exactly as it was', async () => {
    await lilcaddie('start', 'work');
    const before = await recorded();

    await lilcaddie('rehearse', 'work');

    expect(await recorded()).toEqual(before);
    expect(before.filter(kind => kind === 'run.started')).toHaveLength(1);
  });

  it('rehearses the phase it is given, and says what a run will be asked for', async () => {
    writeFixture(root, '.lilcaddie/loops/notes.json', {
      name: 'notes',
      phases: [
        {id: 'write', gates: [{type: 'custom', name: 'has-file'}]},
        {id: 'check', gates: [{type: 'evidence', kind: 'checked'}]},
      ],
    });

    const result = await lilcaddie('rehearse', 'notes', '--phase', 'check');

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(result.out).toContain('Rehearsal of notes/check');
    expect(result.out).toContain('✗ evidence:checked');
    expect(result.out).not.toContain('has-file');
  });

  it('leaves out a gate that judges a rendered file, and renders none', async () => {
    writeFixture(root, '.lilcaddie/artifacts/report.json', {
      output: 'docs/report.md',
      template: 'report.md',
    });
    writeFixture(
      root,
      '.lilcaddie/artifacts/report.md',
      'Goal: {{run.goal}}\n'
    );
    writeFixture(root, 'docs/report.md', 'The real report.\n');
    writeFixture(root, '.lilcaddie/loops/reported.json', {
      name: 'reported',
      phases: [
        {
          id: 'report',
          artifacts: ['report'],
          gates: [{type: 'artifact', name: 'report'}],
        },
      ],
    });

    const result = await lilcaddie('rehearse', 'reported');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toContain('· artifact:report — left out');
    expect(fs.readFileSync(path.join(root, 'docs/report.md'), 'utf8')).toBe(
      'The real report.\n'
    );
  });

  it('names the phases there are when asked for one that is not', async () => {
    const result = await lilcaddie('rehearse', 'work', '--phase', 'ship');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('Loop "work" has no phase "ship".');
    expect(result.err).toContain('Its phases: do.');
  });

  it('prints one document for a script', async () => {
    const result = await lilcaddie('rehearse', 'work', '--json');

    expect(result.code).toBe(EXIT_NOT_YET);
    expect(JSON.parse(result.out)).toMatchObject({
      schema: 'lilcaddie.rehearsal/1',
      loop: 'work',
      phase: 'do',
      pass: false,
      skipped: [],
    });
  });
});
