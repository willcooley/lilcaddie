import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {execCommand} from '@lilcaddie/core';
import {allowLongTests, writeFixture} from '@lilcaddie/testing';

allowLongTests();

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/citations-resolve.mjs', import.meta.url)
);
const REVIEW = 'docs/features/csv-export/review.md';
const FENCE = '```';

const outcomeSchema = z.object({
  pass: z.boolean(),
  evaluated: z.boolean().optional(),
  message: z.string(),
  evidence: z
    .object({
      cited: z.number(),
      notChecked: z.array(z.string()),
      problems: z.array(z.string()),
    })
    .optional(),
});
type Outcome = z.infer<typeof outcomeSchema>;

interface Answer {
  readonly code: number;
  readonly output: string;
  readonly timedOut: boolean;
}

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-citations-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

async function git(command: string): Promise<void> {
  const result = await execCommand(root, `git ${command}`);
  expect(result.code, result.output).toBe(0);
}

async function commitAll(): Promise<void> {
  await git('init -q');
  await git('add -A');
  await git(
    '-c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false commit -q -m start'
  );
}

async function judge(
  text: string,
  options: {
    readonly exec?: (command: string) => Promise<Answer>;
    readonly gate?: Readonly<Record<string, unknown>>;
  } = {}
): Promise<Outcome> {
  writeFixture(root, REVIEW, text);
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('citations-resolve.mjs has no default export to run.');
  }
  const context = {
    root,
    exec: options.exec ?? ((command: string) => execCommand(root, command)),
    outputs: () => ({slug: 'csv-export'}),
    approvals: () => [],
  };
  const returned: unknown = await (
    gate as (context: unknown, gate: unknown) => unknown
  )(context, {
    type: 'custom',
    name: 'citations-resolve',
    id: 'citations-resolve',
    options: {area: 'features', doc: 'review', ...options.gate},
  });
  return outcomeSchema.parse(returned);
}

const THREE_LINES = 'one\ntwo\nthree\n';

describe('citations-resolve refuses a citation that points at nothing', () => {
  it('when the line is past the end of the file', async () => {
    writeFixture(root, 'src/export.ts', THREE_LINES);

    const outcome = await judge('R-1 is at `src/export.ts:40`.\n');

    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      '`src/export.ts:40`: src/export.ts has 3 lines'
    );
  });

  it('when only the end of a range is past the end of the file', async () => {
    writeFixture(root, 'src/export.ts', THREE_LINES);

    const outcome = await judge('See `src/export.ts:2-5`.\n');

    expect(outcome.evidence?.problems).toEqual([
      '`src/export.ts:2-5`: src/export.ts has 3 lines',
    ]);
  });

  it('when one of several lines is past the end of the file', async () => {
    writeFixture(root, 'src/export.ts', THREE_LINES);

    const outcome = await judge('See `src/export.ts:1, 9`.\n');

    expect(outcome.pass).toBe(false);
  });

  it('when the line is 0, which no file has', async () => {
    writeFixture(root, 'src/export.ts', THREE_LINES);

    const outcome = await judge('See `src/export.ts:0`.\n');

    expect(outcome.pass).toBe(false);
  });

  it('when the repository never held the file', async () => {
    writeFixture(root, 'src/export.ts', THREE_LINES);
    await commitAll();

    const outcome = await judge('See `src/invented.ts:2`.\n');

    expect(outcome.pass).toBe(false);
    expect(outcome.evidence?.problems).toEqual([
      '`src/invented.ts:2`: this repository has no such file, now or in its history',
    ]);
  });

  it('when a shortened path fits a file too short to have the line', async () => {
    writeFixture(root, 'packages/core/src/export.ts', THREE_LINES);
    await commitAll();

    const outcome = await judge('See `src/export.ts:9`.\n');

    expect(outcome.evidence?.problems).toEqual([
      '`src/export.ts:9`: packages/core/src/export.ts has 3 lines',
    ]);
  });

  it('names each bad citation once, however often it is written', async () => {
    writeFixture(root, 'src/export.ts', THREE_LINES);

    const outcome = await judge(
      '`src/export.ts:8`, `src/export.ts:8` and `src/export.ts:9`.\n'
    );

    expect(outcome.evidence?.problems).toHaveLength(2);
  });
});

