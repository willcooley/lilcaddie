import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {LilCaddieError, canonicalJson} from '@lilcaddie/shared';
import {EXAMPLE_BINDINGS} from '@lilcaddie/standards';
import {writeFixture} from '@lilcaddie/testing';

import {MAX_GATE_EVIDENCE_CHARS, NOT_JUDGED} from '../loop/definition.js';
import {builtInBasis} from '../loop/gates.js';
import {
  judgeCases,
  judgeCommand,
  quoteArgument,
  readAnswers,
  runCases,
} from './checks.js';
import {tryBinding} from './bindings.js';
import {fitted} from './gate.js';
import {judgeGrep, memoryFiles} from './grep.js';
import {bundledLibrary} from './library.js';
import {
  readBindings,
  readProfile,
  readProjectPacks,
  readStandardsDocument,
} from './project.js';
import type {StandardsRecord} from './record.js';
import {bindingSchema} from './schema.js';
import {readTags} from './spec.js';

const library = bundledLibrary();

describe('an "absent" grep check', () => {
  const grep = {
    type: 'grep' as const,
    flags: '',
    absent: true,
    every: false,
  };

  it('is not judged when no file matches its paths, rather than passing on nothing', () => {
    // Arrange
    const files = memoryFiles([
      {path: 'orders/src/main/java/Shop.java', content: 'class Shop {}\n'},
    ]);

    // Act
    const verdict = judgeGrep(
      {...grep, paths: ['src/main/**/*.java'], pattern: 'System\\.out'},
      files,
      {}
    );

    // Assert
    expect(verdict.status).toBe('unjudged');
    expect(verdict.detail).toContain('No file matches src/main/**/*.java');
  });

  it('passes when the files it reads do not hold the pattern', () => {
    // Arrange
    const files = memoryFiles([
      {path: 'src/main/java/Shop.java', content: 'class Shop {}\n'},
    ]);

    // Act
    const verdict = judgeGrep(
      {...grep, paths: ['src/main/**/*.java'], pattern: 'System\\.out'},
      files,
      {}
    );

    // Assert
    expect(verdict.status).toBe('pass');
  });
});

describe('a case that requires a value not to match', () => {
  const escape = library.library.controls.find(
    one => one.id === 'files.name-cannot-escape'
  );
  const check = escape?.checks[0];
  if (check?.type !== 'cases') throw new Error('expected a cases check');

  it('fails when the adapter leaves the value out', () => {
    // Act
    const verdict = judgeCases(check, {
      ok: true,
      answers: readAnswers('{"case":0,"output":{"accepted":true}}'),
    });

    // Assert
    expect(verdict.status).toBe('fail');
    expect(verdict.detail).toContain('storedAs = null');
  });

  it('passes when the adapter says the file is stored nowhere', () => {
    // Act
    const verdict = judgeCases(check, {
      ok: true,
      answers: readAnswers(
        '{"case":0,"output":{"accepted":false,"storedAs":null}}'
      ),
    });

    // Assert
    expect(verdict.status).toBe('pass');
  });

  it('fails when the stored name climbs out of its folder', () => {
    // Act
    const verdict = judgeCases(check, {
      ok: true,
      answers: readAnswers(
        '{"case":0,"output":{"accepted":true,"storedAs":"../../escape.png"}}'
      ),
    });

    // Assert
    expect(verdict.status).toBe('fail');
  });
});

describe('a Capabilities heading', () => {
  it('may be closed with number signs', () => {
    expect(readTags('## Capabilities ##\n\n- none\n').ok).toBe(true);
  });

  it('is read in time that does not grow with the square of the spaces after it', () => {
    // Arrange
    const long = `## Capabilities${' '.repeat(200_000)}x\n`;

    // Act
    const began = performance.now();
    const read = readTags(long);

    // Assert
    expect(read.ok).toBe(false);
    expect(performance.now() - began).toBeLessThan(2_000);
  });
});

