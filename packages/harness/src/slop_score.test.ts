import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {execCommand} from '@lilcaddie/core';
import {allowLongTests, printFile, writeFixture} from '@lilcaddie/testing';

allowLongTests();

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/slop-score.mjs', import.meta.url)
);

const outcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string(),
  evaluated: z.boolean().optional(),
  evidence: z
    .object({
      percent: z.number(),
      lines: z.number(),
      flagged: z.number(),
      byCategory: z.record(z.string(), z.number()),
      wholeFiles: z.number(),
      notRun: z.array(z.string()),
      findings: z.array(
        z.object({file: z.string(), line: z.number(), category: z.string()})
      ),
    })
    .optional(),
});

const LONG_PATH = process.platform === 'win32' ? '\\\\?\\' : '';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-slop-'));
  git('init', '--quiet');
  write('README.md', 'A shop.\n');
  commit();
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

function git(...args: string[]): void {
  execFileSync('git', args, {cwd: root, stdio: 'ignore'});
}

function commit(): void {
  git('add', '--all');
  git(
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.test',
    'commit',
    '--quiet',
    '--message',
    'baseline'
  );
}

function write(relative: string, content: string): void {
  writeFixture(root, relative, content);
}

const clean = (count: number, prefix = 'price'): string[] =>
  Array.from(
    {length: count},
    (_, index) => `export const ${prefix}${index} = ${index};`
  );

const file = (lines: readonly string[]): string => `${lines.join('\n')}\n`;

async function judge(
  options: Readonly<Record<string, unknown>>,
  changed: readonly string[] | null
): Promise<z.infer<typeof outcomeSchema>> {
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('slop-score.mjs has no default export to run.');
  }
  const context = {
    root,
    exec: (command: string) => execCommand(root, command),
    outputs: () => ({}),
    changes: () => changed,
  };
  const returned: unknown = await (
    gate as (context: unknown, gate: unknown) => unknown
  )(context, {type: 'custom', name: 'slop-score', id: 'slop-score', options});
  return outcomeSchema.parse(returned);
}

const SLOP = [
  '// Added the retry helper',
  '// TODO make this faster',
  'const raw = input as any;',
  'console.log(raw);',
  'try { run(); } catch (error) {}',
];

describe('slop-score measures the lines a phase added', () => {
  it('counts flagged lines as a share of the added ones, by category', async () => {
    write('src/orders.ts', file(['export const order = 1;']));
    commit();
    write(
      'src/orders.ts',
      file(['export const order = 1;', ...clean(20), ...SLOP])
    );

    const outcome = await judge({}, ['src/orders.ts']);

    expect(outcome.pass).toBe(true);
    expect(outcome.evidence?.lines).toBe(25);
    expect(outcome.evidence?.flagged).toBe(5);
    expect(outcome.evidence?.percent).toBe(20);
    expect(outcome.evidence?.byCategory).toEqual({
      duplicated: 0,
      dead: 0,
      filler: 2,
      leftover: 2,
      'noise-comment': 1,
    });
    expect(outcome.message).toContain(
      '20% of the 25 line(s) this phase added to 1 file(s) are flagged'
    );
    expect(outcome.message).toContain('No ceiling is set');
  });

  it('leaves out what was in the file before the change', async () => {
    write('src/orders.ts', file(['console.log(1);', '// TODO tidy up']));
    commit();
    write(
      'src/orders.ts',
      file(['console.log(1);', '// TODO tidy up', ...clean(20)])
    );

    const outcome = await judge({}, ['src/orders.ts']);

    expect(outcome.evidence?.lines).toBe(20);
    expect(outcome.evidence?.flagged).toBe(0);
  });

  it('counts every line of a file that is new', async () => {
    write('src/fresh.ts', file([...clean(19), 'debugger;']));

    const outcome = await judge({}, ['src/fresh.ts']);

    expect(outcome.evidence?.lines).toBe(20);
    expect(outcome.evidence?.findings).toEqual([
      {file: 'src/fresh.ts', line: 20, category: 'leftover'},
    ]);
    expect(outcome.evidence?.wholeFiles).toBe(0);
  });

  it('counts a file committed during the phase whole, and says so', async () => {
    write('src/done.ts', file(clean(20)));
    commit();

    const outcome = await judge({}, ['src/done.ts']);

    expect(outcome.evidence?.lines).toBe(20);
    expect(outcome.evidence?.wholeFiles).toBe(1);
    expect(outcome.message).toContain(
      '1 file(s) had no difference from HEAD and were counted whole'
    );
  });

  it('measures only the kinds of file it reads, and none that is ignored', async () => {
    write('notes.md', file(['// TODO write this']));
    write('src/generated/api.ts', file(['console.log(1);']));
    write('src/kept.ts', file(clean(20)));

    const outcome = await judge({ignore: ['generated/']}, [
      'notes.md',
      'src/generated/api.ts',
      'src/kept.ts',
    ]);

    expect(outcome.evidence?.lines).toBe(20);
    expect(outcome.evidence?.flagged).toBe(0);
  });
});

