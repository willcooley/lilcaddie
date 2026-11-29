/**
 * The other side of the false-block corpus. Each fix that taught a shared
 * gate to accept correct work written another way is held here to still
 * refusing the same work when it is not correct: a gate that reads more
 * kinds of Markdown must not have become one that can be talked past.
 *
 * The gates are run directly, as `false_blocks.test.ts` runs them.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {execCommand} from '@looprig/core';
import {allowLongTests, writeFixture} from '@looprig/testing';

// The gates are run against each case, and some run shell commands.
allowLongTests();

const GATES = fileURLToPath(new URL('../flows/shared/gates/', import.meta.url));
const FOLDER = 'docs/features/csv-export';
const FENCE = '```';

const outcomeSchema = z.object({pass: z.boolean(), message: z.string()});

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-still-catch-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

/** Writes `files`, runs one shared gate over them, and returns what it said. */
async function judge(
  name: string,
  options: Readonly<Record<string, unknown>>,
  files: Readonly<Record<string, string>>
): Promise<z.infer<typeof outcomeSchema>> {
  for (const [relative, content] of Object.entries(files)) {
    writeFixture(root, relative, content);
  }
  const loaded: unknown = await import(
    pathToFileURL(path.join(GATES, `${name}.mjs`)).href
  );
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error(`${name}.mjs has no default export to run.`);
  }
  const context = {
    root,
    exec: (command: string) => execCommand(root, command),
    outputs: () => ({slug: 'csv-export'}),
    memories: () => [],
  };
  const returned: unknown = await (
    gate as (context: unknown, gate: unknown) => unknown
  )(context, {type: 'custom', name, id: name, options});
  return outcomeSchema.parse(returned);
}

const plan = (text: string): Readonly<Record<string, string>> => ({
  [`${FOLDER}/plan.md`]: text,
});
const spec = (text: string): Readonly<Record<string, string>> => ({
  [`${FOLDER}/spec.md`]: text,
});