describe('a Capabilities bullet', () => {
  it('is refused when it lists more than one tag', () => {
    // Act
    const read = readTags(
      '## Capabilities\n\n- serves-http, has-sessions\n- pattern: saga; pattern: cqrs\n'
    );

    // Assert
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.problem).toContain('list more than one tag');
    expect(read.problem).toContain('"serves-http, has-sessions"');
  });

  it('keeps words after a comma that are not a tag of their own', () => {
    // Act
    const read = readTags(
      '## Capabilities\n\n- handles-passwords, for the sign-in form\n'
    );

    // Assert
    expect(read).toEqual({
      ok: true,
      tags: {capabilities: ['handles-passwords'], patterns: []},
    });
  });
});

describe('a binding with an adapter', () => {
  let root: string;
  const BINDING = '.lilcaddie/standards/bindings/express.json';
  const binding = {
    framework: 'express',
    adapter: {
      command: 'node scripts/adapter.mjs',
      files: ['scripts/adapter.mjs'],
    },
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-adapter-'));
  });

  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('has a hash that changes when a file its adapter runs changes', () => {
    // Arrange
    writeFixture(root, BINDING, JSON.stringify(binding));
    writeFixture(root, 'scripts/adapter.mjs', 'answer(realCode);\n');
    const [before] = readBindings(root);
    writeFixture(root, 'scripts/adapter.mjs', 'answer(whatIsExpected);\n');

    // Act
    const [after] = readBindings(root);

    // Assert
    expect(before?.ok).toBe(true);
    expect(after?.ok).toBe(true);
    if (before?.ok !== true || after?.ok !== true) return;
    expect(after.hash).not.toBe(before.hash);
  });

  it('cannot be read when a file its adapter runs is missing', () => {
    // Arrange
    writeFixture(root, BINDING, JSON.stringify(binding));

    // Act
    const [read] = readBindings(root);

    // Assert
    expect(read?.ok).toBe(false);
    if (read?.ok !== false) return;
    expect(read.problem).toContain('scripts/adapter.mjs could not be read');
  });

  it('is invalid when it names no file its adapter runs', () => {
    // Arrange
    writeFixture(
      root,
      BINDING,
      JSON.stringify({
        framework: 'express',
        adapter: {command: 'node scripts/adapter.mjs'},
      })
    );

    // Act
    const [read] = readBindings(root);

    // Assert
    expect(read?.ok).toBe(false);
  });
});

describe('the evidence a standards gate keeps', () => {
  const record = (controls: number): StandardsRecord => ({
    stage: 'resolve',
    manifest: 'm'.repeat(64),
    library: {version: '0.3.0', hash: 'h'.repeat(64)},
    level: 2,
    controls: Array.from(
      {length: controls},
      (_, index) => `org.rule-number-${index}`
    ),
  });

  it('is kept whole when it fits', () => {
    // Act
    const evidence = fitted(record(3), {changes: {added: ['a'], removed: []}});

    // Assert
    expect(evidence).toEqual({
      standards: record(3),
      changes: {added: ['a'], removed: []},
    });
  });

  it('gives its long lists as counts, so the record stays readable', () => {
    // Arrange
    const added = Array.from(
      {length: 600},
      (_, index) => `org.added-rule-${index}`
    );

    // Act
    const evidence = fitted(record(300), {changes: {added, removed: []}});

    // Assert
    expect(evidence).toEqual({
      standards: record(300),
      changes: {added: {count: 600}, removed: {count: 0}},
    });
  });

  it('leaves room for the basis the gate runner adds', () => {
    // Arrange
    const spare = (length: number) => ({spec: 's'.repeat(length)});
    const used = canonicalJson({standards: record(3), ...spare(0)}).length;

    // Act
    const longest = Array.from({length: 100}, (_, less) =>
      fitted(record(3), spare(MAX_GATE_EVIDENCE_CHARS - used - less))
    ).find(one => one !== null);

    // Assert
    expect(
      canonicalJson({...longest, basis: NOT_JUDGED}).length
    ).toBeLessThanOrEqual(MAX_GATE_EVIDENCE_CHARS);
  });

  it('is refused when the record alone does not fit', () => {
    // Act
    const evidence = fitted(record(900), {});

    // Assert
    expect(evidence).toBeNull();
  });
});

describe('what a standards gate says its verdict rests on', () => {
  it('claims no more than what the project’s adapter or command said, at enforce', () => {
    // Act
    const bases = (['resolve', 'bindings', 'approved', 'enforce'] as const).map(
      stage =>
        builtInBasis({
          id: `standards-${stage}`,
          type: 'standards',
          stage,
          requireSetup: true,
        })
    );

    // Assert
    expect(bases).toEqual(['files', 'files', 'approval', 'exit-code']);
  });
});