describe('citations-resolve passes correct work', () => {
  it('that cites lines, ranges, lists and columns that exist', async () => {
    writeFixture(root, 'src/export.ts', THREE_LINES);

    const outcome = await judge(
      [
        '| R-1 | Minor | `src/export.ts:3` | x |',
        '`src/export.ts:1-3`, `src/export.ts:1,3`, `src/export.ts:2:17`, `./src/export.ts:1`',
        '',
      ].join('\n')
    );

    expect(outcome).toMatchObject({pass: true, evidence: {cited: 5}});
  });

  it('whose file has no newline at its end', async () => {
    writeFixture(root, 'src/export.ts', 'one\ntwo\nthree');

    expect((await judge('See `src/export.ts:3`.\n')).pass).toBe(true);
    expect((await judge('See `src/export.ts:4`.\n')).pass).toBe(false);
  });

  it('that cites a file the change deleted, before and after the deletion is committed', async () => {
    writeFixture(root, 'src/old.ts', THREE_LINES);
    await commitAll();
    fs.rmSync(path.join(root, 'src/old.ts'));

    const uncommitted = await judge('R-1 closed: `src/old.ts:2` is gone.\n');
    await git('add -A');
    await git(
      '-c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false commit -q -m gone'
    );
    const committed = await judge('R-1 closed: `src/old.ts:2` is gone.\n');

    expect(uncommitted).toMatchObject({
      pass: true,
      evidence: {notChecked: ['`src/old.ts:2`']},
    });
    expect(committed).toMatchObject({
      pass: true,
      evidence: {notChecked: ['`src/old.ts:2`']},
    });
  });

  it('that shortens a path to its last folders, or cites a new file git does not track', async () => {
    writeFixture(root, 'packages/core/src/engine/records.ts', THREE_LINES);
    await commitAll();
    writeFixture(root, 'packages/core/src/engine/fresh.ts', THREE_LINES);

    const outcome = await judge(
      'See `engine/records.ts:2` and `engine/fresh.ts:3`.\n'
    );

    expect(outcome).toMatchObject({
      pass: true,
      evidence: {cited: 2, notChecked: []},
    });
  });

  it('that cites a folder named with brackets', async () => {
    writeFixture(root, 'web/app/[id]/page.tsx', THREE_LINES);
    await commitAll();

    const outcome = await judge(
      'See `web/app/[id]/page.tsx:2` and `app/[id]/page.tsx:3`.\n'
    );

    expect(outcome).toMatchObject({pass: true, evidence: {notChecked: []}});
  });

  it('that names a bare file, a file outside the repository, an address or a placeholder', async () => {
    writeFixture(root, 'src/export.ts', THREE_LINES);
    await commitAll();

    const outcome = await judge(
      [
        '`nowhere.ts:12`, `../other/src/a.ts:9`, `~/.config/a.json:4`,',
        '`/etc/app.conf:3`, `C:/work/a.ts:3`, `localhost:3000`,',
        '`http://localhost:3000/a.ts:4`, `docker.io/library/node:22`,',
        '`<path>/file.ts:12`, `src/*.ts:3`, and src/unmarked.ts:99.',
        '',
      ].join('\n')
    );

    expect(outcome.message).not.toContain('points at nothing');
    expect(outcome.pass).toBe(true);
  });

  it('that names something at a host whose name ends as a file’s does', async () => {
    writeFixture(root, 'src/export.ts', THREE_LINES);
    await commitAll();

    const outcome = await judge(
      'It runs from `registry.local/team/api.server:2`.\n'
    );

    expect(outcome).toMatchObject({
      pass: true,
      evidence: {notChecked: ['`registry.local/team/api.server:2`']},
    });
  });

  it('that names a shortened file without a line, as the refusal says to', async () => {
    writeFixture(root, 'src/card.ts', THREE_LINES);

    const refused = await judge('R-2 closed: `src/card.ts:81` is gone.\n');
    const reworded = await judge('R-2 closed: gone from `src/card.ts`.\n');

    expect(refused.message).toContain('write the path with no line');
    expect(reworded.pass).toBe(true);
  });

  it('that shows an example inside a code block', async () => {
    const outcome = await judge(
      [FENCE, '`src/never.ts:99`', FENCE, ''].join('\n')
    );

    expect(outcome).toMatchObject({pass: true, evidence: {cited: 0}});
  });
});

