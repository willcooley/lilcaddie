import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openRecord, type DriftReport, type DriftedNote} from '@lilcaddie/core';
import type {MemoryId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_OK} from './cli.js';
import {driftFindings} from './commands/note_drift.js';
import {runIn} from './testing/run.js';

allowLongTests();

const ESCAPE = String.fromCodePoint(27);
const FIX =
  'lilcaddie memory list  (shows each note; correct one by writing it again under its key: lilcaddie memory add <text> --key <key>; retire one that no longer holds: lilcaddie memory retire <id> --reason <text>, which a person runs)';

function drifted(given: Partial<DriftedNote> = {}): DriftedNote {
  return {
    id: 'm_mf3k2a1b9c' as MemoryId,
    key: 'old-store',
    content: 'The old store was src/legacy/store.ts.',
    gone: [{what: 'path', name: 'src/legacy/store.ts'}],
    goneTotal: 1,
    ...given,
  };
}

function report(given: Partial<DriftReport> = {}): DriftReport {
  return {
    checked: 33,
    drifted: [],
    driftedTotal: 0,
    map: 'current',
    mapBehind: 0,
    ...given,
  };
}

describe('driftFindings', () => {
  it('says in one line how many notes were checked and that none has drifted', () => {
    // Act
    const findings = driftFindings(report());

    // Assert
    expect(findings).toEqual([
      {
        verdict: 'ok',
        text: '33 note(s) checked against the code: none names a file or a symbol that is gone.',
      },
    ]);
  });

  it('says there were no notes to check', () => {
    // Act
    const findings = driftFindings(report({checked: 0}));

    // Assert
    expect(findings).toEqual([
      {
        verdict: 'ok',
        text: 'No notes are kept here yet, so there was nothing to check against the code.',
      },
    ]);
  });

  it('reports a drifted note as a note, by its key and id, with what is gone and what to do', () => {
    // Act
    const findings = driftFindings(
      report({drifted: [drifted()], driftedTotal: 1})
    );

    // Assert
    expect(findings).toEqual([
      {
        verdict: 'note',
        text: [
          '1 of 33 note(s) name a file or a symbol that is gone:',
          '    [old-store] (m_mf3k2a1b9c) names src/legacy/store.ts (not in the repository)',
        ].join('\n'),
        fix: FIX,
      },
    ]);
  });

  it('words a bare file name and a symbol as what the code map does not have', () => {
    // Arrange
    const note = drifted({
      gone: [
        {what: 'file', name: 'engine.ts'},
        {what: 'symbol', name: 'lostThing'},
      ],
      goneTotal: 2,
    });

    // Act
    const [finding] = driftFindings(report({drifted: [note], driftedTotal: 1}));

    // Assert
    expect(finding?.text.split('\n')[1]).toBe(
      '    [old-store] (m_mf3k2a1b9c) names engine.ts (no file of that name in the code map); lostThing (the code map does not define it)'
    );
  });

  it('identifies a note without a key by the start of its text, cut to 80 characters', () => {
    // Arrange
    const content = `${'word '.repeat(15)}and exactly here it is cut off`;
    const note = drifted({key: null, content});

    // Act
    const [finding] = driftFindings(report({drifted: [note], driftedTotal: 1}));

    // Assert
    expect(content.slice(0, 80)).toHaveLength(80);
    expect(finding?.text.split('\n')[1]).toBe(
      `    "${content.slice(0, 80)}…" (m_mf3k2a1b9c) names src/legacy/store.ts (not in the repository)`
    );
  });

  it('shows the whole text of a note of exactly 80 characters, with no mark that it was cut', () => {
    // Arrange
    const content = 'x'.repeat(80);
    const note = drifted({key: null, content});

    // Act
    const [finding] = driftFindings(report({drifted: [note], driftedTotal: 1}));

    // Assert
    expect(finding?.text.split('\n')[1]).toContain(`"${content}" (`);
  });

  it('says how many more things a note names that are gone', () => {
    // Arrange
    const note = drifted({
      gone: [1, 2, 3, 4, 5].map(n => ({
        what: 'path' as const,
        name: `src/g${n}.ts`,
      })),
      goneTotal: 7,
    });

    // Act
    const [finding] = driftFindings(report({drifted: [note], driftedTotal: 1}));

    // Assert
    expect(finding?.text.split('\n')[1]).toMatch(
      /src\/g5\.ts \(not in the repository\); and 2 more$/
    );
  });

  it('cuts a name of more than 120 characters, and says it was cut', () => {
    // Arrange
    const long = `src/${'x'.repeat(300)}.ts`;
    const exact = `src/${'y'.repeat(113)}.ts`;
    const note = drifted({
      gone: [
        {what: 'path', name: long},
        {what: 'path', name: exact},
      ],
      goneTotal: 2,
    });

    // Act
    const [finding] = driftFindings(report({drifted: [note], driftedTotal: 1}));

    // Assert
    expect(exact).toHaveLength(120);
    expect(finding?.text.split('\n')[1]).toBe(
      `    [old-store] (m_mf3k2a1b9c) names ${long.slice(0, 120)}… (not in the repository); ${exact} (not in the repository)`
    );
  });

  it('says how many more notes have drifted than are shown', () => {
    // Arrange
    const shown = Array.from({length: 20}, (_, index) =>
      drifted({key: `k${index}`})
    );

    // Act
    const [finding] = driftFindings(
      report({checked: 40, drifted: shown, driftedTotal: 21})
    );

    // Assert
    const lines = finding?.text.split('\n') ?? [];
    expect(lines[0]).toBe(
      '21 of 40 note(s) name a file or a symbol that is gone:'
    );
    expect(lines).toHaveLength(22);
    expect(lines[21]).toBe('    … and 1 more.');
  });

  it('says symbols and bare file names were not checked when there is no code map', () => {
    // Act
    const [clean] = driftFindings(report({map: 'none'}));
    const [found] = driftFindings(
      report({map: 'none', drifted: [drifted()], driftedTotal: 1})
    );

    // Assert
    const said =
      'Symbols and file names without a folder were not checked: there is no code map yet (lilcaddie index builds it).';
    expect(clean?.text).toBe(
      `33 note(s) checked against the code: none names a file that is gone. ${said}`
    );
    expect(found?.text.split('\n').at(-1)).toBe(`    ${said}`);
  });

  it('says the code map is behind the files, and by how many', () => {
    // Act
    const [clean] = driftFindings(report({map: 'behind', mapBehind: 3}));
    const [found] = driftFindings(
      report({
        map: 'behind',
        mapBehind: 3,
        drifted: [drifted()],
        driftedTotal: 1,
      })
    );

    // Assert
    const said =
      'The code map is behind the files (3 changed since it was built), so what it says of symbols and file names may be out of date: lilcaddie index brings it up to date.';
    expect(clean?.text).toBe(
      `33 note(s) checked against the code: none names a file or a symbol that is gone. ${said}`
    );
    expect(found?.text.split('\n').at(-1)).toBe(`    ${said}`);
  });

  it('prints a key, a text and a name without their control characters, each on one line', () => {
    // Arrange
    const note = drifted({
      key: null,
      content: `First${ESCAPE}[2J line\nsecond line`,
      gone: [{what: 'symbol', name: `lost${ESCAPE}[31mThing`}],
    });

    // Act
    const [finding] = driftFindings(report({drifted: [note], driftedTotal: 1}));

    // Assert
    expect(finding?.text).not.toContain(ESCAPE);
    expect(finding?.text.split('\n')).toHaveLength(2);
    expect(finding?.text).toContain('lost[31mThing');
  });
});

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-drift-'));
  clearLilCaddieEnv();
  writeFixture(root, '.lilcaddie/loops/work.json', {
    name: 'work',
    phases: [{id: 'do', gates: [{type: 'evidence', kind: 'done'}]}],
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const lilcaddie = (...argv: string[]) => runIn(root, argv);

/** The number of the last event in the record, read without a command: a command records that it ran. */
function lastEvent(): number {
  const record = openRecord(root);
  try {
    return record.ledgerHead();
  } finally {
    record.close();
  }
}

describe('doctor, the notes checked against the code', () => {
  it('says nothing of notes in a project where nothing has been run, and creates no record', async () => {
    // Act
    const result = await lilcaddie('doctor');

    // Assert
    expect(result.out).not.toMatch(/note\(s\)|notes are kept/);
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);
  });

  it('says the notes were checked and none has drifted', async () => {
    // Arrange
    writeFixture(root, 'src/store.ts', 'export function openThing() {}\n');
    await lilcaddie('index');
    await lilcaddie('memory', 'add', '`openThing` in src/store.ts opens it.');

    // Act
    const result = await lilcaddie('doctor');

    // Assert
    expect(result.out).toMatch(
      /^✓ 1 note\(s\) checked against the code: none names a file or a symbol that is gone\.$/m
    );
    expect(result.code).toBe(EXIT_OK);
  });

  it('lists a note that names a file and a symbol that are gone, and still ends as it does with nothing to fix', async () => {
    // Arrange
    writeFixture(root, 'src/store.ts', 'export function openThing() {}\n');
    await lilcaddie('index');
    await lilcaddie(
      'memory',
      'add',
      '`closeThing` in src/legacy.ts closes it.',
      '--key',
      'closing'
    );
    await lilcaddie('memory', 'add', 'A note that names nothing.');

    // Act
    const result = await lilcaddie('doctor');

    // Assert
    expect(result.out).toMatch(
      /^· 1 of 2 note\(s\) name a file or a symbol that is gone:$/m
    );
    expect(result.out).toMatch(
      /^ {4}\[closing\] \(m_\w+\) names src\/legacy\.ts \(not in the repository\); closeThing \(the code map does not define it\)$/m
    );
    expect(result.out).toMatch(/^ {2}→ lilcaddie memory list {2}\(shows each/m);
    expect(result.out).toMatch(/Nothing needs fixing\./);
    expect(result.code).toBe(EXIT_OK);
  });

  it('gives the same finding as data with --json', async () => {
    // Arrange
    writeFixture(root, 'src/store.ts', 'export function openThing() {}\n');
    await lilcaddie('index');
    await lilcaddie('memory', 'add', 'It was in src/legacy.ts.', '--key', 'k');

    // Act
    const result = await lilcaddie('doctor', '--json');

    // Assert
    const parsed: unknown = JSON.parse(result.out);
    expect(parsed).toMatchObject({
      ok: true,
      findings: expect.arrayContaining([
        {
          verdict: 'note',
          text: expect.stringMatching(
            /^1 of 1 note\(s\) name a file or a symbol that is gone:\n {4}\[k\] /
          ) as unknown,
          fix: FIX,
        },
      ]) as unknown,
    });
    expect(result.code).toBe(EXIT_OK);
  });

  it('makes the check for an agent as for a person', async () => {
    // Arrange
    writeFixture(root, 'src/store.ts', 'export function openThing() {}\n');
    await lilcaddie('index');
    await lilcaddie('memory', 'add', 'It was in src/legacy.ts.');
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const result = await lilcaddie('doctor');

    // Assert
    expect(result.out).toMatch(/^· 1 of 1 note\(s\) name a file/m);
  });

  it('changes nothing in the record or the folder', async () => {
    // Arrange
    writeFixture(root, 'src/store.ts', 'export function openThing() {}\n');
    await lilcaddie('index');
    await lilcaddie('memory', 'add', 'It was in src/legacy.ts.');
    const head = lastEvent();
    const files = fs
      .readdirSync(root, {recursive: true})
      .filter(file => !String(file).includes('lilcaddie.db'))
      .sort();

    // Act
    await lilcaddie('doctor');

    // Assert
    expect(lastEvent()).toBe(head);
    expect(
      fs
        .readdirSync(root, {recursive: true})
        .filter(file => !String(file).includes('lilcaddie.db'))
        .sort()
    ).toEqual(files);
  });
});