describe('the profile of a project', () => {
  let root: string;
  const PROFILE = '.lilcaddie/standards/profile.json';

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-profile-'));
  });

  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('says so where a folder stands in its place', () => {
    // Arrange
    fs.mkdirSync(path.join(root, PROFILE), {recursive: true});

    // Act
    const profile = readProfile(root);

    // Assert
    expect(profile).toEqual({
      found: true,
      document: {
        ok: false,
        path: PROFILE,
        problem: `${PROFILE} is not an ordinary file.`,
      },
    });
  });

  // /dev/null stands for /dev/zero, whose size is 0 as well and which never ends.
  it.runIf(process.platform !== 'win32')(
    'is not read from a device that a link leads to',
    () => {
      // Arrange
      fs.mkdirSync(path.dirname(path.join(root, PROFILE)), {recursive: true});
      fs.symlinkSync('/dev/null', path.join(root, PROFILE));

      // Act
      const profile = readProfile(root);

      // Assert
      expect(profile).toEqual({
        found: true,
        document: {
          ok: false,
          path: PROFILE,
          problem: `${PROFILE} leads outside the project.`,
        },
      });
    }
  );
});

describe('the packs of a project', () => {
  let root: string;
  const PACKS = '.lilcaddie/standards/packs';

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-packs-'));
  });

  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('are none when it has no folder for them', () => {
    expect(readProjectPacks(root)).toEqual([]);
  });

  it('say so when there are more files than are read', () => {
    // Arrange
    for (let pack = 0; pack < 51; pack++)
      writeFixture(root, `${PACKS}/pack-${pack}.json`, '{}');

    // Act
    const last = readProjectPacks(root).at(-1);

    // Assert
    expect(last).toMatchObject({ok: false, path: PACKS});
    expect(last?.ok === false ? last.problem : '').toContain(
      'holds 51 JSON files'
    );
  });

  it('say so when the folder cannot be read', () => {
    // Arrange
    writeFixture(root, PACKS, 'a file where the folder should be');

    // Act
    const read = readProjectPacks(root);

    // Assert
    expect(read).toHaveLength(1);
    expect(read[0]).toMatchObject({ok: false, path: PACKS});
  });
});

describe('a path given to a shell command', () => {
  it('is in single quotes on POSIX, so nothing in it is run', () => {
    expect(quoteArgument("/tmp/it's $(touch x)", 'linux')).toBe(
      `'/tmp/it'\\''s $(touch x)'`
    );
  });

  it('is in double quotes on Windows', () => {
    expect(quoteArgument('C:\\my app', 'win32')).toBe('"C:\\my app"');
  });

  it('does not take the closing quote with it when it ends in a backslash on Windows', () => {
    expect(quoteArgument('C:\\', 'win32')).toBe('"C:\\\\"');
    expect(quoteArgument('a\\"b', 'win32')).toBe('"a\\\\\\"b"');
  });

  it('is as it stands where it needs no quotes, for a machine with another shell', () => {
    for (const platform of ['linux', 'win32'] as const) {
      expect(quoteArgument('.', platform)).toBe('.');
      expect(quoteArgument('.lilcaddie/state/a-1.jsonl', platform)).toBe(
        '.lilcaddie/state/a-1.jsonl'
      );
    }
  });

  it('is quoted where it could be read as an option', () => {
    expect(quoteArgument('-rf', 'linux')).toBe("'-rf'");
  });

  it('reaches the command as it is when it holds a replacement pattern', async () => {
    // Arrange
    const ran: string[] = [];
    const target = '/tmp/a$&b$$c';

    // Act
    await judgeCommand(
      {type: 'command', run: 'check {{target}}', expectExit: 0},
      {
        exec: command => {
          ran.push(command);
          return Promise.resolve({code: 0, timedOut: false, output: ''});
        },
      },
      target
    );

    // Assert
    expect(ran).toEqual([`check ${quoteArgument(target)}`]);
  });
});