describe('slop-score flags what is slop and not what only looks like it', () => {
  it('flags a comment that restates the line under it', async () => {
    write(
      'src/users.ts',
      file([
        ...clean(18),
        '// Create the user',
        'const user = createUser(name);',
      ])
    );

    const outcome = await judge({}, ['src/users.ts']);

    expect(outcome.evidence?.findings).toEqual([
      {file: 'src/users.ts', line: 19, category: 'noise-comment'},
    ]);
  });

  it('flags a catch that only throws what it caught, and a switched-off check', async () => {
    write(
      'src/save.ts',
      file([
        ...clean(15),
        'try {',
        '  save();',
        '} catch (error) {',
        '  throw error;',
        '}',
        '// @ts-ignore',
        'save(1);',
      ])
    );

    const outcome = await judge({}, ['src/save.ts']);

    expect(outcome.evidence?.findings).toEqual([
      {file: 'src/save.ts', line: 18, category: 'filler'},
      {file: 'src/save.ts', line: 21, category: 'filler'},
    ]);
  });

  it('passes a reason, an owned marker, a handled catch and words in a string', async () => {
    write(
      'src/careful.ts',
      file([
        ...clean(10),
        '// The API drops the first call after a deploy.',
        'retry(send);',
        '// TODO(chris): remove after #412',
        "const help = 'call console.log(x) and cast as any to debug';",
        'try {',
        '  send();',
        '} catch (error) {',
        '  report(error);',
        '}',
        'try {',
        '  read();',
        '} catch {',
        '  // No marker: nothing owns the store.',
        '}',
      ])
    );

    const outcome = await judge({max: 0, minLines: 1}, ['src/careful.ts']);

    expect(outcome.evidence?.findings).toEqual([]);
    expect(outcome.pass).toBe(true);
  });
});

describe('slop-score holds a change to its ceiling', () => {
  it('fails above it, naming each line and what to do', async () => {
    write('src/orders.ts', file([...clean(20), ...SLOP]));

    const outcome = await judge({max: 10}, ['src/orders.ts']);

    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBeUndefined();
    expect(outcome.message).toContain('At most 10% is allowed');
    expect(outcome.message).toContain('src/orders.ts:21 noise-comment');
    expect(outcome.message).toContain('src/orders.ts:25 filler');
    expect(outcome.message).toContain(
      'Do not reword a line only to get past this gate'
    );
  });

  it('passes at it', async () => {
    write('src/orders.ts', file([...clean(20), ...SLOP]));

    const outcome = await judge({max: 20}, ['src/orders.ts']);

    expect(outcome.pass).toBe(true);
    expect(outcome.message).toContain('At most 20% is allowed');
  });

  it('does not judge a change of a few lines by a percentage', async () => {
    write('src/orders.ts', file(['console.log(1);', 'export const one = 1;']));

    const outcome = await judge({max: 10}, ['src/orders.ts']);

    expect(outcome.pass).toBe(true);
    expect(outcome.evidence?.percent).toBe(50);
    expect(outcome.message).toContain('Fewer than 20 lines is too few');
  });
});

