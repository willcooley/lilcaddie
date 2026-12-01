import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {runIn} from './testing/run.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-report-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/easy.json', {
    name: 'easy',
    phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

describe('lilcaddie report', () => {
  it('prints one page: what is worth a look, then the runs and the detail', async () => {
    await lilcaddie('start', 'easy', '--goal', 'Tidy the logs');
    await lilcaddie('advance');

    const result = await lilcaddie('report');

    expect(result.code).toBe(EXIT_OK);
    expect(result.out).toMatch(/^# lilcaddie report: /);
    expect(result.out).toContain('## Worth a look');
    expect(result.out).toContain('1 run: 1 active.');
    expect(result.out).toContain('| easy | active, in do |');
    expect(result.out).toContain('Tidy the logs');
    expect(result.out).toContain('## Checks that failed');
    expect(result.out).toContain('| do | 1× | 1 run |');
    expect(result.out).toContain('## Who worked');
    expect(result.out).toContain('## The queue and the checkout');
  });

  it('gives the same as a document a script can read, with text a session wrote marked', async () => {
    await lilcaddie('start', 'easy', '--goal', 'Tidy the logs');

    const result = await lilcaddie('report', '--hours', '2', '--json');

    expect(result.code).toBe(EXIT_OK);
    const document: unknown = JSON.parse(result.out);
    expect(document).toMatchObject({
      schema: 'lilcaddie.report/1',
      hours: 2,
      runs: [{loop: 'easy', goal: {text: 'Tidy the logs', untrusted: true}}],
      worthALook: [],
    });
  });

  it('writes the page to a Markdown file in the repository, over an earlier report and nothing else', async () => {
    const first = await lilcaddie('report', '--out', 'notes/report.md');
    expect(first.code).toBe(EXIT_ERROR);

    fs.mkdirSync(path.join(root, 'notes'));
    const written = await lilcaddie('report', '--out', 'notes/report.md');
    expect(written.code).toBe(EXIT_OK);
    expect(written.err).toContain('wrote the report to notes/report.md');
    const file = path.join(root, 'notes', 'report.md');
    expect(fs.readFileSync(file, 'utf8')).toMatch(/^# lilcaddie report: /);
    expect((await lilcaddie('report', '--out', 'notes/report.md')).code).toBe(
      EXIT_OK
    );

    fs.writeFileSync(path.join(root, 'README.md'), '# Mine\n');
    for (const [out, said] of [
      ['README.md', /is not a lilcaddie report, so it was left alone/],
      ['../elsewhere.md', /A report is not written to/],
      ['report.txt', /A report is not written to/],
    ] as const) {
      const refused = await lilcaddie('report', '--out', out);
      expect(refused.code).toBe(EXIT_ERROR);
      expect(refused.err).toMatch(said);
      expect(refused.out).toBe('');
    }
    expect(fs.readFileSync(path.join(root, 'README.md'), 'utf8')).toBe(
      '# Mine\n'
    );
  });

  it('refuses a span that is not one', async () => {
    const result = await lilcaddie('report', '--hours', '9999');

    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/not a number of hours to report on/);
  });
});