describe('a check whose command is refused for want of an agreement', () => {
  let root: string;
  const refused = new LilCaddieError('Nothing was run. Nobody has agreed.', {
    code: 'E_UNTRUSTED',
    hint: 'Agree first.',
  });

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-refused-'));
  });

  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
  });

  const judged = (error: Error) =>
    judgeCommand(
      {type: 'command', run: 'depcruise src', expectExit: 0},
      {exec: () => Promise.reject(error)},
      root
    );

  function sent(error: Error) {
    const controls = library.library.controls.filter(
      one => one.id === 'auth.password.min-length'
    );
    return runCases(controls, {
      root,
      files: memoryFiles([]),
      fileSets: {},
      binding: bindingSchema.parse({
        framework: 'express',
        adapter: {command: 'node adapter.mjs', files: ['adapter.mjs']},
      }),
      noBinding: '',
      exec: () => Promise.reject(error),
      wrote: () => undefined,
    });
  }

  const tried = (error: Error) =>
    tryBinding(
      library.library,
      bindingSchema.parse({
        framework: 'shell',
        concepts: {
          layering: {
            means: 'a dependency rule',
            check: {type: 'command', run: 'depcruise src'},
            samples: {
              good: [{path: 'a.ts', content: ''}],
              bad: [{path: 'b.ts', content: ''}],
            },
          },
        },
      }),
      {runtime: {root, exec: () => Promise.reject(error)}}
    );

  it.each([
    ['a command check', judged],
    ['the adapter', sent],
    ['a trial of a binding’s own check', tried],
  ])('is refused with it, where it is %s', async (_what, ask) => {
    // Arrange
    const error = refused;

    // Act
    const outcome = await ask(error).catch((thrown: unknown) => thrown);

    // Assert
    expect(outcome).toBe(refused);
  });

  it('is only not judged, where a command check fails to run for another reason', async () => {
    // Arrange
    const error = new Error('disk on fire');

    // Act
    const verdict = await judged(error);

    // Assert
    expect(verdict).toEqual({
      status: 'unjudged',
      detail: '`depcruise src` could not be run: disk on fire',
    });
  });

  it('is only not judged, where the adapter fails to run for another reason', async () => {
    // Arrange
    const error = new Error('disk on fire');

    // Act
    const answers = await sent(error);

    // Assert
    expect([...answers.values()]).toEqual([
      {
        ok: false,
        status: 'unjudged',
        detail: 'The adapter `node adapter.mjs` could not be run: disk on fire',
      },
    ]);
  });
});