describe('citations-resolve says when it could not judge', () => {
  it('when git cannot be run', async () => {
    const outcome = await judge('See `src/gone.ts:2`.\n', {
      exec: () =>
        Promise.resolve({
          code: 127,
          output: 'git: command not found',
          timedOut: false,
        }),
    });

    expect(outcome).toMatchObject({pass: false, evaluated: false});
    expect(outcome.message).toContain('git');
  });

  it('when git takes too long', async () => {
    const outcome = await judge('See `src/gone.ts:2`.\n', {
      exec: () => Promise.resolve({code: 1, output: '', timedOut: true}),
    });

    expect(outcome).toMatchObject({pass: false, evaluated: false});
  });

  it('naming the files it was looking for, and that git took too long', async () => {
    const outcome = await judge('See `src/gone.ts:2`.\n', {
      exec: () => Promise.resolve({code: 1, output: '', timedOut: true}),
    });

    expect(outcome.message).toContain('(src/gone.ts)');
    expect(outcome.message).toContain('git took longer than a minute');
  });

  it('when git fails in a repository, saying what git said', async () => {
    const outcome = await judge('See `src/gone.ts:2`.\n', {
      exec: () =>
        Promise.resolve({
          code: 128,
          output:
            "fatal: detected dubious ownership in repository at '/workspace'",
          timedOut: false,
        }),
    });

    expect(outcome).toMatchObject({pass: false, evaluated: false});
    expect(outcome.message).toContain('detected dubious ownership');
  });

  it('but judges where there is no git repository to ask', async () => {
    const outcome = await judge('See `src/gone.ts:2`.\n', {
      exec: () =>
        Promise.resolve({
          code: 128,
          output:
            'fatal: not a git repository (or any of the parent directories): .git',
          timedOut: false,
        }),
    });

    expect(outcome.evaluated).toBe(undefined);
    expect(outcome.evidence?.problems).toEqual([
      '`src/gone.ts:2`: this repository has no such file, now or in its history',
    ]);
  });

  it('runs no command when every cited file is there', async () => {
    writeFixture(root, 'src/export.ts', THREE_LINES);

    const outcome = await judge('See `src/export.ts:2`.\n', {
      exec: () => Promise.reject(new Error('no command was needed')),
    });

    expect(outcome.pass).toBe(true);
  });

  it('never puts a path a shell could read as a command into one', async () => {
    const ran: string[] = [];

    const outcome = await judge('See `src/$(whoami)/a.ts:2`.\n', {
      exec: command => {
        ran.push(command);
        return Promise.resolve({code: 0, output: '', timedOut: false});
      },
    });

    expect(ran.join('\n')).not.toContain('whoami');
    expect(outcome).toMatchObject({
      pass: true,
      evidence: {notChecked: ['`src/$(whoami)/a.ts:2`']},
    });
  });
});

it('citations-resolve fails when the document is missing its name in the loop file', async () => {
  const outcome = await judge('Nothing cited.\n', {gate: {doc: 'absent'}});

  expect(outcome.pass).toBe(false);
  expect(outcome.message).toContain('absent.md does not exist');
});

it('citations-resolve judges the reviews, the investigations and the security findings the flows ship', () => {
  const flows = fileURLToPath(new URL('../flows', import.meta.url));
  const loopSchema = z.object({
    phases: z.array(
      z.object({
        id: z.string(),
        gates: z
          .array(
            z.object({
              name: z.string().optional(),
              options: z.object({doc: z.string().optional()}).optional(),
            })
          )
          .optional(),
      })
    ),
  });

  const named = fs.readdirSync(flows).flatMap(flow => {
    const file = path.join(flows, flow, 'loops', `${flow}.json`);
    if (!fs.existsSync(file)) return [];
    const loop = loopSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
    return loop.phases.flatMap(phase =>
      (phase.gates ?? [])
        .filter(gate => gate.name === 'citations-resolve')
        .map(gate => `${flow}/${phase.id}: ${gate.options?.doc ?? 'none'}`)
    );
  });

  expect(named.sort()).toEqual([
    'bug/review: review',
    'feature/investigate: investigation',
    'feature/review: review',
    'migration/investigate: investigation',
    'migration/review: review',
    'security/code-review: review',
    'security/findings: findings',
    'spike/investigate: investigation',
    'task/review: review',
    'tech-debt/investigate: investigation',
    'tech-debt/review: review',
  ]);
});