describe('slop-score reads what the tools report', () => {
  it('counts added lines inside a clone jscpd found as duplicated, by an absolute name', async () => {
    write('src/old.ts', file(clean(30, 'old')));
    commit();
    write('src/copy.ts', file(clean(30, 'copy')));
    write(
      'jscpd.json',
      JSON.stringify({
        duplicates: [
          {
            firstFile: {
              name: LONG_PATH + path.join(root, 'src', 'copy.ts'),
              start: 5,
              end: 14,
            },
            secondFile: {name: 'src\\old.ts', start: 1, end: 10},
          },
        ],
      })
    );

    const outcome = await judge(
      {tools: [{name: 'jscpd', command: printFile('jscpd.json')}]},
      ['src/copy.ts']
    );

    expect(outcome.pass).toBe(true);
    expect(outcome.evidence?.byCategory['duplicated']).toBe(10);
    expect(outcome.evidence?.percent).toBe(33.3);
  });

  it('counts an unused file whole and an unused export by its line, from a report file', async () => {
    write('src/unused.ts', file(clean(20, 'unused')));
    write('src/used.ts', file(clean(20, 'used')));
    write(
      'canned.json',
      JSON.stringify({
        issues: [
          {
            file: 'src/unused.ts',
            owners: [{name: '@someone'}],
            files: [{name: 'src/unused.ts'}],
            exports: [],
          },
          {
            file: 'src/used.ts',
            owners: [{name: '@someone'}],
            files: [],
            exports: [{name: 'used3', line: 4, col: 14, pos: 80}],
            types: [{name: 'Used', line: 9, col: 18, pos: 200}],
          },
          {
            file: 'package.json',
            dependencies: [{name: 'left-pad', line: 2, col: 6, pos: 30}],
          },
        ],
      })
    );

    const outcome = await judge(
      {
        tools: [
          {
            name: 'dead-code',
            format: 'knip',
            command: `${printFile('canned.json')}> knip.json`,
            report: 'knip.json',
          },
        ],
      },
      ['src/unused.ts', 'src/used.ts']
    );

    expect(outcome.pass).toBe(true);
    expect(outcome.evidence?.byCategory['dead']).toBe(22);
    expect(outcome.evidence?.findings).toContainEqual({
      file: 'src/used.ts',
      line: 4,
      category: 'dead',
    });
    expect(outcome.evidence?.percent).toBe(55);
  });

  it('fails when no file a report names is in the repository', async () => {
    write('src/copy.ts', file(clean(30, 'copy')));
    write(
      'jscpd.json',
      JSON.stringify({
        duplicates: [
          {
            firstFile: {name: 'copy.ts', start: 5, end: 14},
            secondFile: {name: 'lib\\old.ts', start: 1, end: 10},
          },
        ],
      })
    );

    const outcome = await judge(
      {tools: [{name: 'jscpd', command: printFile('jscpd.json')}]},
      ['src/copy.ts']
    );

    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(true);
    expect(outcome.message).toContain(
      'its report names copy.ts and 1 other place(s), and none is a file in this repository'
    );
    expect(outcome.message).toContain('--absolute');
  });

  it('says which tools the loop file leaves out', async () => {
    write('src/kept.ts', file(clean(20)));

    const outcome = await judge({tools: [{name: 'jscpd', command: ''}]}, [
      'src/kept.ts',
    ]);

    expect(outcome.pass).toBe(true);
    expect(outcome.evidence?.notRun).toEqual(['jscpd']);
    expect(outcome.message).toContain(
      "Not run, by the loop file's choice: jscpd"
    );
  });
});

describe('slop-score fails closed', () => {
  it('cannot judge without knowing what the phase changed', async () => {
    const outcome = await judge({}, null);

    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('What this phase changed cannot be told');
  });

  it('cannot judge with a tool that is not installed', async () => {
    write('src/kept.ts', file(clean(20)));

    const outcome = await judge(
      {tools: [{name: 'jscpd', command: 'lilcaddie-no-such-tool --json'}]},
      ['src/kept.ts']
    );

    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('jscpd is not installed');
  });

  it('fails when a tool ran and gave no report it can read', async () => {
    write('src/kept.ts', file(clean(20)));
    write('words.txt', 'no clones here\n');

    const outcome = await judge(
      {tools: [{name: 'jscpd', command: printFile('words.txt')}]},
      ['src/kept.ts']
    );

    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(true);
    expect(outcome.message).toContain('gave no jscpd JSON report');
  });

  it('refuses a report path outside the repository', async () => {
    write('src/kept.ts', file(clean(20)));

    const outcome = await judge(
      {
        tools: [
          {name: 'jscpd', command: 'echo ok', report: '../elsewhere.json'},
        ],
      },
      ['src/kept.ts']
    );

    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('not a file inside the repository');
  });

  it('refuses a base that is not a commit name', async () => {
    const outcome = await judge({base: 'HEAD; echo no'}, ['src/kept.ts']);

    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('"base" option');
  });
});