describe('the files of a project’s standards folder', () => {
  const STANDARDS = '.lilcaddie/standards';
  const PROFILE = `${STANDARDS}/profile.json`;
  const PACKS = `${STANDARDS}/packs`;
  const BINDINGS = `${STANDARDS}/bindings`;
  let base: string;
  let root: string;
  let outside: string;

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-documents-'));
    root = path.join(base, 'app');
    outside = path.join(base, 'outside');
    fs.mkdirSync(path.join(root, '.lilcaddie'), {recursive: true});
    fs.mkdirSync(outside);
  });

  afterEach(() => {
    fs.rmSync(base, {recursive: true, force: true});
  });

  const packOf = (id: string): Readonly<Record<string, unknown>> => ({
    id,
    title: 'Order rules',
    controls: [
      {
        id: `${id}.total-not-negative`,
        title: 'An order total is never negative',
        domain: 'business',
        checks: [
          {type: 'grep', paths: ['src/**/*.ts'], pattern: 'assertTotal'},
        ],
      },
    ],
  });

  const link = (target: string, relative: string): void => {
    fs.symlinkSync(target, path.join(root, relative), 'junction');
  };

  it('leave out the profile that a link leads to outside the project', () => {
    // Arrange
    writeFixture(outside, 'profile.json', {profile: 'public'});
    link(outside, STANDARDS);

    // Act
    const profile = readProfile(root);

    // Assert
    expect(profile).toEqual({
      found: true,
      document: {
        ok: false,
        path: PROFILE,
        problem: `${PROFILE} leads outside the project.`,
      },
    });
  });

  it('leave out one that is asked for by its path, where a link leads outside the project', () => {
    // Arrange
    writeFixture(outside, 'packs/orders.json', packOf('orders'));
    link(outside, STANDARDS);

    // Act
    const read = readStandardsDocument(root, `${PACKS}/orders.json`);

    // Assert
    expect(read).toEqual({
      kind: 'pack',
      document: {
        ok: false,
        path: `${PACKS}/orders.json`,
        problem: `${PACKS}/orders.json leads outside the project.`,
      },
    });
  });

  it('leave out the folder of packs where it is a link that leads outside the project', () => {
    // Arrange
    writeFixture(outside, 'orders.json', packOf('orders'));
    fs.mkdirSync(path.join(root, STANDARDS));
    link(outside, PACKS);

    // Act
    const packs = readProjectPacks(root);

    // Assert
    expect(packs).toEqual([
      {
        ok: false,
        path: PACKS,
        problem: `${PACKS} leads outside the project.`,
      },
    ]);
  });

  it('leave out each binding that a link leads to outside the project', () => {
    // Arrange
    writeFixture(outside, 'angular.json', EXAMPLE_BINDINGS['angular']);
    fs.mkdirSync(path.join(root, STANDARDS), {recursive: true});
    link(outside, BINDINGS);

    // Act
    const bindings = readBindings(root);

    // Assert
    expect(bindings).toHaveLength(1);
    expect(bindings[0]?.ok === false ? bindings[0].problem : '').toMatch(
      / leads outside the project\.$/
    );
  });

  it('are read through a link that stays in the project', () => {
    // Arrange
    writeFixture(root, 'rules/profile.json', {profile: 'public'});
    writeFixture(root, 'rules/packs/orders.json', packOf('orders'));
    link(path.join(root, 'rules'), STANDARDS);

    // Act
    const read = [
      readStandardsDocument(root, PROFILE)?.document,
      ...readProjectPacks(root),
    ];

    // Assert
    expect(read).toMatchObject([
      {ok: true, path: PROFILE},
      {ok: true, path: `${PACKS}/orders.json`},
    ]);
  });

  it('show nothing of what one holds that is not JSON', () => {
    // Arrange
    writeFixture(root, PROFILE, 'private words, no JSON\n');

    // Act
    const profile = readProfile(root);

    // Assert
    expect(profile).toEqual({
      found: true,
      document: {
        ok: false,
        path: PROFILE,
        problem: `${PROFILE} is not JSON.`,
      },
    });
  });

  it('say what is wrong with one in 500 characters at most', () => {
    // Arrange
    writeFixture(root, `${PACKS}/orders.json`, {
      id: 'orders',
      title: 'Order rules',
      controls: Array.from({length: 200}, () => ({})),
    });

    // Act
    const [read] = readProjectPacks(root);

    // Assert
    const problem = read?.ok === false ? read.problem : '';
    expect(problem.length).toBeLessThanOrEqual(500);
    expect(problem.startsWith(`${PACKS}/orders.json is not valid:\n`)).toBe(
      true
    );
  });

  describe('with rule packs of 10 MB together', () => {
    const MAX_FILE_BYTES = 1_048_576;
    const names = Array.from({length: 10}, (_, index) => `pack-${index}`);

    beforeEach(() => {
      for (const name of names) {
        writeFixture(
          root,
          `${PACKS}/${name}.json`,
          JSON.stringify(packOf(name)).padEnd(MAX_FILE_BYTES)
        );
      }
    });

    it('are all read', () => {
      // Arrange
      const paths = names.map(name => `${PACKS}/${name}.json`);

      // Act
      const read = readProjectPacks(root);

      // Assert
      expect(read.map(one => [one.path, one.ok])).toEqual(
        paths.map(file => [file, true])
      );
    });

    it('name the one that passes them, and still give the others', () => {
      // Arrange
      const last = `${PACKS}/pack-9z.json`;
      writeFixture(root, last, packOf('more'));

      // Act
      const read = readProjectPacks(root);

      // Assert
      expect(read.filter(one => one.ok).map(one => one.path)).toEqual(
        names.map(name => `${PACKS}/${name}.json`)
      );
      expect(read.filter(one => !one.ok)).toEqual([
        {
          ok: false,
          path: last,
          problem: `${last} was not read: the files of this folder are larger than 10 MB together.`,
        },
      ]);
    });
  });
});