describe('tasks-done still finds a task that is not done', () => {
  it('when it is a numbered item, a plus bullet, or has its id in bold', async () => {
    const outcome = await judge(
      'tasks-done',
      {},
      plan(
        [
          '1. [x] **T-1** Add the endpoint',
          '2. [ ] **T-2** Format dates',
          '+ [ ] _T-3_ Document it',
          '',
        ].join('\n')
      )
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('2 of 3 task(s)');
    expect(outcome.message).toContain('T-2 Format dates; T-3 Document it');
  });

  it('when it follows a code block fenced with tildes', async () => {
    const outcome = await judge(
      'tasks-done',
      {},
      plan(
        [
          '- [x] T-1 Add the endpoint',
          '~~~',
          '- [ ] T-8 An example',
          '~~~',
          '- [ ] T-2 Format dates',
          '',
        ].join('\n')
      )
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('1 of 2 task(s)');
    expect(outcome.message).toContain('T-2 Format dates');
  });

  it('when a fence above it is never closed: nothing is hidden by it', async () => {
    const outcome = await judge(
      'tasks-done',
      {},
      plan(
        [`${FENCE}md`, '- [x] T-1 Add the endpoint', '- [ ] T-2 Dates'].join(
          '\n'
        )
      )
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('1 of 2 task(s)');
  });

  it('when a longer fence is "closed" only by a shorter one', async () => {
    const outcome = await judge(
      'tasks-done',
      {},
      plan(
        [
          '- [x] T-1 Add the endpoint',
          `${FENCE}\``,
          '- [ ] T-8 An example',
          FENCE,
          '- [ ] T-9 Still inside the block',
          `${FENCE}\``,
          '- [ ] T-2 Format dates',
          '',
        ].join('\n')
      )
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('1 of 2 task(s)');
    expect(outcome.message).toContain('T-2 Format dates');
  });
});

describe('doc-complete still finds a section that is missing or empty', () => {
  it('when the empty one has an underlined heading', async () => {
    const outcome = await judge(
      'doc-complete',
      {doc: 'spec', sections: ['Summary', 'Non-goals']},
      spec('Summary\n-------\n\nNon-goals\n---------\nNo Excel output.\n')
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('"Summary" is empty');
    expect(outcome.message).not.toContain('Non-goals');
  });

  it('when the empty one has a numbered, emphasised heading', async () => {
    const outcome = await judge(
      'doc-complete',
      {doc: 'spec', sections: ['Summary', 'Non-goals']},
      spec('## 1. **Summary**\n\n## 2. Non-goals:\nNo Excel output.\n')
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('"Summary" is empty');
  });

  it('when a heading only contains the name it asks for', async () => {
    const outcome = await judge(
      'doc-complete',
      {doc: 'spec', sections: ['Summary']},
      spec('## Summary of risks\nLarge tables may be slow.\n')
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('add a "## Summary" section');
  });

  it('when text underlined after a paragraph is taken for no heading', async () => {
    // "Summary" ends a paragraph here, so Markdown reads the whole paragraph
    // as the heading: there is no section called Summary.
    const outcome = await judge(
      'doc-complete',
      {doc: 'spec', sections: ['Summary']},
      spec('This is the\nSummary\n-------\nExports the table.\n')
    );
    expect(outcome.pass).toBe(false);
  });
});

describe('ids are still told apart', () => {
  it('ids-traced: AC-10 does not cover AC-1, nor does an id inside a word', async () => {
    const outcome = await judge(
      'ids-traced',
      {from: 'spec', ids: 'AC', in: ['plan']},
      {
        ...spec('- AC-1 The file downloads.\n- AC-2 Dates are ISO 8601.\n'),
        ...plan('Covers _AC-10_, XAC-1 and AC-2b. And __AC-2__.\n'),
      }
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('does not mention AC-1 from');
  });

  it('doc-complete: a name inside a longer word is not a mention of it', async () => {
    const outcome = await judge(
      'doc-complete',
      {doc: 'spec', mentions: ['A01', 'A02']},
      spec('_A01_ is handled. A021 and XA02 are something else.\n')
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('address A02:');
  });
});

describe('units-isolated still finds what is wrong with a plan', () => {
  it('when two units with emphasised labels own the same file', async () => {
    const outcome = await judge(
      'units-isolated',
      {},
      plan(
        [
          '### U-1 Export logic',
          '**Files:** `src/orders/export.ts`',
          '**Depends on:** none',
          '1. [x] **T-1** Add it',
          '',
          '### U-2 Export button',
          '- Files: `src/orders/export.ts`',
          '- Depends on: U-3',
          '- [x] T-2 Wire it',
          '',
          '### U-3 Notes',
          '- Filed under: `src/notes.ts`',
          '- [x] T-3 Write them',
          '',
        ].join('\n')
      )
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      'U-1 and U-2 both own `src/orders/export.ts`'
    );
    expect(outcome.message).toContain('U-2 depends on U-3');
    expect(outcome.message).toContain('U-3 does not say which files it owns');
  });
});

describe('units-isolated asks where a new file goes', () => {
  const PLACED = {placed: {doc: 'architecture', section: 'File placement'}};
  const UNIT = [
    '### U-1 Export logic',
    'Files: `src/orders/export.ts`, `src/orders/list.ts`',
    'Depends on: none',
    '- [ ] T-1 Add it',
    '',
  ].join('\n');
  const EXISTING = {'src/orders/list.ts': 'export const list = [];\n'};
  const architecture = (body: string): Readonly<Record<string, string>> => ({
    [`${FOLDER}/architecture.md`]: `## File placement\n\n${body}\n`,
  });

  it('refuses a file the plan creates and the section does not name', async () => {
    const outcome = await judge('units-isolated', PLACED, {
      ...plan(UNIT),
      ...architecture('None: no new file.'),
      ...EXISTING,
    });
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('U-1 creates `src/orders/export.ts`');
    // A file that is already there has its place.
    expect(outcome.message).not.toContain('creates `src/orders/list.ts`');
  });

  it('passes once the section names it', async () => {
    const outcome = await judge('units-isolated', PLACED, {
      ...plan(UNIT),
      ...architecture('- `src/orders/export.ts`: orders only; like `list.ts`.'),
      ...EXISTING,
    });
    expect(outcome.pass).toBe(true);
  });

  it('asks nothing of a plan when the option is not set', async () => {
    const outcome = await judge('units-isolated', {}, plan(UNIT));
    expect(outcome.pass).toBe(true);
  });

  it('refuses a path that leaves the repository', async () => {
    const outcome = await judge('units-isolated', PLACED, {
      ...plan(UNIT.replace('src/orders/export.ts', '../elsewhere/export.ts')),
      ...architecture('- `../elsewhere/export.ts`'),
      ...EXISTING,
    });
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain('outside the repository');
  });
});

describe('tests-run still reads what a report says', () => {
  it('a report with a byte-order mark and a failed test fails', async () => {
    const report = JSON.stringify({
      results: {tests: [{name: 'exports the header row', status: 'failed'}]},
    });
    const outcome = await judge(
      'tests-run',
      {command: 'node write.mjs', expect: 'pass', report: 'reports/tests.json'},
      {
        'write.mjs': [
          "import * as fs from 'node:fs';",
          "fs.mkdirSync('reports', {recursive: true});",
          `fs.writeFileSync('reports/tests.json', '\\uFEFF' + ${JSON.stringify(report)});`,
          '',
        ].join('\n'),
      }
    );
    expect(outcome.pass).toBe(false);
    expect(outcome.message).toContain(
      '1 test(s) failed: exports the header row'
    );
  });
});
